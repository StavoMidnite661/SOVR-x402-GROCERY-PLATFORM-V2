"""
Unit tests for velocity checking and list management components.
"""
import pytest
from unittest.mock import Mock, patch, MagicMock
from datetime import datetime, timedelta
import json

from velocity.velocity_checker import (
    VelocityLimit,
    VelocityViolation,
    VelocityTracker,
    StructuredTransactionDetector,
    VelocityCheckingSystem
)

from lists.list_manager import (
    ListEntry,
    ListType,
    ListManager,
    AutomatedListUpdater
)


# Velocity Checking Tests
class TestVelocityLimit:
    """Test cases for VelocityLimit class."""
    
    def test_initialization(self):
        """Test velocity limit initialization."""
        limit = VelocityLimit(
            limit_type="transactions_per_hour",
            max_count=10,
            window_minutes=60,
            user_id="user_123",
            merchant_id=None,
            card_last_four=None
        )
        
        assert limit.limit_type == "transactions_per_hour"
        assert limit.max_count == 10
        assert limit.window_minutes == 60
        assert limit.user_id == "user_123"
        assert limit.merchant_id is None
    
    def test_check_limit_exceeded(self):
        """Test limit exceeded checking."""
        limit = VelocityLimit(
            limit_type="transactions_per_hour",
            max_count=5,
            window_minutes=60,
            user_id="user_123"
        )
        
        # Test with count below limit
        assert limit.is_exceeded(3) is False
        
        # Test with count at limit
        assert limit.is_exceeded(5) is False
        
        # Test with count above limit
        assert limit.is_exceeded(6) is True
        assert limit.is_exceeded(10) is True
    
    def test_calculate_time_remaining(self):
        """Test time remaining calculation."""
        limit = VelocityLimit(
            limit_type="amount_per_day",
            max_amount=1000.0,
            window_minutes=1440,  # 24 hours
            user_id="user_123"
        )
        
        # Calculate remaining time
        remaining = limit.get_time_remaining()
        assert isinstance(remaining, timedelta)
        assert remaining <= timedelta(minutes=1440)
    
    def test_to_dict(self):
        """Test velocity limit serialization."""
        limit = VelocityLimit(
            limit_type="transactions_per_day",
            max_count=20,
            window_minutes=1440,
            user_id="user_123"
        )
        
        limit_dict = limit.to_dict()
        
        assert isinstance(limit_dict, dict)
        assert limit_dict["limit_type"] == "transactions_per_day"
        assert limit_dict["max_count"] == 20
        assert limit_dict["window_minutes"] == 1440


class TestVelocityViolation:
    """Test cases for VelocityViolation class."""
    
    def test_initialization(self):
        """Test velocity violation initialization."""
        violation = VelocityViolation(
            violation_id="violation_123",
            limit_type="transactions_per_hour",
            current_count=15,
            max_count=10,
            time_window_minutes=60,
            user_id="user_123",
            timestamp=datetime.now(),
            transaction_data={"recent_transactions": 15}
        )
        
        assert violation.violation_id == "violation_123"
        assert violation.limit_type == "transactions_per_hour"
        assert violation.current_count == 15
        assert violation.max_count == 10
        assert violation.user_id == "user_123"
        assert isinstance(violation.timestamp, datetime)
    
    def test_calculate_violation_severity(self):
        """Test violation severity calculation."""
        violation = VelocityViolation(
            violation_id="test",
            limit_type="transactions_per_hour",
            current_count=15,
            max_count=10,
            time_window_minutes=60,
            user_id="user_123",
            timestamp=datetime.now(),
            transaction_data={}
        )
        
        severity = violation.get_severity_score()
        assert isinstance(severity, float)
        assert 0 <= severity <= 1
        assert severity > 0.5  # Should be high severity due to exceeding by 50%
    
    def test_to_dict(self):
        """Test velocity violation serialization."""
        violation = VelocityViolation(
            violation_id="violation_123",
            limit_type="amount_per_day",
            current_count=2500.0,
            max_amount=1000.0,
            time_window_minutes=1440,
            user_id="user_123",
            timestamp=datetime(2023, 10, 26, 12, 0, 0),
            transaction_data={"total_amount": 2500.0}
        )
        
        violation_dict = violation.to_dict()
        
        assert isinstance(violation_dict, dict)
        assert violation_dict["violation_id"] == "violation_123"
        assert violation_dict["limit_type"] == "amount_per_day"
        assert violation_dict["current_amount"] == 2500.0


