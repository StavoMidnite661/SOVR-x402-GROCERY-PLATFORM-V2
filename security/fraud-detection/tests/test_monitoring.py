"""
Unit tests for transaction monitoring components.
"""
import pytest
from unittest.mock import Mock, patch, AsyncMock
from datetime import datetime, timedelta
import json
import asyncio

from monitoring.transaction_monitor import (
    TransactionPattern,
    RuleEngine,
    PatternDetector,
    RealTimeTransactionMonitor,
    FraudPatternType
)


class TestTransactionPattern:
    """Test cases for TransactionPattern class."""
    
    def test_initialization(self):
        """Test transaction pattern initialization."""
        pattern = TransactionPattern(
            pattern_id="test_pattern",
            pattern_type=FraudPatternType.HIGH_VELOCITY,
            name="High Velocity Transactions",
            description="Multiple transactions in short time",
            rules=[{"field": "amount", "operator": ">", "value": 1000}],
            severity="high",
            threshold=5
        )
        
        assert pattern.pattern_id == "test_pattern"
        assert pattern.pattern_type == FraudPatternType.HIGH_VELOCITY
        assert pattern.name == "High Velocity Transactions"
        assert pattern.severity == "high"
        assert pattern.threshold == 5
        assert len(pattern.rules) == 1
    
    def test_match_transaction_success(self):
        """Test successful transaction pattern matching."""
        pattern = TransactionPattern(
            pattern_id="test_pattern",
            pattern_type=FraudPatternType.LARGE_AMOUNT,
            name="Large Amount",
            description="Unusually large transaction",
            rules=[{"field": "amount", "operator": ">", "value": 1000}],
            severity="medium",
            threshold=1
        )
        
        transaction = {
            "amount": 1500.0,
            "user_id": "user_123",
            "timestamp": datetime.now()
        }
        
        matches, confidence = pattern.match_transaction(transaction)
        assert matches is True
        assert isinstance(confidence, float)
        assert confidence > 0.5
    
    def test_match_transaction_failure(self):
        """Test failed transaction pattern matching."""
        pattern = TransactionPattern(
            pattern_id="test_pattern",
            pattern_type=FraudPatternType.LARGE_AMOUNT,
            name="Large Amount",
            description="Unusually large transaction",
            rules=[{"field": "amount", "operator": ">", "value": 1000}],
            severity="medium",
            threshold=1
        )
        
        transaction = {
            "amount": 500.0,
            "user_id": "user_123",
            "timestamp": datetime.now()
        }
        
        matches, confidence = pattern.match_transaction(transaction)
        assert matches is False
        assert confidence < 0.5
    
    def test_match_transaction_complex_rules(self):
        """Test pattern matching with complex rules."""
        pattern = TransactionPattern(
            pattern_id="test_pattern",
            pattern_type=FraudPatternType.ROUND_AMOUNT,
            name="Round Amount",
            description="Transactions with round amounts",
            rules=[
                {"field": "amount", "operator": "mod_100", "value": 0},
                {"field": "amount", "operator": ">=", "value": 100}
            ],
            severity="low",
            threshold=1
        )
        
        # Transaction matching both rules
        transaction = {
            "amount": 500.0,
            "user_id": "user_123",
            "timestamp": datetime.now()
        }
        
        matches, confidence = pattern.match_transaction(transaction)
        assert matches is True
        
        # Transaction not matching all rules
        transaction2 = {
            "amount": 150.0,
            "user_id": "user_123",
            "timestamp": datetime.now()
        }
        
        matches2, confidence2 = pattern.match_transaction(transaction2)
        assert matches2 is False


