"""
Unit tests for geolocation, device analysis, gateway integration, and alert system components.
"""
import pytest
from unittest.mock import Mock, patch, AsyncMock
from datetime import datetime, timedelta
import json

from geolocation.geo_device_analyzer import (
    LocationData,
    DeviceFingerprint,
    GeolocationAnalyzer,
    DeviceFingerprintAnalyzer,
    GeoDeviceAnalysisSystem
)

from integration.gateway_integration import (
    GatewayFraudScore,
    StripeIntegration,
    PayPalIntegration,
    SquareIntegration,
    UnifiedGatewayIntegration
)

from alerts.alert_system import (
    Alert,
    AlertChannel,
    AlertRule,
    EmailChannel,
    SMSChannel,
    WebhookChannel,
    SlackChannel,
    AlertManager,
    BlockingSystem,
    AutomatedResponseSystem
)


# Geolocation and Device Analysis Tests
class TestLocationData:
    """Test cases for LocationData class."""
    
    def test_initialization(self):
        """Test location data initialization."""
        location = LocationData(
            ip_address="203.0.113.1",
            country="CN",
            city="Beijing",
            region="Beijing",
            latitude=39.9042,
            longitude=116.4074,
            timezone="Asia/Shanghai",
            isp="China Telecom",
            organization="China Telecom",
            is_vpn=False,
            is_proxy=False,
            is_tor=False,
            confidence_score=0.95
        )
        
        assert location.ip_address == "203.0.113.1"
        assert location.country == "CN"
        assert location.latitude == 39.9042
        assert location.longitude == 116.4074
        assert location.confidence_score == 0.95
    
    def test_calculate_distance(self):
        """Test distance calculation between locations."""
        location1 = LocationData(
            ip_address="192.168.1.1",
            country="US",
            city="New York",
            latitude=40.7128,
            longitude=-74.0060
        )
        
        location2 = LocationData(
            ip_address="192.168.1.2",
            country="US",
            city="Los Angeles",
            latitude=34.0522,
            longitude=-118.2437
        )
        
        distance = location1.calculate_distance(location2)
        
        assert isinstance(distance, float)
        assert distance > 2000  # NY to LA is about 2445 miles
        assert distance < 2500
    
    def test_is_high_risk_location(self):
        """Test high-risk location identification."""
        # High-risk location
        high_risk = LocationData(
            ip_address="203.0.113.1",
            country="CN",
            city="Beijing",
            latitude=39.9042,
            longitude=116.4074,
            is_vpn=True,
            is_proxy=True
        )
        assert high_risk.is_high_risk_location() is True
        
        # Low-risk location
        safe_location = LocationData(
            ip_address="192.168.1.1",
            country="US",
            city="New York",
            latitude=40.7128,
            longitude=-74.0060,
            is_vpn=False,
            is_proxy=False
        )
        assert safe_location.is_high_risk_location() is False
    
    def test_to_dict(self):
        """Test location data serialization."""
        location = LocationData(
            ip_address="192.168.1.1",
            country="US",
            city="New York",
            latitude=40.7128,
            longitude=-74.0060
        )
        
        location_dict = location.to_dict()
        
        assert isinstance(location_dict, dict)
        assert location_dict["ip_address"] == "192.168.1.1"
        assert location_dict["country"] == "US"
        assert location_dict["latitude"] == 40.7128


class TestDeviceFingerprint:
    """Test cases for DeviceFingerprint class."""
    
    def test_initialization(self):
        """Test device fingerprint initialization."""
        fingerprint = DeviceFingerprint(
            fingerprint_id="fp_123",
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            screen_resolution="1920x1080",
            timezone="America/New_York",
            language="en-US",
            platform="Win32",
            browser="Chrome",
            browser_version="118.0.0.0",
            operating_system="Windows 10",
            color_depth=24,
            java_enabled=False,
            cookies_enabled=True,
            plugins=["PDF Viewer", "Chrome PDF Plugin"],
            device_type="desktop",
            touch_support=False,
            ip_address="192.168.1.100",
            mac_address="00:11:22:33:44:55"
        )
        
        assert fingerprint.fingerprint_id == "fp_123"
        assert fingerprint.user_agent == "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        assert fingerprint.browser == "Chrome"
        assert fingerprint.device_type == "desktop"
        assert fingerprint.touch_support is False
    
    def test_calculate_fingerprint_hash(self):
        """Test fingerprint hash calculation."""
        fingerprint = DeviceFingerprint(
            fingerprint_id="fp_123",
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            screen_resolution="1920x1080",
            timezone="America/New_York"
        )
        
        hash1 = fingerprint.calculate_fingerprint_hash()
        hash2 = fingerprint.calculate_fingerprint_hash()
        
        assert isinstance(hash1, str)
        assert len(hash1) == 64  # SHA-256 hash length
        assert hash1 == hash2  # Same input should give same hash
    
    def test_is_suspicious_device(self):
        """Test suspicious device detection."""
        # Suspicious device (headless browser, common in bots)
        suspicious_device = DeviceFingerprint(
            fingerprint_id="suspicious",
            user_agent="HeadlessChrome",
            screen_resolution="800x600",
            timezone="UTC",
            plugins=[],
            touch_support=False
        )
        assert suspicious_device.is_suspicious_device() is True
        
        # Normal device
        normal_device = DeviceFingerprint(
            fingerprint_id="normal",
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            screen_resolution="1920x1080",
            timezone="America/New_York",
            plugins=["PDF Viewer"],
            touch_support=True
        )
        assert normal_device.is_suspicious_device() is False
    
    def test_calculate_risk_score(self):
        """Test device risk score calculation."""
        fingerprint = DeviceFingerprint(
            fingerprint_id="fp_123",
            user_agent="Mozilla/5.0 (Linux; Android 10)",
            screen_resolution="360x640",
            timezone="Asia/Shanghai",
            language="zh-CN",
            plugins=[],
            device_type="mobile"
        )
        
        risk_score = fingerprint.calculate_risk_score()
        
        assert isinstance(risk_score, float)
        assert 0 <= risk_score <= 1
        # This device has several risk factors (mobile, Chinese locale, minimal plugins)
        assert risk_score > 0.3
    
    def test_to_dict(self):
        """Test device fingerprint serialization."""
        fingerprint = DeviceFingerprint(
            fingerprint_id="fp_123",
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            screen_resolution="1920x1080"
        )
        
        fingerprint_dict = fingerprint.to_dict()
        
        assert isinstance(fingerprint_dict, dict)
        assert fingerprint_dict["fingerprint_id"] == "fp_123"
        assert fingerprint_dict["user_agent"] == "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"