class TestVelocityTracker:
    """Test cases for VelocityTracker class."""
    
    def test_initialization(self, test_config, mock_redis):
        """Test velocity tracker initialization."""
        with patch('redis.Redis', return_value=mock_redis):
            tracker = VelocityTracker(test_config)
            assert tracker.config == test_config
            assert len(tracker.velocity_limits) == 0
    
    def test_record_transaction(self, test_config, mock_redis):
        """Test transaction recording."""
        with patch('redis.Redis', return_value=mock_redis):
            tracker = VelocityTracker(test_config)
            
            transaction = {
                "transaction_id": "tx_123",
                "user_id": "user_123",
                "amount": 100.0,
                "timestamp": datetime.now(),
                "card_last_four": "1234"
            }
            
            # Mock successful recording
            mock_redis.zadd.return_value = 1
            mock_redis.zrem.return_value = 1
            
            result = tracker.record_transaction(transaction)
            
            assert result["status"] == "recorded"
            assert "velocity_metrics" in result
            assert "violations" in result
    
    def test_check_velocity_limits(self, test_config, mock_redis):
        """Test velocity limits checking."""
        with patch('redis.Redis', return_value=mock_redis):
            tracker = VelocityTracker(test_config)
            
            # Mock velocity data
            mock_redis.zcard.return_value = 8  # 8 transactions in last hour
            mock_redis.zrange.return_value = [f"tx_{i}".encode() for i in range(8)]
            mock_redis.get.return_value = json.dumps({"total_amount": 800.0})
            
            user_id = "user_123"
            violations = tracker.check_velocity_limits(user_id)
            
            assert isinstance(violations, list)
            # Should detect violations for high velocity
    
    def test_get_velocity_metrics(self, test_config, mock_redis):
        """Test velocity metrics retrieval."""
        with patch('redis.Redis', return_value=mock_redis):
            tracker = VelocityTracker(test_config)
            
            # Mock velocity data
            mock_redis.zcard.side_effect = [5, 25, 150]  # 1hr, 1day, 1month counts
            mock_redis.get.return_value = json.dumps({"total_amount": 1000.0})
            
            user_id = "user_123"
            metrics = tracker.get_velocity_metrics(user_id)
            
            assert isinstance(metrics, dict)
            assert "transactions_last_hour" in metrics
            assert "transactions_last_day" in metrics
            assert "transactions_last_month" in metrics
            assert "total_amount_last_hour" in metrics
            assert "amount_last_day" in metrics
    
    def test_calculate_risk_score(self, test_config, mock_redis):
        """Test velocity-based risk score calculation."""
        with patch('redis.Redis', return_value=mock_redis):
            tracker = VelocityTracker(test_config)
            
            # Mock high velocity data
            mock_redis.zcard.return_value = 20  # High velocity
            mock_redis.zrange.return_value = [f"tx_{i}".encode() for i in range(20)]
            mock_redis.get.return_value = json.dumps({"total_amount": 5000.0})
            
            user_id = "user_123"
            risk_score = tracker.calculate_risk_score(user_id)
            
            assert isinstance(risk_score, float)
            assert 0 <= risk_score <= 1
            assert risk_score > 0.5  # Should be high risk due to velocity
    
    def test_cleanup_old_data(self, test_config, mock_redis):
        """Test cleanup of old velocity data."""
        with patch('redis.Redis', return_value=mock_redis):
            tracker = VelocityTracker(test_config)
            
            # Mock successful cleanup
            mock_redis.zrem.return_value = 50  # Removed 50 old entries
            
            tracker.cleanup_old_data()
            
            # Verify cleanup was called
            assert mock_redis.zrem.call_count > 0