class TestRuleEngine:
    """Test cases for RuleEngine class."""
    
    def test_initialization(self):
        """Test rule engine initialization."""
        engine = RuleEngine()
        assert len(engine.rules) == 0
        assert engine.default_severity == "medium"
    
    def test_add_rule(self):
        """Test adding rules to the engine."""
        engine = RuleEngine()
        
        rule = {
            "id": "large_amount_rule",
            "field": "amount",
            "operator": ">",
            "value": 1000,
            "severity": "high",
            "description": "Large transaction amount"
        }
        
        engine.add_rule(rule)
        assert len(engine.rules) == 1
        assert engine.rules[0]["id"] == "large_amount_rule"
    
    def test_evaluate_single_transaction(self):
        """Test single transaction evaluation."""
        engine = RuleEngine()
        
        # Add multiple rules
        rules = [
            {
                "id": "large_amount",
                "field": "amount",
                "operator": ">",
                "value": 1000,
                "severity": "high",
                "description": "Large amount"
            },
            {
                "id": "international",
                "field": "country",
                "operator": "in",
                "value": ["CN", "RU", "NG"],
                "severity": "medium",
                "description": "International location"
            }
        ]
        
        for rule in rules:
            engine.add_rule(rule)
        
        # Test transaction that matches one rule
        transaction1 = {
            "amount": 1500.0,
            "country": "US",
            "user_id": "user_123"
        }
        
        violations = engine.evaluate_transaction(transaction1)
        assert len(violations) == 1
        assert violations[0]["rule_id"] == "large_amount"
        
        # Test transaction that matches no rules
        transaction2 = {
            "amount": 500.0,
            "country": "US",
            "user_id": "user_123"
        }
        
        violations2 = engine.evaluate_transaction(transaction2)
        assert len(violations2) == 0
        
        # Test transaction that matches multiple rules
        transaction3 = {
            "amount": 2000.0,
            "country": "CN",
            "user_id": "user_123"
        }
        
        violations3 = engine.evaluate_transaction(transaction3)
        assert len(violations3) == 2
    
    def test_evaluate_batch(self):
        """Test batch transaction evaluation."""
        engine = RuleEngine()
        
        engine.add_rule({
            "id": "large_amount",
            "field": "amount",
            "operator": ">",
            "value": 1000,
            "severity": "high",
            "description": "Large amount"
        })
        
        transactions = [
            {"amount": 1500.0, "user_id": "user_1"},
            {"amount": 500.0, "user_id": "user_2"},
            {"amount": 2000.0, "user_id": "user_3"}
        ]
        
        results = engine.evaluate_batch(transactions)
        
        assert len(results) == 3
        assert len(results[0]) == 1  # user_1 has 1 violation
        assert len(results[1]) == 0  # user_2 has 0 violations
        assert len(results[2]) == 1  # user_3 has 1 violation
    
    def test_custom_operators(self):
        """Test custom operators functionality."""
        engine = RuleEngine()
        
        # Test modulo operator
        engine.add_rule({
            "id": "round_amount",
            "field": "amount",
            "operator": "mod_100",
            "value": 0,
            "severity": "low",
            "description": "Round amount"
        })
        
        transaction = {"amount": 500.0, "user_id": "user_123"}
        violations = engine.evaluate_transaction(transaction)
        assert len(violations) == 1
        
        # Test regex operator
        engine.add_rule({
            "id": "suspicious_email",
            "field": "email",
            "operator": "regex",
            "value": r".*@temporary.*",
            "severity": "high",
            "description": "Temporary email"
        })
        
        transaction2 = {"email": "user@temp-mail.com", "user_id": "user_456"}
        violations2 = engine.evaluate_transaction(transaction2)
        assert len(violations2) == 1
    
    def test_dynamic_rule_loading(self):
        """Test loading rules from external sources."""
        engine = RuleEngine()
        
        # Test loading from JSON
        rules_json = json.dumps([
            {
                "id": "rule1",
                "field": "amount",
                "operator": ">",
                "value": 1000,
                "severity": "high"
            }
        ])
        
        engine.load_rules_from_json(rules_json)
        assert len(engine.rules) == 1