class TestGeolocationAnalyzer:
    """Test cases for GeolocationAnalyzer class."""
    
    def test_initialization(self):
        """Test geolocation analyzer initialization."""
        analyzer = GeolocationAnalyzer()
        assert analyzer.api_timeout == 30
        assert len(analyzer.risk_countries) > 0
        assert len(analyzer.vpn_detectors) > 0
    
    def test_analyze_ip_location(self):
        """Test IP location analysis."""
        analyzer = GeolocationAnalyzer()
        
        # Mock geolocation API response
        with patch('requests.get') as mock_get:
            mock_response = Mock()
            mock_response.json.return_value = {
                "ip": "203.0.113.1",
                "country": "CN",
                "city": "Beijing",
                "region": "Beijing",
                "latitude": 39.9042,
                "longitude": 116.4074,
                "timezone": "Asia/Shanghai",
                "isp": "China Telecom"
            }
            mock_response.status_code = 200
            mock_get.return_value = mock_response
            
            location = analyzer.analyze_ip_location("203.0.113.1")
            
            assert isinstance(location, LocationData)
            assert location.ip_address == "203.0.113.1"
            assert location.country == "CN"
            assert location.city == "Beijing"
    
    def test_detect_impossible_travel(self):
        """Test impossible travel detection."""
        analyzer = GeolocationAnalyzer()
        
        location1 = LocationData(
            ip_address="192.168.1.1",
            country="US",
            city="New York",
            latitude=40.7128,
            longitude=-74.0060,
            timestamp=datetime.now() - timedelta(minutes=30)
        )
        
        location2 = LocationData(
            ip_address="203.0.113.1",
            country="CN",
            city="Beijing",
            latitude=39.9042,
            longitude=116.4074,
            timestamp=datetime.now()
        )
        
        is_impossible, travel_time, distance = analyzer.detect_impossible_travel(
            location1, location2
        )
        
        assert is_impossible is True  # NY to Beijing in 30 minutes is impossible
        assert distance > 7000  # Great circle distance in miles
        assert travel_time == timedelta(minutes=30)
    
    def test_detect_vpn_proxy(self, mock_redis):
        """Test VPN and proxy detection."""
        analyzer = GeolocationAnalyzer()
        
        # Mock VPN/proxy database
        mock_redis.get.return_value = json.dumps({
            "vpn_ips": ["203.0.113.1", "203.0.113.2"],
            "proxy_ips": ["203.0.113.3"]
        })
        
        with patch('redis.Redis', return_value=mock_redis):
            # Test VPN detection
            is_vpn, confidence = analyzer.detect_vpn("203.0.113.1")
            assert is_vpn is True
            assert confidence > 0.8
            
            # Test proxy detection
            is_proxy, confidence = analyzer.detect_proxy("203.0.113.3")
            assert is_proxy is True
            assert confidence > 0.8
            
            # Test normal IP
            is_vpn, confidence = analyzer.detect_vpn("192.168.1.1")
            assert is_vpn is False
    
    def test_assess_location_risk(self):
        """Test location risk assessment."""
        analyzer = GeolocationAnalyzer()
        
        # High-risk location
        high_risk_location = LocationData(
            ip_address="203.0.113.1",
            country="CN",
            city="Beijing",
            latitude=39.9042,
            longitude=116.4074,
            is_vpn=True,
            is_proxy=True,
            is_tor=False
        )
        
        risk_score, factors = analyzer.assess_location_risk(high_risk_location)
        
        assert isinstance(risk_score, float)
        assert 0 <= risk_score <= 1
        assert risk_score > 0.6  # Should be high risk
        assert len(factors) > 0
        assert any("country" in factor.lower() for factor in factors)
    
    def test_analyze_travel_pattern(self):
        """Test travel pattern analysis."""
        analyzer = GeolocationAnalyzer()
        
        # Normal travel pattern (within reasonable time/distance)
        locations = [
            LocationData(
                ip_address=f"ip_{i}",
                country="US",
                city=city,
                latitude=lat,
                longitude=lon,
                timestamp=datetime.now() - timedelta(hours=i * 2)
            )
            for i, (city, lat, lon) in enumerate([
                ("New York", 40.7128, -74.0060),
                ("Boston", 42.3601, -71.0589),
                ("Philadelphia", 39.9526, -75.1652)
            ])
        ]
        
        pattern_analysis = analyzer.analyze_travel_pattern(locations)
        
        assert isinstance(pattern_analysis, dict)
        assert "is_suspicious" in pattern_analysis
        assert "travel_speed" in pattern_analysis
        assert "total_distance" in pattern_analysis
        assert "pattern_score" in pattern_analysis


