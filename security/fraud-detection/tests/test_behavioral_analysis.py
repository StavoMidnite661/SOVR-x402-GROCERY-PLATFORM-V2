"""
Unit tests for behavioral analysis and anomaly detection components.
"""
import pytest
from unittest.mock import Mock, patch, MagicMock
from datetime import datetime, timedelta
import numpy as np
import statistics

from behavioral.behavioral_analyzer import (
    UserProfile,
    BehavioralAnomaly,
    BehavioralAnalyzer,
    AnomalyType,
    AnomalySeverity
)


class TestUserProfile:
    """Test cases for UserProfile class."""
    
    def test_initialization(self):
        """Test user profile initialization."""
        profile = UserProfile(
            user_id="user_123",
            account_created=datetime.now() - timedelta(days=365),
            average_transaction_amount=150.0,
            transaction_frequency_per_day=3,
            typical_locations=["US", "CA"],
            typical_devices=["device_abc", "device_def"],
            typical_payment_methods=["credit_card", "debit_card"],
            risk_score=25.0,
            behavioral_score=75.0
        )
        
        assert profile.user_id == "user_123"
        assert profile.average_transaction_amount == 150.0
        assert profile.transaction_frequency_per_day == 3
        assert len(profile.typical_locations) == 2
        assert len(profile.typical_devices) == 2
        assert profile.risk_score == 25.0
        assert profile.behavioral_score == 75.0
    
    def test_calculate_account_age(self):
        """Test account age calculation."""
        profile = UserProfile(
            user_id="user_123",
            account_created=datetime.now() - timedelta(days=365),
            average_transaction_amount=150.0,
            transaction_frequency_per_day=3,
            typical_locations=[],
            typical_devices=[],
            typical_payment_methods=[]
        )
        
        age = profile.get_account_age()
        assert age.days == 365
    
    def test_calculate_location_diversity(self):
        """Test location diversity calculation."""
        profile = UserProfile(
            user_id="user_123",
            account_created=datetime.now() - timedelta(days=365),
            average_transaction_amount=150.0,
            transaction_frequency_per_day=3,
            typical_locations=["US", "CA", "MX", "US", "CA"],  # Some duplicates
            typical_devices=[],
            typical_payment_methods=[]
        )
        
        diversity = profile.get_location_diversity()
        assert diversity == 3  # Unique locations
    
    def test_get_transaction_frequency_deviation(self):
        """Test transaction frequency deviation calculation."""
        profile = UserProfile(
            user_id="user_123",
            account_created=datetime.now() - timedelta(days=30),
            average_transaction_amount=150.0,
            transaction_frequency_per_day=3,
            typical_locations=[],
            typical_devices=[],
            typical_payment_methods=[]
        )
        
        # Simulate recent transaction pattern
        recent_transactions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]  # Higher frequency
        deviation = profile.get_transaction_frequency_deviation(recent_transactions)
        
        assert isinstance(deviation, float)
        assert deviation > 0  # Should show deviation from typical
    
    def test_update_profile(self):
        """Test profile updates with new transaction data."""
        profile = UserProfile(
            user_id="user_123",
            account_created=datetime.now() - timedelta(days=100),
            average_transaction_amount=150.0,
            transaction_frequency_per_day=2,
            typical_locations=["US"],
            typical_devices=["device_abc"],
            typical_payment_methods=["credit_card"],
            risk_score=20.0,
            behavioral_score=80.0
        )
        
        # Update with new transaction
        new_transaction = {
            "amount": 250.0,
            "location": {"country": "US", "city": "New York"},
            "device_fingerprint": "device_xyz",
            "payment_method": "debit_card",
            "timestamp": datetime.now()
        }
        
        profile.update_profile(new_transaction)
        
        # Check updated values
        assert profile.average_transaction_amount > 150.0  # Should increase
        assert "device_xyz" in profile.typical_devices
        assert "debit_card" in profile.typical_payment_methods
    
    def test_to_dict(self):
        """Test user profile serialization."""
        profile = UserProfile(
            user_id="user_123",
            account_created=datetime.now() - timedelta(days=365),
            average_transaction_amount=150.0,
            transaction_frequency_per_day=3,
            typical_locations=["US", "CA"],
            typical_devices=["device_abc"],
            typical_payment_methods=["credit_card"],
            risk_score=25.0,
            behavioral_score=75.0
        )
        
        profile_dict = profile.to_dict()
        
        assert isinstance(profile_dict, dict)
        assert profile_dict["user_id"] == "user_123"
        assert profile_dict["average_transaction_amount"] == 150.0
        assert len(profile_dict["typical_locations"]) == 2