class TestPatternDetector:
    """Test cases for PatternDetector class."""
    
    def test_initialization(self):
        """Test pattern detector initialization."""
        detector = PatternDetector()
        assert len(detector.patterns) > 0
        assert detector.default_confidence_threshold == 0.5
    
    def test_detect_high_velocity_pattern(self):
        """Test high velocity pattern detection."""
        detector = PatternDetector()
        
        transactions = [
            {
                "transaction_id": "tx1",
                "user_id": "user_123",
                "amount": 500.0,
                "timestamp": datetime.now() - timedelta(minutes=5)
            },
            {
                "transaction_id": "tx2",
                "user_id": "user_123",
                "amount": 750.0,
                "timestamp": datetime.now() - timedelta(minutes=3)
            },
            {
                "transaction_id": "tx3",
                "user_id": "user_123",
                "amount": 600.0,
                "timestamp": datetime.now() - timedelta(minutes=1)
            }
        ]
        
        patterns = detector.detect_patterns(transactions)
        
        assert len(patterns) >= 1
        velocity_patterns = [p for p in patterns if p["pattern_type"] == "high_velocity"]
        assert len(velocity_patterns) >= 1
    
    def test_detect_structuring_pattern(self):
        """Test structuring pattern detection."""
        detector = PatternDetector()
        
        transactions = [
            {
                "transaction_id": "tx1",
                "user_id": "user_123",
                "amount": 9500.0,
                "timestamp": datetime.now() - timedelta(days=1)
            },
            {
                "transaction_id": "tx2",
                "user_id": "user_123",
                "amount": 9800.0,
                "timestamp": datetime.now() - timedelta(days=2)
            },
            {
                "transaction_id": "tx3",
                "user_id": "user_123",
                "amount": 9700.0,
                "timestamp": datetime.now() - timedelta(days=3)
            }
        ]
        
        patterns = detector.detect_patterns(transactions)
        
        structuring_patterns = [p for p in patterns if p["pattern_type"] == "structuring"]
        assert len(structuring_patterns) >= 1
    
    def test_detect_geographic_anomaly(self):
        """Test geographic anomaly detection."""
        detector = PatternDetector()
        
        transactions = [
            {
                "transaction_id": "tx1",
                "user_id": "user_123",
                "amount": 500.0,
                "location": {"latitude": 40.7128, "longitude": -74.0060},  # NYC
                "timestamp": datetime.now() - timedelta(minutes=30)
            },
            {
                "transaction_id": "tx2",
                "user_id": "user_123",
                "amount": 600.0,
                "location": {"latitude": 34.0522, "longitude": -118.2437},  # LA
                "timestamp": datetime.now() - timedelta(minutes=10)
            }
        ]
        
        patterns = detector.detect_patterns(transactions)
        
        geo_patterns = [p for p in patterns if "geographic" in p["pattern_type"]]
        assert len(geo_patterns) >= 1
    
    def test_detect_device_switching(self):
        """Test device switching pattern detection."""
        detector = PatternDetector()
        
        transactions = [
            {
                "transaction_id": "tx1",
                "user_id": "user_123",
                "amount": 500.0,
                "device_fingerprint": "device_abc",
                "timestamp": datetime.now() - timedelta(minutes=10)
            },
            {
                "transaction_id": "tx2",
                "user_id": "user_123",
                "amount": 600.0,
                "device_fingerprint": "device_xyz",
                "timestamp": datetime.now() - timedelta(minutes=5)
            },
            {
                "transaction_id": "tx3",
                "user_id": "user_123",
                "amount": 550.0,
                "device_fingerprint": "device_def",
                "timestamp": datetime.now() - timedelta(minutes=1)
            }
        ]
        
        patterns = detector.detect_patterns(transactions)
        
        device_patterns = [p for p in patterns if "device" in p["pattern_type"]]
        assert len(device_patterns) >= 1