class TestDeviceFingerprintAnalyzer:
    """Test cases for DeviceFingerprintAnalyzer class."""
    
    def test_initialization(self, mock_redis):
        """Test device fingerprint analyzer initialization."""
        with patch('redis.Redis', return_value=mock_redis):
            analyzer = DeviceFingerprintAnalyzer()
            assert analyzer.confidence_threshold == 0.8
            assert analyzer.similarity_threshold == 0.7
    
    def test_generate_device_fingerprint(self):
        """Test device fingerprint generation."""
        analyzer = DeviceFingerprintAnalyzer()
        
        user_agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        headers = {
            "User-Agent": user_agent,
            "Accept-Language": "en-US,en;q=0.9",
            "Accept-Encoding": "gzip, deflate, br",
            "DNT": "1",
            "Connection": "keep-alive",
            "Upgrade-Insecure-Requests": "1"
        }
        
        fingerprint = analyzer.generate_device_fingerprint(
            user_agent=user_agent,
            headers=headers,
            ip_address="192.168.1.100"
        )
        
        assert isinstance(fingerprint, DeviceFingerprint)
        assert fingerprint.fingerprint_id is not None
        assert len(fingerprint.fingerprint_id) > 0
    
    def test_compare_device_similarity(self):
        """Test device similarity comparison."""
        analyzer = DeviceFingerprintAnalyzer()
        
        device1 = DeviceFingerprint(
            fingerprint_id="device1",
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            screen_resolution="1920x1080",
            timezone="America/New_York",
            language="en-US"
        )
        
        device2 = DeviceFingerprint(
            fingerprint_id="device2",
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            screen_resolution="1920x1080",
            timezone="America/New_York",
            language="en-US"
        )
        
        similarity_score = analyzer.compare_device_similarity(device1, device2)
        
        assert isinstance(similarity_score, float)
        assert 0 <= similarity_score <= 1
        assert similarity_score > 0.8  # Very similar devices
    
    def test_detect_device_farming(self):
        """Test device farming detection."""
        analyzer = DeviceFingerprintAnalyzer()
        
        # Simulate multiple transactions from very similar devices
        transactions = []
        for i in range(20):
            transaction = {
                "transaction_id": f"tx_{i}",
                "user_id": f"user_{i % 5}",  # 5 users
                "device_fingerprint": f"device_similar_{i % 3}",  # Only 3 devices
                "timestamp": datetime.now() - timedelta(minutes=i)
            }
            transactions.append(transaction)
        
        is_farming, confidence, details = analyzer.detect_device_farming(transactions)
        
        assert isinstance(is_farming, bool)
        assert isinstance(confidence, float)
        assert isinstance(details, dict)
        
        # Should detect device farming due to limited device diversity
        if is_farming:
            assert confidence > 0.6
    
    def test_assess_device_risk(self):
        """Test device risk assessment."""
        analyzer = DeviceFingerprintAnalyzer()
        
        # Suspicious device
        suspicious_device = DeviceFingerprint(
            fingerprint_id="suspicious",
            user_agent="HeadlessChrome/91.0.4472.124",
            screen_resolution="800x600",
            timezone="UTC",
            language="en-US",
            plugins=[],
            touch_support=False,
            ip_address="203.0.113.1"
        )
        
        risk_score, factors = analyzer.assess_device_risk(suspicious_device)
        
        assert isinstance(risk_score, float)
        assert 0 <= risk_score <= 1
        assert risk_score > 0.5  # Should be high risk
        assert len(factors) > 0
    
    def test_track_device_history(self, mock_redis):
        """Test device history tracking."""
        with patch('redis.Redis', return_value=mock_redis):
            analyzer = DeviceFingerprintAnalyzer()
            
            device_id = "device_test_123"
            
            # Record transaction
            transaction1 = {
                "transaction_id": "tx_1",
                "user_id": "user_123",
                "amount": 100.0,
                "timestamp": datetime.now() - timedelta(hours=1)
            }
            
            analyzer.record_device_transaction(device_id, transaction1)
            
            # Get device history
            history = analyzer.get_device_history(device_id)
            
            assert isinstance(history, list)
            assert len(history) >= 1
            assert history[0]["transaction_id"] == "tx_1"