class TestBehavioralAnomaly:
    """Test cases for BehavioralAnomaly class."""
    
    def test_initialization(self):
        """Test behavioral anomaly initialization."""
        anomaly = BehavioralAnomaly(
            anomaly_id="anomaly_123",
            anomaly_type=AnomalyType.TRANSACTION_FREQUENCY,
            user_id="user_123",
            description="Unusual transaction frequency detected",
            severity=AnomalySeverity.HIGH,
            confidence=0.85,
            detected_at=datetime.now(),
            transaction_data={"recent_count": 20, "typical_count": 5},
            affected_attributes=["transaction_count", "time_pattern"]
        )
        
        assert anomaly.anomaly_id == "anomaly_123"
        assert anomaly.anomaly_type == AnomalyType.TRANSACTION_FREQUENCY
        assert anomaly.user_id == "user_123"
        assert anomaly.severity == AnomalySeverity.HIGH
        assert anomaly.confidence == 0.85
        assert len(anomaly.affected_attributes) == 2
    
    def test_calculate_severity_score(self):
        """Test severity score calculation."""
        anomaly = BehavioralAnomaly(
            anomaly_id="test",
            anomaly_type=AnomalyType.LOCATION_CHANGE,
            user_id="user_123",
            description="Test",
            severity=AnomalySeverity.MEDIUM,
            confidence=0.7,
            detected_at=datetime.now(),
            transaction_data={},
            affected_attributes=[]
        )
        
        severity_score = anomaly.get_severity_score()
        assert isinstance(severity_score, float)
        assert 0 <= severity_score <= 1
    
    def test_is_actionable(self):
        """Test anomaly actionability determination."""
        # High confidence, high severity anomaly
        critical_anomaly = BehavioralAnomaly(
            anomaly_id="critical",
            anomaly_type=AnomalyType.AMOUNT_PATTERN,
            user_id="user_123",
            description="Critical anomaly",
            severity=AnomalySeverity.CRITICAL,
            confidence=0.95,
            detected_at=datetime.now(),
            transaction_data={},
            affected_attributes=[]
        )
        assert critical_anomaly.is_actionable() is True
        
        # Low confidence, low severity anomaly
        minor_anomaly = BehavioralAnomaly(
            anomaly_id="minor",
            anomaly_type=AnomalyType.DEVICE_CHANGE,
            user_id="user_123",
            description="Minor anomaly",
            severity=AnomalySeverity.LOW,
            confidence=0.3,
            detected_at=datetime.now(),
            transaction_data={},
            affected_attributes=[]
        )
        assert minor_anomaly.is_actionable() is False
    
    def test_to_dict(self):
        """Test behavioral anomaly serialization."""
        anomaly = BehavioralAnomaly(
            anomaly_id="anomaly_123",
            anomaly_type=AnomalyType.TRANSACTION_PATTERN,
            user_id="user_123",
            description="Test anomaly",
            severity=AnomalySeverity.HIGH,
            confidence=0.8,
            detected_at=datetime(2023, 10, 26, 12, 0, 0),
            transaction_data={"pattern": "rapid_sequence"},
            affected_attributes=["frequency", "timing"]
        )
        
        anomaly_dict = anomaly.to_dict()
        
        assert isinstance(anomaly_dict, dict)
        assert anomaly_dict["anomaly_id"] == "anomaly_123"
        assert anomaly_dict["anomaly_type"] == "transaction_pattern"
        assert anomaly_dict["severity"] == "high"
        assert "detected_at" in anomaly_dict