class TestRealTimeTransactionMonitor:
    """Test cases for RealTimeTransactionMonitor class."""
    
    @pytest.mark.real_time
    def test_initialization(self, test_config, mock_redis):
        """Test monitor initialization."""
        with patch('redis.Redis', return_value=mock_redis):
            monitor = RealTimeTransactionMonitor(test_config)
            assert monitor.config == test_config
            assert monitor.rule_engine is not None
            assert monitor.pattern_detector is not None
            assert monitor.is_running is False
    
    @pytest.mark.real_time
    @pytest.mark.slow
    def test_start_stop_monitoring(self, test_config, mock_redis):
        """Test starting and stopping real-time monitoring."""
        with patch('redis.Redis', return_value=mock_redis):
            monitor = RealTimeTransactionMonitor(test_config)
            
            # Mock the transaction processing
            monitor._process_transaction = AsyncMock()
            
            # Start monitoring
            monitor.start_monitoring()
            assert monitor.is_running is True
            
            # Let it run briefly
            asyncio.sleep(0.1)
            
            # Stop monitoring
            monitor.stop_monitoring()
            assert monitor.is_running is False
    
    @pytest.mark.real_time
    def test_process_transaction(self, test_config, mock_redis):
        """Test transaction processing."""
        with patch('redis.Redis', return_value=mock_redis):
            monitor = RealTimeTransactionMonitor(test_config)
            
            transaction = {
                "transaction_id": "tx_123",
                "user_id": "user_123",
                "amount": 1500.0,
                "timestamp": datetime.now(),
                "location": {"country": "US"}
            }
            
            # Mock the analysis methods
            monitor.rule_engine.evaluate_transaction = Mock(return_value=[])
            monitor.pattern_detector.detect_patterns = Mock(return_value=[])
            
            result = asyncio.run(monitor.process_transaction(transaction))
            
            assert "transaction_id" in result
            assert "fraud_score" in result
            assert "violations" in result
            assert "patterns" in result
            assert "timestamp" in result
    
    @pytest.mark.real_time
    def test_process_transaction_high_risk(self, test_config, mock_redis):
        """Test processing high-risk transaction."""
        with patch('redis.Redis', return_value=mock_redis):
            monitor = RealTimeTransactionMonitor(test_config)
            
            transaction = {
                "transaction_id": "tx_456",
                "user_id": "user_456",
                "amount": 5000.0,  # High amount
                "timestamp": datetime.now(),
                "location": {"country": "CN"},  # International
                "card_last_four": "1234"
            }
            
            # Mock high-risk violations
            monitor.rule_engine.evaluate_transaction = Mock(return_value=[
                {
                    "rule_id": "large_amount",
                    "severity": "high",
                    "description": "Large transaction amount"
                }
            ])
            
            monitor.pattern_detector.detect_patterns = Mock(return_value=[
                {
                    "pattern_type": "large_amount",
                    "confidence": 0.9,
                    "description": "Suspicious amount"
                }
            ])
            
            result = asyncio.run(monitor.process_transaction(transaction))
            
            assert result["fraud_score"] > 0.5
            assert len(result["violations"]) > 0
            assert result["risk_level"] in ["high", "critical"]
    
    @pytest.mark.real_time
    @pytest.mark.slow
    def test_batch_processing_performance(self, test_config, mock_redis, performance_monitor):
        """Test batch processing performance."""
        with patch('redis.Redis', return_value=mock_redis):
            monitor = RealTimeTransactionMonitor(test_config)
            monitor.rule_engine.evaluate_transaction = Mock(return_value=[])
            monitor.pattern_detector.detect_patterns = Mock(return_value=[])
            
            transactions = [
                {
                    "transaction_id": f"tx_{i}",
                    "user_id": f"user_{i % 10}",
                    "amount": 500.0 + i,
                    "timestamp": datetime.now() - timedelta(minutes=i)
                }
                for i in range(100)
            ]
            
            performance_monitor["start_timer"]()
            
            results = asyncio.run(monitor.process_transaction_batch(transactions))
            
            performance_monitor["end_timer"]()
            performance_monitor["calculate_throughput"](len(transactions))
            
            assert len(results) == 100
            assert performance_monitor["duration"] < 5.0  # Should process 100 tx in <5s
            assert performance_monitor["throughput"] > 20.0  # Should be >20 tx/sec
    
    @pytest.mark.real_time
    def test_alert_threshold_configuration(self, test_config, mock_redis):
        """Test alert threshold configuration."""
        with patch('redis.Redis', return_value=mock_redis):
            monitor = RealTimeTransactionMonitor(test_config)
            
            # Configure low threshold for testing
            monitor.fraud_score_threshold = 0.3
            monitor.pattern_confidence_threshold = 0.6
            
            transaction = {
                "transaction_id": "tx_test",
                "user_id": "user_test",
                "amount": 2000.0,
                "timestamp": datetime.now()
            }
            
            # Mock high fraud score
            monitor.rule_engine.evaluate_transaction = Mock(return_value=[
                {
                    "rule_id": "large_amount",
                    "severity": "medium",
                    "description": "Large amount"
                }
            ])
            
            result = asyncio.run(monitor.process_transaction(transaction))
            
            # Should trigger alert due to low threshold
            assert result["should_alert"] is True
    
    @pytest.mark.real_time
    def test_transaction_metrics(self, test_config, mock_redis):
        """Test transaction metrics tracking."""
        with patch('redis.Redis', return_value=mock_redis):
            monitor = RealTimeTransactionMonitor(test_config)
            
            # Process some transactions
            for i in range(10):
                transaction = {
                    "transaction_id": f"tx_{i}",
                    "user_id": f"user_{i % 5}",
                    "amount": 500.0 + i * 100,
                    "timestamp": datetime.now() - timedelta(minutes=i)
                }
                
                monitor.rule_engine.evaluate_transaction = Mock(return_value=[])
                monitor.pattern_detector.detect_patterns = Mock(return_value=[])
                
                asyncio.run(monitor.process_transaction(transaction))
            
            metrics = monitor.get_metrics()
            
            assert "total_transactions" in metrics
            assert "fraud_detected" in metrics
            assert "average_processing_time" in metrics
            assert metrics["total_transactions"] == 10
    
    @pytest.mark.real_time
    def test_pause_resume_monitoring(self, test_config, mock_redis):
        """Test pause and resume functionality."""
        with patch('redis.Redis', return_value=mock_redis):
            monitor = RealTimeTransactionMonitor(test_config)
            monitor._process_transaction = AsyncMock()
            
            # Start monitoring
            monitor.start_monitoring()
            assert monitor.is_running is True
            
            # Pause monitoring
            monitor.pause_monitoring()
            assert monitor.is_paused is True
            
            # Resume monitoring
            monitor.resume_monitoring()
            assert monitor.is_paused is False
            
            # Stop monitoring
            monitor.stop_monitoring()
            assert monitor.is_running is False