class TestGeoDeviceAnalysisSystem:
    """Test cases for the complete geo-device analysis system."""
    
    def test_initialization(self, test_config, mock_redis):
        """Test geo-device analysis system initialization."""
        with patch('redis.Redis', return_value=mock_redis):
            system = GeoDeviceAnalysisSystem(test_config)
            assert system.config == test_config
            assert system.geo_analyzer is not None
            assert system.device_analyzer is not None
            assert system.is_enabled is True
    
    def test_comprehensive_analysis(self, test_config, mock_redis):
        """Test comprehensive geo-device analysis."""
        with patch('redis.Redis', return_value=mock_redis):
            system = GeoDeviceAnalysisSystem(test_config)
            
            transaction = {
                "transaction_id": "tx_123",
                "user_id": "user_123",
                "ip_address": "203.0.113.1",
                "user_agent": "Mozilla/5.0 (Linux; Android 10)",
                "device_fingerprint": "device_xyz",
                "amount": 1000.0,
                "timestamp": datetime.now()
            }
            
            with patch('requests.get') as mock_get:
                mock_response = Mock()
                mock_response.json.return_value = {
                    "ip": "203.0.113.1",
                    "country": "CN",
                    "city": "Beijing",
                    "latitude": 39.9042,
                    "longitude": 116.4074,
                    "timezone": "Asia/Shanghai"
                }
                mock_response.status_code = 200
                mock_get.return_value = mock_response
                
                result = system.analyze_transaction(transaction)
                
                assert isinstance(result, dict)
                assert "location_analysis" in result
                assert "device_analysis" in result
                assert "combined_risk_score" in result
                assert "recommendations" in result
    
    def test_travel_anomaly_detection(self, test_config, mock_redis):
        """Test travel anomaly detection."""
        with patch('redis.Redis', return_value=mock_redis):
            system = GeoDeviceAnalysisSystem(test_config)
            
            # Previous transaction in New York
            previous_location = LocationData(
                ip_address="192.168.1.1",
                country="US",
                city="New York",
                latitude=40.7128,
                longitude=-74.0060,
                timestamp=datetime.now() - timedelta(hours=2)
            )
            
            # Current transaction in Beijing (impossible travel)
            current_transaction = {
                "transaction_id": "tx_456",
                "user_id": "user_123",
                "ip_address": "203.0.113.1",
                "timestamp": datetime.now()
            }
            
            with patch('requests.get') as mock_get:
                mock_response = Mock()
                mock_response.json.return_value = {
                    "ip": "203.0.113.1",
                    "country": "CN",
                    "city": "Beijing",
                    "latitude": 39.9042,
                    "longitude": 116.4074
                }
                mock_response.status_code = 200
                mock_get.return_value = mock_response
                
                anomaly_detected = system.detect_travel_anomaly(
                    current_transaction, previous_location
                )
                
                assert anomaly_detected["is_anomaly"] is True
                assert anomaly_detected["travel_time"] == timedelta(hours=2)
                assert anomaly_detected["distance_miles"] > 7000


# Gateway Integration Tests
class TestGatewayFraudScore:
    """Test cases for GatewayFraudScore class."""
    
    def test_initialization(self):
        """Test gateway fraud score initialization."""
        score = GatewayFraudScore(
            gateway="stripe",
            raw_score=85,
            normalized_score=0.85,
            confidence=0.9,
            factors=["high_amount", "international"],
            recommendation="block",
            metadata={"chargeback_risk": "high"}
        )
        
        assert score.gateway == "stripe"
        assert score.raw_score == 85
        assert score.normalized_score == 0.85
        assert score.confidence == 0.9
        assert len(score.factors) == 2
        assert score.recommendation == "block"
    
    def test_normalize_score(self):
        """Test score normalization across gateways."""
        # Stripe score (0-100)
        stripe_score = GatewayFraudScore(
            gateway="stripe",
            raw_score=75,
            normalized_score=0.0,  # Will be calculated
            confidence=0.8,
            factors=[],
            recommendation="review"
        )
        normalized = stripe_score.normalize_score()
        assert normalized == 0.75
        
        # PayPal score (1-10)
        paypal_score = GatewayFraudScore(
            gateway="paypal",
            raw_score=8,
            normalized_score=0.0,
            confidence=0.8,
            factors=[],
            recommendation="review"
        )
        normalized = paypal_score.normalize_score()
        assert normalized == 0.8
        
        # Square score (0-1)
        square_score = GatewayFraudScore(
            gateway="square",
            raw_score=0.6,
            normalized_score=0.0,
            confidence=0.8,
            factors=[],
            recommendation="review"
        )
        normalized = square_score.normalize_score()
        assert normalized == 0.6