class TestStructuredTransactionDetector:
    """Test cases for structured transaction detection."""
    
    def test_initialization(self, test_config, mock_redis):
        """Test structured transaction detector initialization."""
        with patch('redis.Redis', return_value=mock_redis):
            detector = StructuredTransactionDetector(test_config)
            assert detector.config == test_config
            assert detector.structuring_threshold == 10000.0  # Default threshold
    
    def test_detect_structuring_pattern(self, test_config, mock_redis):
        """Test structuring pattern detection."""
        with patch('redis.Redis', return_value=mock_redis):
            detector = StructuredTransactionDetector(test_config)
            
            # Mock recent transactions near threshold
            recent_transactions = [
                {"amount": 9500.0, "timestamp": datetime.now() - timedelta(hours=1)},
                {"amount": 9800.0, "timestamp": datetime.now() - timedelta(hours=2)},
                {"amount": 9700.0, "timestamp": datetime.now() - timedelta(hours=3)},
                {"amount": 9600.0, "timestamp": datetime.now() - timedelta(hours=4)}
            ]
            
            user_id = "user_suspicious"
            
            # Mock user data
            mock_redis.get.return_value = json.dumps({"transactions": recent_transactions})
            
            is_structuring, confidence, pattern_data = detector.detect_structuring_pattern(
                user_id, recent_transactions
            )
            
            assert is_structuring is True
            assert confidence > 0.7  # Should have high confidence
            assert "pattern_strength" in pattern_data
            assert "threshold_violations" in pattern_data
    
    def test_calculate_structuring_score(self, test_config, mock_redis):
        """Test structuring score calculation."""
        with patch('redis.Redis', return_value=mock_redis):
            detector = StructuredTransactionDetector(test_config)
            
            # Transactions designed to look like structuring
            transactions = [
                {"amount": 9950.0, "timestamp": datetime.now() - timedelta(hours=1)},
                {"amount": 9900.0, "timestamp": datetime.now() - timedelta(hours=2)}
            ]
            
            score = detector._calculate_structuring_score(transactions)
            
            assert isinstance(score, float)
            assert 0 <= score <= 1
            assert score > 0.8  # Should be high score for clear structuring
    
    def test_identify_split_transactions(self, test_config, mock_redis):
        """Test identification of split transactions."""
        with patch('redis.Redis', return_value=mock_redis):
            detector = StructuredTransactionDetector(test_config)
            
            # Large transaction followed by smaller ones
            large_transaction = {"amount": 15000.0, "timestamp": datetime.now() - timedelta(hours=1)}
            split_transactions = [
                {"amount": 5000.0, "timestamp": datetime.now() - timedelta(minutes=30)},
                {"amount": 4500.0, "timestamp": datetime.now() - timedelta(minutes=15)},
                {"amount": 4800.0, "timestamp": datetime.now() - timedelta(minutes=5)}
            ]
            
            all_transactions = [large_transaction] + split_transactions
            
            is_split, confidence = detector._identify_split_pattern(all_transactions)
            
            assert is_split is True
            assert confidence > 0.6