class TestBehavioralAnalyzer:
    """Test cases for BehavioralAnalyzer class."""
    
    def test_initialization(self):
        """Test behavioral analyzer initialization."""
        analyzer = BehavioralAnalyzer()
        assert analyzer.analysis_window_days == 30
        assert analyzer.minimum_transactions == 5
        assert analyzer.anomaly_threshold == 0.7
        assert len(analyzer.user_profiles) == 0
    
    def test_analyze_user_behavior(self, user_profiles):
        """Test comprehensive user behavior analysis."""
        analyzer = BehavioralAnalyzer()
        
        # Load user profiles
        for profile in user_profiles[:10]:
            analyzer.user_profiles[profile.user_id] = profile
        
        # Analyze specific user
        user_id = user_profiles[0].user_id
        result = analyzer.analyze_user_behavior(user_id)
        
        assert isinstance(result, dict)
        assert "user_id" in result
        assert "behavioral_score" in result
        assert "anomalies" in result
        assert "recommendations" in result
        assert result["user_id"] == user_id
    
    def test_detect_transaction_frequency_anomaly(self):
        """Test transaction frequency anomaly detection."""
        analyzer = BehavioralAnalyzer()
        
        # Create user profile with typical frequency
        profile = UserProfile(
            user_id="user_test",
            account_created=datetime.now() - timedelta(days=60),
            average_transaction_amount=100.0,
            transaction_frequency_per_day=2,  # Typical: 2 per day
            typical_locations=["US"],
            typical_devices=["device_abc"],
            typical_payment_methods=["credit_card"]
        )
        
        # Analyze recent transaction pattern - much higher frequency
        recent_transactions = [15, 18, 22, 19, 16, 20, 17, 21, 14, 23]  # ~18-23 per day
        anomaly = analyzer._detect_transaction_frequency_anomaly(profile, recent_transactions)
        
        assert anomaly is not None
        assert anomaly.anomaly_type == AnomalyType.TRANSACTION_FREQUENCY
        assert anomaly.severity in [AnomalySeverity.HIGH, AnomalySeverity.CRITICAL]
        assert anomaly.confidence > 0.7
    
    def test_detect_location_anomaly(self):
        """Test location anomaly detection."""
        analyzer = BehavioralAnalyzer()
        
        profile = UserProfile(
            user_id="user_test",
            account_created=datetime.now() - timedelta(days=60),
            average_transaction_amount=100.0,
            transaction_frequency_per_day=2,
            typical_locations=["US", "CA"],  # Typically US/CA
            typical_devices=["device_abc"],
            typical_payment_methods=["credit_card"]
        )
        
        # Recent transactions from unusual location
        recent_transaction = {
            "amount": 150.0,
            "location": {"country": "CN", "city": "Beijing"},
            "timestamp": datetime.now()
        }
        
        anomaly = analyzer._detect_location_anomaly(profile, [recent_transaction])
        
        assert anomaly is not None
        assert anomaly.anomaly_type == AnomalyType.LOCATION_CHANGE
        assert "CN" not in profile.typical_locations
    
    def test_detect_amount_anomaly(self):
        """Test transaction amount anomaly detection."""
        analyzer = BehavioralAnalyzer()
        
        profile = UserProfile(
            user_id="user_test",
            account_created=datetime.now() - timedelta(days=60),
            average_transaction_amount=100.0,  # Typical amount
            transaction_frequency_per_day=2,
            typical_locations=["US"],
            typical_devices=["device_abc"],
            typical_payment_methods=["credit_card"]
        )
        
        # Recent large transactions
        recent_transactions = [
            {"amount": 5000.0, "timestamp": datetime.now() - timedelta(hours=1)},
            {"amount": 4500.0, "timestamp": datetime.now() - timedelta(hours=2)}
        ]
        
        anomaly = analyzer._detect_amount_anomaly(profile, recent_transactions)
        
        assert anomaly is not None
        assert anomaly.anomaly_type == AnomalyType.AMOUNT_PATTERN
        assert anomaly.severity == AnomalySeverity.HIGH
    
    def test_detect_device_anomaly(self):
        """Test device anomaly detection."""
        analyzer = BehavioralAnalyzer()
        
        profile = UserProfile(
            user_id="user_test",
            account_created=datetime.now() - timedelta(days=60),
            average_transaction_amount=100.0,
            transaction_frequency_per_day=2,
            typical_locations=["US"],
            typical_devices=["device_abc"],  # Typically uses device_abc
            typical_payment_methods=["credit_card"]
        )
        
        # Recent transaction from new device
        recent_transaction = {
            "amount": 150.0,
            "device_fingerprint": "device_new",  # New device
            "timestamp": datetime.now()
        }
        
        anomaly = analyzer._detect_device_anomaly(profile, [recent_transaction])
        
        assert anomaly is not None
        assert anomaly.anomaly_type == AnomalyType.DEVICE_CHANGE
        assert "device_new" not in profile.typical_devices
    
    def test_detect_time_pattern_anomaly(self):
        """Test time pattern anomaly detection."""
        analyzer = BehavioralAnalyzer()
        
        profile = UserProfile(
            user_id="user_test",
            account_created=datetime.now() - timedelta(days=60),
            average_transaction_amount=100.0,
            transaction_frequency_per_day=2,
            typical_locations=["US"],
            typical_devices=["device_abc"],
            typical_payment_methods=["credit_card"]
        )
        
        # Recent transaction at unusual time (3 AM)
        recent_transaction = {
            "amount": 150.0,
            "timestamp": datetime.now().replace(hour=3, minute=0),  # 3 AM
            "user_id": "user_test"
        }
        
        anomaly = analyzer._detect_time_pattern_anomaly(profile, [recent_transaction])
        
        assert anomaly is not None
        assert anomaly.anomaly_type == AnomalyType.TIME_PATTERN
    
    def test_calculate_behavioral_score(self, user_profiles):
        """Test behavioral score calculation."""
        analyzer = BehavioralAnalyzer()
        
        profile = user_profiles[0]
        
        score = analyzer._calculate_behavioral_score(profile)
        
        assert isinstance(score, float)
        assert 0 <= score <= 100
        assert score == profile.behavioral_score  # Should match profile score
    
    def test_generate_recommendations(self, user_profiles):
        """Test recommendation generation based on anomalies."""
        analyzer = BehavioralAnalyzer()
        
        profile = user_profiles[0]
        
        # Create some anomalies
        anomalies = [
            BehavioralAnomaly(
                anomaly_id="1",
                anomaly_type=AnomalyType.TRANSACTION_FREQUENCY,
                user_id=profile.user_id,
                description="High frequency",
                severity=AnomalySeverity.HIGH,
                confidence=0.9,
                detected_at=datetime.now(),
                transaction_data={},
                affected_attributes=["frequency"]
            ),
            BehavioralAnomaly(
                anomaly_id="2",
                anomaly_type=AnomalyType.LOCATION_CHANGE,
                user_id=profile.user_id,
                description="Location change",
                severity=AnomalySeverity.MEDIUM,
                confidence=0.8,
                detected_at=datetime.now(),
                transaction_data={},
                affected_attributes=["location"]
            )
        ]
        
        recommendations = analyzer._generate_recommendations(profile, anomalies)
        
        assert isinstance(recommendations, list)
        assert len(recommendations) > 0
        assert any("frequency" in rec.lower() for rec in recommendations)
        assert any("location" in rec.lower() for rec in recommendations)
    
    def test_batch_user_analysis(self, user_profiles):
        """Test batch user analysis."""
        analyzer = BehavioralAnalyzer()
        
        # Load multiple user profiles
        for profile in user_profiles[:20]:
            analyzer.user_profiles[profile.user_id] = profile
        
        # Analyze all users
        results = analyzer.batch_analyze_users()
        
        assert isinstance(results, dict)
        assert len(results) == 20
        for user_id, result in results.items():
            assert "behavioral_score" in result
            assert "anomaly_count" in result
            assert "risk_level" in result
    
    def test_update_user_profile(self):
        """Test user profile updates."""
        analyzer = BehavioralAnalyzer()
        
        # Create initial profile
        initial_profile = UserProfile(
            user_id="user_update_test",
            account_created=datetime.now() - timedelta(days=30),
            average_transaction_amount=100.0,
            transaction_frequency_per_day=1,
            typical_locations=["US"],
            typical_devices=["device_abc"],
            typical_payment_methods=["credit_card"]
        )
        
        analyzer.user_profiles["user_update_test"] = initial_profile
        
        # New transaction to update profile
        new_transaction = {
            "amount": 300.0,
            "location": {"country": "US", "city": "Los Angeles"},
            "device_fingerprint": "device_def",
            "payment_method": "debit_card",
            "timestamp": datetime.now()
        }
        
        analyzer.update_user_profile("user_update_test", new_transaction)
        
        # Verify updates
        updated_profile = analyzer.user_profiles["user_update_test"]
        assert updated_profile.average_transaction_amount > 100.0
        assert len(updated_profile.typical_devices) == 2
        assert "debit_card" in updated_profile.typical_payment_methods
    
    def test_get_behavioral_insights(self):
        """Test behavioral insights generation."""
        analyzer = BehavioralAnalyzer()
        
        # Add some test profiles with varying patterns
        for i in range(10):
            profile = UserProfile(
                user_id=f"user_{i}",
                account_created=datetime.now() - timedelta(days=30 + i * 10),
                average_transaction_amount=100.0 + i * 50,
                transaction_frequency_per_day=1 + i,
                typical_locations=["US", "CA"] if i < 5 else ["US", "CN"],
                typical_devices=[f"device_{i}"],
                typical_payment_methods=["credit_card"]
            )
            analyzer.user_profiles[profile.user_id] = profile
        
        insights = analyzer.get_behavioral_insights()
        
        assert isinstance(insights, dict)
        assert "user_count" in insights
        assert "average_behavioral_score" in insights
        assert "common_patterns" in insights
        assert "risk_distribution" in insights
        assert insights["user_count"] == 10
    
    def test_anomaly_trend_analysis(self):
        """Test anomaly trend analysis over time."""
        analyzer = BehavioralAnalyzer()
        
        # Create profile with historical anomalies
        profile = UserProfile(
            user_id="user_trend_test",
            account_created=datetime.now() - timedelta(days=90),
            average_transaction_amount=100.0,
            transaction_frequency_per_day=2,
            typical_locations=["US"],
            typical_devices=["device_abc"],
            typical_payment_methods=["credit_card"]
        )
        
        analyzer.user_profiles[profile.user_id] = profile
        
        # Add historical anomaly data
        for i in range(5):
            anomaly = BehavioralAnomaly(
                anomaly_id=f"anomaly_{i}",
                anomaly_type=AnomalyType.TRANSACTION_FREQUENCY,
                user_id=profile.user_id,
                description=f"Frequency anomaly {i}",
                severity=AnomalySeverity.MEDIUM,
                confidence=0.8,
                detected_at=datetime.now() - timedelta(days=i * 7),
                transaction_data={},
                affected_attributes=["frequency"]
            )
            analyzer._user_anomalies[profile.user_id].append(anomaly)
        
        trends = analyzer.analyze_anomaly_trends(profile.user_id)
        
        assert isinstance(trends, dict)
        assert "frequency_trend" in trends
        assert "severity_trend" in trends
        assert "pattern_changes" in trends
    
    @pytest.mark.slow
    def test_performance_with_large_dataset(self):
        """Test performance with large dataset."""
        analyzer = BehavioralAnalyzer()
        
        # Create large number of user profiles
        for i in range(1000):
            profile = UserProfile(
                user_id=f"user_{i}",
                account_created=datetime.now() - timedelta(days=random.randint(30, 365)),
                average_transaction_amount=random.uniform(50, 500),
                transaction_frequency_per_day=random.randint(1, 10),
                typical_locations=random.choice([["US"], ["US", "CA"], ["US", "CN"]]),
                typical_devices=[f"device_{random.randint(1, 100)}"],
                typical_payment_methods=random.choice([["credit_card"], ["credit_card", "debit_card"]]),
                risk_score=random.randint(10, 90),
                behavioral_score=random.randint(20, 80)
            )
            analyzer.user_profiles[profile.user_id] = profile
        
        # Time the batch analysis
        import time
        start_time = time.time()
        
        results = analyzer.batch_analyze_users()
        
        end_time = time.time()
        processing_time = end_time - start_time
        
        # Should process 1000 users in reasonable time
        assert processing_time < 30.0  # Less than 30 seconds
        assert len(results) == 1000