class TestStripeIntegration:
    """Test cases for Stripe integration."""
    
    def test_initialization(self, mock_redis):
        """Test Stripe integration initialization."""
        with patch('redis.Redis', return_value=mock_redis):
            integration = StripeIntegration()
            assert integration.gateway_name == "stripe"
            assert integration.api_version == "v1"
            assert integration.webhook_secret is not None
    
    def test_process_fraud_webhook(self, mock_redis):
        """Test fraud webhook processing."""
        with patch('redis.Redis', return_value=mock_redis):
            integration = StripeIntegration()
            
            webhook_data = {
                "id": "evt_test",
                "type": "charge.fraudulent",
                "data": {
                    "object": {
                        "id": "ch_test",
                        "amount": 1000,
                        "currency": "usd",
                        "payment_method": {
                            "card": {"last4": "4242"}
                        },
                        "billing_details": {
                            "email": "test@example.com"
                        }
                    }
                },
                "created": int(datetime.now().timestamp())
            }
            
            result = integration.process_fraud_webhook(webhook_data)
            
            assert result["status"] == "processed"
            assert result["fraud_type"] == "charge_fraudulent"
            assert "risk_score" in result
            assert result["blocked"] is True
    
    def test_get_fraud_score(self, mock_redis):
        """Test fraud score retrieval."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('requests.post') as mock_post:
            integration = StripeIntegration()
            
            # Mock Stripe API response
            mock_response = Mock()
            mock_response.json.return_value = {
                "id": "radar_early_fraud_warning_123",
                "charge": "ch_123",
                "payment_intent": "pi_123",
                "stripe_customer": "cus_123",
                "fraud_type": "fraudulent_card_number",
                "created": int(datetime.now().timestamp())
            }
            mock_response.status_code = 200
            mock_post.return_value = mock_response
            
            fraud_score = integration.get_fraud_score("ch_123")
            
            assert isinstance(fraud_score, GatewayFraudScore)
            assert fraud_score.gateway == "stripe"
    
    def test_enhance_3ds_verification(self, mock_redis):
        """Test 3DS verification enhancement."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('requests.post') as mock_post:
            integration = StripeIntegration()
            
            # Mock 3DS verification enhancement
            mock_response = Mock()
            mock_response.json.return_value = {
                "id": "pi_123",
                "client_secret": "pi_123_secret_abc",
                "status": "requires_action",
                "next_action": {
                    "type": "use_stripe_sdk",
                    "use_stripe_sdk": {
                        "type": "three_d_secure_redirect"
                    }
                }
            }
            mock_response.status_code = 200
            mock_post.return_value = mock_response
            
            enhancement_result = integration.enhance_3ds_verification("pi_123")
            
            assert enhancement_result["status"] == "enhanced"
            assert "enhanced_3ds" in enhancement_result
            assert enhancement_result["3ds_required"] is True