class TestVelocityCheckingSystem:
    """Test cases for the complete velocity checking system."""
    
    def test_initialization(self, test_config, mock_redis, mock_kafka_producer):
        """Test velocity checking system initialization."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            system = VelocityCheckingSystem(test_config)
            assert system.config == test_config
            assert system.velocity_tracker is not None
            assert system.structuring_detector is not None
            assert system.is_enabled is True
    
    def test_check_transaction_velocity(self, test_config, mock_redis, mock_kafka_producer):
        """Test comprehensive transaction velocity checking."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            system = VelocityCheckingSystem(test_config)
            
            transaction = {
                "transaction_id": "tx_123",
                "user_id": "user_123",
                "amount": 1000.0,
                "timestamp": datetime.now(),
                "card_last_four": "1234",
                "merchant_id": "merchant_456"
            }
            
            # Mock velocity data
            mock_redis.zcard.return_value = 5  # 5 transactions in last hour
            mock_redis.zrange.return_value = [f"tx_{i}".encode() for i in range(5)]
            mock_redis.get.return_value = json.dumps({"total_amount": 500.0})
            mock_redis.zadd.return_value = 1
            mock_redis.zrem.return_value = 1
            
            result = system.check_transaction_velocity(transaction)
            
            assert "velocity_score" in result
            assert "violations" in result
            assert "structuring_detected" in result
            assert "recommendations" in result
            assert isinstance(result["velocity_score"], float)
    
    def test_high_velocity_scenario(self, test_config, mock_redis, mock_kafka_producer):
        """Test high velocity scenario detection."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            system = VelocityCheckingSystem(test_config)
            
            transaction = {
                "transaction_id": "tx_high_vel",
                "user_id": "user_high_vel",
                "amount": 500.0,
                "timestamp": datetime.now()
            }
            
            # Mock high velocity (25 transactions in last hour)
            mock_redis.zcard.return_value = 25
            mock_redis.zrange.return_value = [f"tx_{i}".encode() for i in range(25)]
            mock_redis.get.return_value = json.dumps({"total_amount": 12500.0})
            
            result = system.check_transaction_velocity(transaction)
            
            assert result["velocity_score"] > 0.8  # High score
            assert len(result["violations"]) > 0  # Should have violations
            assert "BLOCK" in str(result["recommendations"])  # Should recommend blocking
    
    def test_structuring_scenario(self, test_config, mock_redis, mock_kafka_producer):
        """Test structuring scenario detection."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            system = VelocityCheckingSystem(test_config)
            
            # Mock structuring transactions
            recent_transactions = [
                {"amount": 9950.0, "timestamp": datetime.now() - timedelta(hours=1)},
                {"amount": 9900.0, "timestamp": datetime.now() - timedelta(hours=2)},
                {"amount": 9850.0, "timestamp": datetime.now() - timedelta(hours=3)}
            ]
            
            mock_redis.get.return_value = json.dumps({"transactions": recent_transactions})
            
            user_id = "user_structuring"
            
            structuring_result = system.detect_structuring_pattern(user_id, recent_transactions)
            
            assert structuring_result["is_structuring"] is True
            assert structuring_result["confidence"] > 0.7
            assert structuring_result["pattern_type"] == "structuring"
    
    @pytest.mark.performance
    @pytest.mark.slow
    def test_batch_velocity_checking_performance(self, test_config, mock_redis, mock_kafka_producer, performance_monitor):
        """Test batch velocity checking performance."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            system = VelocityCheckingSystem(test_config)
            
            # Create batch of transactions
            transactions = [
                {
                    "transaction_id": f"tx_{i}",
                    "user_id": f"user_{i % 10}",  # 10 unique users
                    "amount": 100.0 + i,
                    "timestamp": datetime.now() - timedelta(minutes=i)
                }
                for i in range(100)
            ]
            
            # Mock consistent velocity data
            mock_redis.zcard.return_value = 3
            mock_redis.zrange.return_value = [b"tx1", b"tx2", b"tx3"]
            mock_redis.get.return_value = json.dumps({"total_amount": 300.0})
            
            performance_monitor["start_timer"]()
            
            results = system.batch_check_transactions(transactions)
            
            performance_monitor["end_timer"]()
            performance_monitor["calculate_throughput"](len(transactions))
            
            assert len(results) == 100
            assert performance_monitor["duration"] < 10.0  # Should process 100 tx in <10s
            assert performance_monitor["throughput"] > 10.0  # Should be >10 tx/sec


# List Management Tests
class TestListEntry:
    """Test cases for ListEntry class."""
    
    def test_initialization(self):
        """Test list entry initialization."""
        entry = ListEntry(
            entry_id="entry_123",
            list_type=ListType.IP_BLACKLIST,
            value="192.168.1.100",
            reason="Suspicious activity",
            created_at=datetime.now(),
            expires_at=datetime.now() + timedelta(days=30),
            metadata={"country": "CN", "threat_level": "high"}
        )
        
        assert entry.entry_id == "entry_123"
        assert entry.list_type == ListType.IP_BLACKLIST
        assert entry.value == "192.168.1.100"
        assert entry.reason == "Suspicious activity"
        assert entry.is_expired() is False
    
    def test_is_expired(self):
        """Test entry expiration checking."""
        # Non-expiring entry
        entry1 = ListEntry(
            entry_id="1",
            list_type=ListType.EMAIL_WHITELIST,
            value="user@example.com",
            reason="Trusted email",
            created_at=datetime.now(),
            expires_at=None
        )
        assert entry1.is_expired() is False
        
        # Expired entry
        entry2 = ListEntry(
            entry_id="2",
            list_type=ListType.IP_BLACKLIST,
            value="192.168.1.100",
            reason="Blocked IP",
            created_at=datetime.now() - timedelta(days=40),
            expires_at=datetime.now() - timedelta(days=10)
        )
        assert entry2.is_expired() is True
        
        # Future expiry
        entry3 = ListEntry(
            entry_id="3",
            list_type=ListType.CARD_BLACKLIST,
            value="4111111111111111",
            reason="Stolen card",
            created_at=datetime.now(),
            expires_at=datetime.now() + timedelta(days=10)
        )
        assert entry3.is_expired() is False
    
    def test_to_dict(self):
        """Test list entry serialization."""
        entry = ListEntry(
            entry_id="entry_123",
            list_type=ListType.DEVICE_BLACKLIST,
            value="device_abc",
            reason="Fraudulent device",
            created_at=datetime(2023, 10, 26, 12, 0, 0),
            expires_at=datetime(2023, 11, 26, 12, 0, 0),
            metadata={"fingerprint": "abc123", "threat_score": 0.9}
        )
        
        entry_dict = entry.to_dict()
        
        assert isinstance(entry_dict, dict)
        assert entry_dict["entry_id"] == "entry_123"
        assert entry_dict["list_type"] == "device_blacklist"
        assert entry_dict["value"] == "device_abc"
        assert "created_at" in entry_dict
        assert "expires_at" in entry_dict


class TestListManager:
    """Test cases for ListManager class."""
    
    def test_initialization(self, mock_redis):
        """Test list manager initialization."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            assert manager.redis_client is not None
            assert len(manager.lists) > 0
    
    def test_add_to_blacklist(self, mock_redis):
        """Test adding entries to blacklist."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            
            mock_redis.sadd.return_value = 1  # Successfully added
            
            result = manager.add_to_blacklist(
                list_type=ListType.IP_BLACKLIST,
                value="192.168.1.100",
                reason="Suspicious IP address",
                ttl_hours=24
            )
            
            assert result["status"] == "added"
            assert result["list_type"] == "ip_blacklist"
            assert result["value"] == "192.168.1.100"
    
    def test_add_to_whitelist(self, mock_redis):
        """Test adding entries to whitelist."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            
            mock_redis.sadd.return_value = 1
            
            result = manager.add_to_whitelist(
                list_type=ListType.EMAIL_WHITELIST,
                value="trusted@example.com",
                reason="Verified business email",
                ttl_days=365
            )
            
            assert result["status"] == "added"
            assert result["list_type"] == "email_whitelist"
            assert result["value"] == "trusted@example.com"
    
    def test_is_blacklisted(self, mock_redis):
        """Test blacklist checking."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            
            # Test blacklisted item
            mock_redis.sismember.return_value = True
            is_blacklisted = manager.is_blacklisted(ListType.IP_BLACKLIST, "192.168.1.100")
            assert is_blacklisted is True
            
            # Test non-blacklisted item
            mock_redis.sismember.return_value = False
            is_blacklisted = manager.is_blacklisted(ListType.IP_BLACKLIST, "192.168.1.200")
            assert is_blacklisted is False
    
    def test_is_whitelisted(self, mock_redis):
        """Test whitelist checking."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            
            # Test whitelisted item
            mock_redis.sismember.return_value = True
            is_whitelisted = manager.is_whitelisted(ListType.EMAIL_WHITELIST, "trusted@example.com")
            assert is_whitelisted is True
    
    def test_remove_from_list(self, mock_redis):
        """Test removing entries from lists."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            
            mock_redis.srem.return_value = 1  # Successfully removed
            
            result = manager.remove_from_list(ListType.IP_BLACKLIST, "192.168.1.100")
            
            assert result["status"] == "removed"
            assert result["list_type"] == "ip_blacklist"
            assert result["value"] == "192.168.1.100"
    
    def test_get_list_entries(self, mock_redis):
        """Test retrieving list entries."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            
            # Mock list data
            mock_redis.smembers.return_value = {
                b"192.168.1.100",
                b"192.168.1.101",
                b"192.168.1.102"
            }
            mock_redis.hgetall.side_effect = [
                {"reason": "Suspicious IP", "created_at": "2023-10-26T12:00:00"},
                {"reason": "Known bad IP", "created_at": "2023-10-26T13:00:00"},
                {"reason": "Fraud IP", "created_at": "2023-10-26T14:00:00"}
            ]
            
            entries = manager.get_list_entries(ListType.IP_BLACKLIST)
            
            assert len(entries) == 3
            assert all(entry.list_type == ListType.IP_BLACKLIST for entry in entries)
    
    def test_batch_add_blacklist(self, mock_redis):
        """Test batch blacklist additions."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            
            mock_redis.sadd.return_value = 1
            
            entries = [
                {"value": "192.168.1.100", "reason": "Suspicious IP 1"},
                {"value": "192.168.1.101", "reason": "Suspicious IP 2"},
                {"value": "192.168.1.102", "reason": "Suspicious IP 3"}
            ]
            
            results = manager.batch_add_blacklist(ListType.IP_BLACKLIST, entries)
            
            assert len(results) == 3
            assert all(result["status"] == "added" for result in results)
    
    def test_pattern_matching(self, mock_redis):
        """Test pattern-based list matching."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            
            # Mock pattern data
            mock_redis.keys.return_value = [b"pattern:temp-mail:*", b"pattern:suspicious-domain:*"]
            mock_redis.smembers.side_effect = [
                {b"user@temp-mail.com", b"test@tempmail.net"},
                {b"fraud-site.com", b"scam-site.net"}
            ]
            
            # Test email pattern matching
            matches = manager.find_matches(ListType.EMAIL_BLACKLIST, "user@temp-mail.com")
            
            assert len(matches) > 0
            assert any("temp-mail" in match["value"] for match in matches)
    
    def test_cleanup_expired_entries(self, mock_redis):
        """Test cleanup of expired entries."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            
            mock_redis.keys.return_value = [
                b"blacklist:ip:192.168.1.100:exp:1234567890",
                b"blacklist:email:test@expired.com:exp:1234567890"
            ]
            mock_redis.hgetall.return_value = {"expires_at": "1234567890"}  # Expired timestamp
            mock_redis.srem.return_value = 1
            
            cleaned_count = manager.cleanup_expired_entries()
            
            assert cleaned_count > 0
    
    def test_get_statistics(self, mock_redis):
        """Test list statistics retrieval."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            
            # Mock statistics data
            mock_redis.dbsize.return_value = 1000
            mock_redis.scard.side_effect = [50, 25, 15, 10]  # Different list sizes
            mock_redis.keys.return_value = [
                b"blacklist:ip:192.168.1.100",
                b"blacklist:email:test@example.com"
            ]
            mock_redis.hgetall.side_effect = [
                {"expires_at": str(int((datetime.now() + timedelta(days=30)).timestamp()))},
                {"expires_at": str(int((datetime.now() + timedelta(days=60)).timestamp()))}
            ]
            
            stats = manager.get_statistics()
            
            assert "total_entries" in stats
            assert "list_breakdown" in stats
            assert "expiring_soon" in stats
            assert stats["total_entries"] == 1000
    
    @pytest.mark.slow
    def test_performance_with_large_lists(self, mock_redis):
        """Test performance with large list operations."""
        with patch('redis.Redis', return_value=mock_redis):
            manager = ListManager()
            
            import time
            
            # Mock large list operations
            large_set = {f"ip_{i}".encode() for i in range(10000)}
            mock_redis.smembers.return_value = large_set
            
            start_time = time.time()
            
            # Simulate bulk lookup
            for i in range(100):
                mock_redis.sismember.return_value = i % 10 == 0  # 10% hit rate
                manager.is_blacklisted(ListType.IP_BLACKLIST, f"ip_{i}")
            
            end_time = time.time()
            processing_time = end_time - start_time
            
            # Should handle 100 lookups quickly
            assert processing_time < 1.0