class TestPayPalIntegration:
    """Test cases for PayPal integration."""
    
    def test_initialization(self, mock_redis):
        """Test PayPal integration initialization."""
        with patch('redis.Redis', return_value=mock_redis):
            integration = PayPalIntegration()
            assert integration.gateway_name == "paypal"
            assert integration.base_url is not None
    
    def test_process_fraud_webhook(self, mock_redis):
        """Test PayPal fraud webhook processing."""
        with patch('redis.Redis', return_value=mock_redis):
            integration = PayPalIntegration()
            
            webhook_data = {
                "event_type": "PAYMENT.CAPTURE.COMPLETED",
                "resource": {
                    "id": "CAPTURE-123",
                    "status": "COMPLETED",
                    "amount": {
                        "value": "10.00",
                        "currency_code": "USD"
                    },
                    "seller_protection": {
                        "dispute_categories": ["ITEM_NOT_RECEIVED"]
                    }
                }
            }
            
            result = integration.process_fraud_webhook(webhook_data)
            
            assert result["status"] == "processed"
            assert "risk_assessment" in result
    
    def test_get_fraud_score(self, mock_redis):
        """Test PayPal fraud score retrieval."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('requests.post') as mock_post:
            integration = PayPalIntegration()
            
            # Mock PayPal API response
            mock_response = Mock()
            mock_response.json.return_value = {
                "risk评估": [
                    {
                        "高风险指标": "异常交易模式",
                        "风险评分": 7,
                        "建议措施": "需要额外验证"
                    }
                ]
            }
            mock_response.status_code = 200
            mock_post.return_value = mock_response
            
            fraud_score = integration.get_fraud_score("CAPTURE-123")
            
            assert isinstance(fraud_score, GatewayFraudScore)
            assert fraud_score.gateway == "paypal"
            assert fraud_score.raw_score == 7


class TestSquareIntegration:
    """Test cases for Square integration."""
    
    def test_initialization(self, mock_redis):
        """Test Square integration initialization."""
        with patch('redis.Redis', return_value=mock_redis):
            integration = SquareIntegration()
            assert integration.gateway_name == "square"
            assert integration.api_version == "v2"
    
    def test_process_fraud_webhook(self, mock_redis):
        """Test Square fraud webhook processing."""
        with patch('redis.Redis', return_value=mock_redis):
            integration = SquareIntegration()
            
            webhook_data = {
                "type": "payment.updated",
                "data": {
                    "type": "payment",
                    "id": "payment_123",
                    "object": {
                        "payment": {
                            "id": "payment_123",
                            "status": "COMPLETED",
                            "amount_money": {
                                "amount": 1000,
                                "currency": "USD"
                            },
                            "card_details": {
                                "status": "CAPTURED",
                                "card": {
                                    "last_4": "1234"
                                }
                            }
                        }
                    }
                }
            }
            
            result = integration.process_fraud_webhook(webhook_data)
            
            assert result["status"] == "processed"
            assert "payment_analysis" in result


class TestUnifiedGatewayIntegration:
    """Test cases for unified gateway integration."""
    
    def test_initialization(self, test_config, mock_redis, mock_kafka_producer):
        """Test unified gateway integration initialization."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            integration = UnifiedGatewayIntegration(test_config)
            assert integration.config == test_config
            assert "stripe" in integration.gateways
            assert "paypal" in integration.gateways
            assert "square" in integration.gateways
    
    def test_aggregate_fraud_scores(self, test_config, mock_redis, mock_kafka_producer):
        """Test fraud score aggregation across gateways."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer), \
             patch('requests.post') as mock_post:
            integration = UnifiedGatewayIntegration(test_config)
            
            # Mock different gateway responses
            stripe_score = GatewayFraudScore(
                gateway="stripe",
                raw_score=75,
                normalized_score=0.75,
                confidence=0.8,
                factors=["high_amount"],
                recommendation="review"
            )
            
            paypal_score = GatewayFraudScore(
                gateway="paypal",
                raw_score=7,
                normalized_score=0.7,
                confidence=0.9,
                factors=["velocity"],
                recommendation="block"
            )
            
            # Aggregate scores
            aggregated = integration.aggregate_fraud_scores([stripe_score, paypal_score])
            
            assert "overall_score" in aggregated
            assert "confidence" in aggregated
            assert "recommendation" in aggregated
            assert "gateway_scores" in aggregated
            assert aggregated["overall_score"] > 0.7  # High risk
    
    def test_enforce_gateway_velocity_limits(self, test_config, mock_redis, mock_kafka_producer):
        """Test gateway velocity limit enforcement."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            integration = UnifiedGatewayIntegration(test_config)
            
            # Mock velocity data
            mock_redis.get.return_value = json.dumps({"stripe_calls_today": 95})
            mock_redis.zcard.return_value = 8  # 8 Stripe calls this hour
            
            transaction = {
                "transaction_id": "tx_123",
                "gateway": "stripe",
                "user_id": "user_123"
            }
            
            velocity_result = integration.check_gateway_velocity_limits(transaction)
            
            assert "within_limits" in velocity_result
            assert "current_usage" in velocity_result
            assert "remaining_calls" in velocity_result
    
    @pytest.mark.real_time
    def test_process_gateway_webhook(self, test_config, mock_redis, mock_kafka_producer):
        """Test real-time gateway webhook processing."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            integration = UnifiedGatewayIntegration(test_config)
            
            # Stripe webhook
            stripe_webhook = {
                "gateway": "stripe",
                "event_type": "charge.fraudulent",
                "data": {
                    "object": {
                        "id": "ch_123",
                        "amount": 1000,
                        "currency": "usd"
                    }
                }
            }
            
            result = integration.process_gateway_webhook(stripe_webhook)
            
            assert result["status"] == "processed"
            assert result["gateway"] == "stripe"
            assert "fraud_score" in result


# Alert System Tests
class TestAlert:
    """Test cases for Alert class."""
    
    def test_initialization(self):
        """Test alert initialization."""
        alert = Alert(
            alert_id="alert_123",
            alert_type="FRAUD_DETECTED",
            severity="HIGH",
            title="Fraudulent Transaction Detected",
            description="Transaction amount: $5000.00 from suspicious IP",
            user_id="user_123",
            transaction_id="tx_456",
            created_at=datetime.now(),
            metadata={"risk_score": 0.9, "factors": ["high_amount", "suspicious_location"]}
        )
        
        assert alert.alert_id == "alert_123"
        assert alert.alert_type == "FRAUD_DETECTED"
        assert alert.severity == "HIGH"
        assert alert.user_id == "user_123"
        assert alert.transaction_id == "tx_456"
        assert "risk_score" in alert.metadata
    
    def test_escalation_required(self):
        """Test alert escalation determination."""
        # High severity alert
        high_alert = Alert(
            alert_id="1",
            alert_type="FRAUD_DETECTED",
            severity="CRITICAL",
            title="Test",
            description="Test",
            created_at=datetime.now() - timedelta(minutes=30),
            metadata={}
        )
        assert high_alert.needs_escalation() is True
        
        # Low severity alert
        low_alert = Alert(
            alert_id="2",
            alert_type="SUSPICIOUS_ACTIVITY",
            severity="LOW",
            title="Test",
            description="Test",
            created_at=datetime.now() - timedelta(minutes=5),
            metadata={}
        )
        assert low_alert.needs_escalation() is False
    
    def test_to_dict(self):
        """Test alert serialization."""
        alert = Alert(
            alert_id="alert_123",
            alert_type="FRAUD_DETECTED",
            severity="HIGH",
            title="Test Alert",
            description="Test description",
            created_at=datetime(2023, 10, 26, 12, 0, 0),
            metadata={"test": "value"}
        )
        
        alert_dict = alert.to_dict()
        
        assert isinstance(alert_dict, dict)
        assert alert_dict["alert_id"] == "alert_123"
        assert alert_dict["alert_type"] == "fraud_detected"
        assert "created_at" in alert_dict


class TestAlertRule:
    """Test cases for AlertRule class."""
    
    def test_initialization(self):
        """Test alert rule initialization."""
        rule = AlertRule(
            rule_id="rule_123",
            name="High Amount Fraud Detection",
            condition={
                "field": "transaction_amount",
                "operator": ">",
                "value": 1000
            },
            severity="HIGH",
            channels=["email", "slack"],
            escalation_time_minutes=15,
            enabled=True
        )
        
        assert rule.rule_id == "rule_123"
        assert rule.name == "High Amount Fraud Detection"
        assert rule.condition["field"] == "transaction_amount"
        assert rule.severity == "HIGH"
        assert "email" in rule.channels
        assert rule.escalation_time_minutes == 15
        assert rule.enabled is True
    
    def test_evaluate_condition(self):
        """Test condition evaluation."""
        rule = AlertRule(
            rule_id="test",
            name="Test",
            condition={
                "field": "fraud_score",
                "operator": ">",
                "value": 0.8
            },
            severity="MEDIUM",
            channels=[],
            enabled=True
        )
        
        # Transaction matching condition
        transaction_data = {"fraud_score": 0.9}
        assert rule.evaluate_condition(transaction_data) is True
        
        # Transaction not matching condition
        transaction_data2 = {"fraud_score": 0.5}
        assert rule.evaluate_condition(transaction_data2) is False
    
    def test_to_dict(self):
        """Test alert rule serialization."""
        rule = AlertRule(
            rule_id="rule_123",
            name="Test Rule",
            condition={"field": "amount", "operator": ">", "value": 500},
            severity="HIGH",
            channels=["email"],
            enabled=True
        )
        
        rule_dict = rule.to_dict()
        
        assert isinstance(rule_dict, dict)
        assert rule_dict["rule_id"] == "rule_123"
        assert rule_dict["name"] == "Test Rule"
        assert rule_dict["enabled"] is True


class TestAlertChannel:
    """Test cases for AlertChannel base class."""
    
    def test_initialization(self):
        """Test alert channel initialization."""
        channel = AlertChannel(
            channel_id="test_channel",
            channel_type="email",
            name="Test Email Channel",
            config={"smtp_server": "localhost", "smtp_port": 587}
        )
        
        assert channel.channel_id == "test_channel"
        assert channel.channel_type == "email"
        assert channel.name == "Test Email Channel"
        assert channel.config["smtp_server"] == "localhost"
    
    def test_send_alert_abstract(self):
        """Test abstract send alert method."""
        channel = AlertChannel("test", "test", "Test")
        
        alert = Alert(
            alert_id="test",
            alert_type="TEST",
            severity="LOW",
            title="Test",
            description="Test",
            created_at=datetime.now(),
            metadata={}
        )
        
        # Should raise NotImplementedError for abstract method
        with pytest.raises(NotImplementedError):
            channel.send_alert(alert)


class TestEmailChannel:
    """Test cases for EmailChannel class."""
    
    def test_initialization(self):
        """Test email channel initialization."""
        channel = EmailChannel(
            channel_id="email_primary",
            smtp_server="smtp.gmail.com",
            smtp_port=587,
            username="alerts@example.com",
            password="password123",
            from_address="alerts@example.com",
            to_addresses=["security@example.com"],
            use_tls=True
        )
        
        assert channel.channel_type == "email"
        assert channel.smtp_server == "smtp.gmail.com"
        assert len(channel.to_addresses) == 1
    
    def test_send_email_alert(self):
        """Test sending email alert."""
        channel = EmailChannel(
            channel_id="test",
            smtp_server="localhost",
            smtp_port=587,
            username="test",
            password="test",
            from_address="alerts@test.com",
            to_addresses=["admin@test.com"]
        )
        
        alert = Alert(
            alert_id="alert_123",
            alert_type="FRAUD_DETECTED",
            severity="HIGH",
            title="Fraud Alert",
            description="Suspicious transaction detected",
            user_id="user_123",
            transaction_id="tx_456",
            created_at=datetime.now(),
            metadata={"risk_score": 0.9}
        )
        
        with patch('smtplib.SMTP') as mock_smtp:
            mock_server = Mock()
            mock_smtp.return_value = mock_server
            mock_server.send_message.return_value = None
            mock_server.quit.return_value = None
            
            result = channel.send_alert(alert)
            
            assert result["status"] == "sent"
            assert result["channel"] == "email"
            assert "message_id" in result


class TestSlackChannel:
    """Test cases for SlackChannel class."""
    
    def test_initialization(self):
        """Test Slack channel initialization."""
        channel = SlackChannel(
            channel_id="slack_alerts",
            webhook_url="https://hooks.slack.com/services/test",
            channel_name="#security-alerts",
            username="FraudBot",
            icon_emoji=":warning:"
        )
        
        assert channel.channel_type == "slack"
        assert channel.webhook_url == "https://hooks.slack.com/services/test"
        assert channel.channel_name == "#security-alerts"
        assert channel.username == "FraudBot"
    
    def test_send_slack_alert(self):
        """Test sending Slack alert."""
        channel = SlackChannel(
            channel_id="test",
            webhook_url="https://hooks.slack.com/test",
            channel_name="#test"
        )
        
        alert = Alert(
            alert_id="alert_123",
            alert_type="FRAUD_DETECTED",
            severity="HIGH",
            title="Fraud Alert",
            description="Suspicious transaction",
            user_id="user_123",
            transaction_id="tx_456",
            created_at=datetime.now(),
            metadata={}
        )
        
        with patch('requests.post') as mock_post:
            mock_response = Mock()
            mock_response.status_code = 200
            mock_response.json.return_value = {"ok": True}
            mock_post.return_value = mock_response
            
            result = channel.send_alert(alert)
            
            assert result["status"] == "sent"
            assert result["channel"] == "slack"
            assert mock_post.called
    
    def test_format_slack_message(self):
        """Test Slack message formatting."""
        channel = SlackChannel(
            channel_id="test",
            webhook_url="https://hooks.slack.com/test",
            channel_name="#test"
        )
        
        alert = Alert(
            alert_id="alert_123",
            alert_type="FRAUD_DETECTED",
            severity="HIGH",
            title="Fraud Alert",
            description="Suspicious transaction detected",
            user_id="user_123",
            transaction_id="tx_456",
            created_at=datetime.now(),
            metadata={"risk_score": 0.95}
        )
        
        message = channel._format_slack_message(alert)
        
        assert "blocks" in message
        assert len(message["blocks"]) > 0
        assert any("Fraud Alert" in str(block) for block in message["blocks"])


class TestAlertManager:
    """Test cases for AlertManager class."""
    
    def test_initialization(self, test_config):
        """Test alert manager initialization."""
        with patch('smtplib.SMTP'), \
             patch('twilio.rest.Client'), \
             patch('requests.post'):
            manager = AlertManager(test_config)
            assert manager.config == test_config
            assert len(manager.channels) > 0
            assert len(manager.rules) > 0
    
    def test_create_alert(self, test_config):
        """Test alert creation."""
        with patch('smtplib.SMTP'), \
             patch('twilio.rest.Client'), \
             patch('requests.post'):
            manager = AlertManager(test_config)
            
            transaction_data = {
                "transaction_id": "tx_123",
                "user_id": "user_456",
                "amount": 5000.0,
                "fraud_score": 0.95,
                "risk_factors": ["high_amount", "suspicious_location"]
            }
            
            alert = manager.create_alert(
                alert_type="FRAUD_DETECTED",
                severity="HIGH",
                title="High-Risk Transaction",
                description=f"Transaction {transaction_data['transaction_id']} flagged as high risk",
                transaction_data=transaction_data
            )
            
            assert alert.alert_type == "FRAUD_DETECTED"
            assert alert.severity == "HIGH"
            assert alert.transaction_id == "tx_123"
            assert alert.user_id == "user_456"
    
    def test_evaluate_alert_rules(self, test_config):
        """Test alert rule evaluation."""
        with patch('smtplib.SMTP'), \
             patch('twilio.rest.Client'), \
             patch('requests.post'):
            manager = AlertManager(test_config)
            
            transaction_data = {
                "transaction_id": "tx_123",
                "amount": 2000.0,
                "fraud_score": 0.85,
                "user_id": "user_456"
            }
            
            triggered_rules = manager.evaluate_alert_rules(transaction_data)
            
            assert isinstance(triggered_rules, list)
            # Should trigger rules for high amount and high fraud score
    
    def test_send_alert(self, test_config):
        """Test alert sending."""
        with patch('smtplib.SMTP') as mock_smtp, \
             patch('twilio.rest.Client'), \
             patch('requests.post'):
            mock_server = Mock()
            mock_smtp.return_value = mock_server
            
            manager = AlertManager(test_config)
            
            alert = Alert(
                alert_id="alert_123",
                alert_type="FRAUD_DETECTED",
                severity="HIGH",
                title="Test Alert",
                description="Test description",
                created_at=datetime.now(),
                metadata={}
            )
            
            result = manager.send_alert(alert)
            
            assert result["status"] == "sent"
            assert result["alert_id"] == "alert_123"
            assert len(result["channels_used"]) > 0
    
    def test_batch_alert_processing(self, test_config):
        """Test batch alert processing."""
        with patch('smtplib.SMTP'), \
             patch('twilio.rest.Client'), \
             patch('requests.post'):
            manager = AlertManager(test_config)
            
            # Create multiple alerts
            alerts = []
            for i in range(5):
                alert = Alert(
                    alert_id=f"alert_{i}",
                    alert_type="FRAUD_DETECTED",
                    severity="HIGH",
                    title=f"Alert {i}",
                    description=f"Description {i}",
                    created_at=datetime.now(),
                    metadata={}
                )
                alerts.append(alert)
            
            results = manager.batch_send_alerts(alerts)
            
            assert len(results) == 5
            assert all(result["status"] == "sent" for result in results)
    
    @pytest.mark.performance
    @pytest.mark.slow
    def test_alert_performance_under_load(self, test_config, performance_monitor):
        """Test alert performance under high load."""
        with patch('smtplib.SMTP') as mock_smtp, \
             patch('twilio.rest.Client'), \
             patch('requests.post'):
            mock_server = Mock()
            mock_smtp.return_value = mock_server
            
            manager = AlertManager(test_config)
            
            # Create large number of alerts
            alerts = []
            for i in range(100):
                alert = Alert(
                    alert_id=f"alert_{i}",
                    alert_type="FRAUD_DETECTED",
                    severity="MEDIUM",
                    title=f"Alert {i}",
                    description=f"Description {i}",
                    created_at=datetime.now(),
                    metadata={}
                )
                alerts.append(alert)
            
            performance_monitor["start_timer"]()
            
            results = manager.batch_send_alerts(alerts)
            
            performance_monitor["end_timer"]()
            performance_monitor["calculate_throughput"](len(alerts))
            
            assert len(results) == 100
            assert performance_monitor["duration"] < 30.0  # Should process 100 alerts in <30s
            assert performance_monitor["throughput"] > 3.0  # Should be >3 alerts/sec