class TestAutomatedListUpdater:
    """Test cases for automated list updater."""
    
    def test_initialization(self, mock_redis):
        """Test automated list updater initialization."""
        with patch('redis.Redis', return_value=mock_redis):
            updater = AutomatedListUpdater()
            assert updater.update_interval_hours == 24
            assert updater.is_running is False
    
    @pytest.mark.slow
    def test_update_threat_intelligence_lists(self, mock_redis, mock_http_session):
        """Test threat intelligence list updates."""
        with patch('redis.Redis', return_value=mock_redis):
            updater = AutomatedListUpdater()
            
            # Mock threat intelligence API response
            threat_data = {
                "malicious_ips": [
                    {"ip": "203.0.113.1", "reason": "C2 server", "confidence": 0.9},
                    {"ip": "203.0.113.2", "reason": "Phishing", "confidence": 0.8}
                ],
                "suspicious_domains": [
                    {"domain": "fraud-site.com", "reason": "Phishing", "confidence": 0.9}
                ]
            }
            
            mock_http_session.get.return_value.json.return_value = threat_data
            mock_http_session.get.return_value.status = 200
            mock_redis.sadd.return_value = 1
            
            updated_count = updater.update_threat_intelligence_lists()
            
            assert updated_count > 0
    
    def test_update_geographic_lists(self, mock_redis):
        """Test geographic list updates."""
        with patch('redis.Redis', return_value=mock_redis):
            updater = AutomatedListUpdater()
            
            # Mock high-risk countries list
            high_risk_countries = ["CN", "RU", "NG", "UA", "VN"]
            mock_redis.hset.return_value = 1
            
            result = updater.update_geographic_risk_lists(high_risk_countries)
            
            assert result["status"] == "updated"
            assert len(result["countries_updated"]) == 5
    
    def test_adaptive_list_management(self, mock_redis):
        """Test adaptive list management based on fraud patterns."""
        with patch('redis.Redis', return_value=mock_redis):
            updater = AutomatedListUpdater()
            
            # Mock fraud pattern analysis
            fraud_patterns = [
                {
                    "pattern_type": "velocity",
                    "frequent_ips": ["192.168.1.100", "192.168.1.101"],
                    "severity": "high"
                },
                {
                    "pattern_type": "amount",
                    "suspicious_cards": ["4111111111111111", "4222222222222222"],
                    "severity": "critical"
                }
            ]
            
            mock_redis.sadd.return_value = 1
            mock_redis.hset.return_value = 1
            
            adaptations = updater.adapt_lists_based_on_patterns(fraud_patterns)
            
            assert len(adaptations["ip_additions"]) >= 2
            assert len(adaptations["card_additions"]) >= 2
    
    def test_learning_based_list_optimization(self, mock_redis):
        """Test learning-based list optimization."""
        with patch('redis.Redis', return_value=mock_redis):
            updater = AutomatedListUpdater()
            
            # Mock list effectiveness data
            effectiveness_data = {
                "ip_blacklist": {
                    "total_entries": 1000,
                    "false_positive_rate": 0.05,
                    "true_positive_rate": 0.85,
                    "accuracy": 0.90
                },
                "email_blacklist": {
                    "total_entries": 500,
                    "false_positive_rate": 0.02,
                    "true_positive_rate": 0.90,
                    "accuracy": 0.94
                }
            }
            
            mock_redis.get.return_value = json.dumps(effectiveness_data)
            mock_redis.srem.return_value = 1  # Removal simulated
            
            optimizations = updater.optimize_lists_based_on_effectiveness()
            
            assert "recommendations" in optimizations
            assert "accuracy_improvement" in optimizations
    
    @pytest.mark.slow
    def test_continuous_list_maintenance(self, mock_redis):
        """Test continuous list maintenance process."""
        with patch('redis.Redis', return_value=mock_redis):
            updater = AutomatedListUpdater()
            
            # Mock maintenance tasks
            mock_redis.keys.return_value = [
                b"blacklist:ip:expired_ip:exp:1234567890"
            ]
            mock_redis.hgetall.return_value = {"expires_at": "1234567890"}
            mock_redis.srem.return_value = 1
            
            maintenance_result = updater.perform_continuous_maintenance()
            
            assert "cleanup_completed" in maintenance_result
            assert "entries_cleaned" in maintenance_result
            assert maintenance_result["entries_cleaned"] > 0