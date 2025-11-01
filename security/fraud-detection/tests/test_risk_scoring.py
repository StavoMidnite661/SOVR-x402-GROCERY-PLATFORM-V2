"""
Unit tests for risk scoring and assessment engines.
"""
import pytest
from unittest.mock import Mock, patch, MagicMock
from datetime import datetime, timedelta
import json

from risk_scoring.risk_engine import (
    RiskFactor,
    RiskScore,
    TransactionRiskAssessor,
    UserRiskAssessor,
    MerchantRiskAssessor,
    DeviceRiskAssessor,
    ComprehensiveRiskEngine
)


class TestRiskFactor:
    """Test cases for RiskFactor class."""
    
    def test_initialization(self):
        """Test risk factor initialization."""
        factor = RiskFactor(
            factor_type="transaction_amount",
            weight=0.25,
            score=0.8,
            confidence=0.9,
            details={"amount": 2000.0, "threshold": 1000.0}
        )
        
        assert factor.factor_type == "transaction_amount"
        assert factor.weight == 0.25
        assert factor.score == 0.8
        assert factor.confidence == 0.9
        assert factor.details["amount"] == 2000.0
    
    def test_to_dict(self):
        """Test risk factor serialization."""
        factor = RiskFactor(
            factor_type="location",
            weight=0.2,
            score=0.6,
            confidence=0.8,
            details={"country": "US"}
        )
        
        factor_dict = factor.to_dict()
        
        assert isinstance(factor_dict, dict)
        assert factor_dict["factor_type"] == "location"
        assert factor_dict["weight"] == 0.2
        assert factor_dict["score"] == 0.6
        assert factor_dict["details"]["country"] == "US"
    
    def test_calculate_composite_score(self):
        """Test composite score calculation."""
        factor1 = RiskFactor("factor1", 0.3, 0.8, 0.9, {})
        factor2 = RiskFactor("factor2", 0.7, 0.4, 0.8, {})
        
        composite = RiskFactor.calculate_composite_score([factor1, factor2])
        
        # Expected: (0.3 * 0.8 * 0.9) + (0.7 * 0.4 * 0.8) = 0.216 + 0.224 = 0.44
        expected = (0.3 * 0.8 * 0.9) + (0.7 * 0.4 * 0.8)
        assert abs(composite - expected) < 0.01


class TestRiskScore:
    """Test cases for RiskScore class."""
    
    def test_initialization(self):
        """Test risk score initialization."""
        score = RiskScore(
            overall_score=0.75,
            confidence=0.8,
            factors=[RiskFactor("amount", 0.4, 0.9, 0.9, {})],
            recommendation="BLOCK",
            timestamp=datetime.now()
        )
        
        assert score.overall_score == 0.75
        assert score.confidence == 0.8
        assert score.recommendation == "BLOCK"
        assert len(score.factors) == 1
        assert isinstance(score.timestamp, datetime)
    
    def test_risk_level_classification(self):
        """Test risk level classification."""
        score = RiskScore(overall_score=0.2, confidence=0.8, factors=[], recommendation="APPROVE")
        assert score.risk_level == "LOW"
        
        score2 = RiskScore(overall_score=0.5, confidence=0.8, factors=[], recommendation="REVIEW")
        assert score2.risk_level == "MEDIUM"
        
        score3 = RiskScore(overall_score=0.8, confidence=0.8, factors=[], recommendation="BLOCK")
        assert score3.risk_level == "HIGH"
        
        score4 = RiskScore(overall_score=0.95, confidence=0.8, factors=[], recommendation="BLOCK")
        assert score4.risk_level == "CRITICAL"
    
    def test_recommendation_mapping(self):
        """Test recommendation mapping based on score."""
        # Low score -> Approve
        score1 = RiskScore(overall_score=0.1, confidence=0.8, factors=[], recommendation="APPROVE")
        assert score1.recommendation == "APPROVE"
        
        # Medium score -> Review
        score2 = RiskScore(overall_score=0.5, confidence=0.8, factors=[], recommendation="REVIEW")
        assert score2.recommendation == "REVIEW"
        
        # High score -> Block
        score3 = RiskScore(overall_score=0.8, confidence=0.8, factors=[], recommendation="BLOCK")
        assert score3.recommendation == "BLOCK"
    
    def test_to_dict(self):
        """Test risk score serialization."""
        factors = [
            RiskFactor("amount", 0.4, 0.9, 0.9, {"amount": 2000.0}),
            RiskFactor("location", 0.6, 0.3, 0.7, {"country": "CN"})
        ]
        
        score = RiskScore(
            overall_score=0.65,
            confidence=0.8,
            factors=factors,
            recommendation="REVIEW",
            timestamp=datetime(2023, 10, 26, 12, 0, 0)
        )
        
        score_dict = score.to_dict()
        
        assert isinstance(score_dict, dict)
        assert score_dict["overall_score"] == 0.65
        assert score_dict["risk_level"] == "MEDIUM"
        assert score_dict["recommendation"] == "REVIEW"
        assert len(score_dict["factors"]) == 2


class TestTransactionRiskAssessor:
    """Test cases for TransactionRiskAssessor class."""
    
    def test_initialization(self):
        """Test transaction risk assessor initialization."""
        assessor = TransactionRiskAssessor()
        assert assessor.name == "TransactionRiskAssessor"
        assert len(assessment) > 0
    
    def test_assess_amount_risk(self):
        """Test transaction amount risk assessment."""
        assessor = TransactionRiskAssessor()
        
        # Normal amount
        normal_transaction = {
            "amount": 150.0,
            "currency": "USD",
            "timestamp": datetime.now()
        }
        
        risk = assessor._assess_amount_risk(normal_transaction)
        assert isinstance(risk, RiskFactor)
        assert risk.factor_type == "transaction_amount"
        assert risk.weight > 0
        assert 0 <= risk.score <= 1
        
        # Large amount
        large_transaction = {
            "amount": 5000.0,
            "currency": "USD",
            "timestamp": datetime.now()
        }
        
        high_risk = assessor._assess_amount_risk(large_transaction)
        assert high_risk.score > risk.score
        
        # Very small amount (potential testing)
        small_transaction = {
            "amount": 0.01,
            "currency": "USD",
            "timestamp": datetime.now()
        }
        
        low_risk = assessor._assess_amount_risk(small_transaction)
        assert low_risk.score < risk.score
    
    def test_assess_velocity_risk(self):
        """Test transaction velocity risk assessment."""
        assessor = TransactionRiskAssessor()
        
        transaction = {
            "amount": 500.0,
            "timestamp": datetime.now(),
            "user_id": "user_123"
        }
        
        # Mock velocity data
        with patch.object(assessor, '_get_velocity_data', return_value={
            "count_last_hour": 10,
            "count_last_day": 50,
            "amount_last_hour": 5000.0,
            "amount_last_day": 25000.0
        }):
            risk = assessor._assess_velocity_risk(transaction)
            
            assert isinstance(risk, RiskFactor)
            assert risk.factor_type == "velocity"
            assert risk.weight > 0
    
    def test_assess_time_pattern_risk(self):
        """Test transaction time pattern risk assessment."""
        assessor = TransactionRiskAssessor()
        
        # Transaction at unusual time (3 AM)
        unusual_transaction = {
            "amount": 500.0,
            "timestamp": datetime(2023, 10, 26, 3, 0, 0)  # 3 AM
        }
        
        risk = assessor._assess_time_pattern_risk(unusual_transaction)
        assert isinstance(risk, RiskFactor)
        assert risk.factor_type == "time_pattern"
        
        # Transaction at peak hours
        peak_transaction = {
            "amount": 500.0,
            "timestamp": datetime(2023, 10, 26, 14, 0, 0)  # 2 PM
        }
        
        lower_risk = assessor._assess_time_pattern_risk(peak_transaction)
        assert lower_risk.score < risk.score
    
    def test_assess_geographic_risk(self):
        """Test geographic risk assessment."""
        assessor = TransactionRiskAssessor()
        
        # International transaction
        international_transaction = {
            "amount": 500.0,
            "location": {
                "country": "CN",
                "city": "Beijing",
                "latitude": 39.9042,
                "longitude": 116.4074
            },
            "user_id": "user_123"
        }
        
        risk = assessor._assess_geographic_risk(international_transaction)
        assert isinstance(risk, RiskFactor)
        assert risk.factor_type == "geographic"
        
        # Domestic transaction
        domestic_transaction = {
            "amount": 500.0,
            "location": {
                "country": "US",
                "city": "New York",
                "latitude": 40.7128,
                "longitude": -74.0060
            },
            "user_id": "user_123"
        }
        
        lower_risk = assessor._assess_geographic_risk(domestic_transaction)
        assert lower_risk.score < risk.score
    
    def test_assess_payment_method_risk(self):
        """Test payment method risk assessment."""
        assessor = TransactionRiskAssessor()
        
        # Credit card transaction
        card_transaction = {
            "amount": 500.0,
            "payment_method": "credit_card",
            "card_last_four": "1234"
        }
        
        risk1 = assessor._assess_payment_method_risk(card_transaction)
        assert isinstance(risk1, RiskFactor)
        assert risk1.factor_type == "payment_method"
        
        # Crypto transaction (higher risk)
        crypto_transaction = {
            "amount": 500.0,
            "payment_method": "cryptocurrency"
        }
        
        risk2 = assessor._assess_payment_method_risk(crypto_transaction)
        assert risk2.score > risk1.score
    
    def test_assess_transaction_comprehensive(self):
        """Test comprehensive transaction risk assessment."""
        assessor = TransactionRiskAssessor()
        
        transaction = {
            "transaction_id": "tx_123",
            "amount": 2000.0,  # Large amount
            "currency": "USD",
            "timestamp": datetime(2023, 10, 26, 2, 0, 0),  # Unusual time
            "location": {
                "country": "CN",  # International
                "city": "Beijing"
            },
            "payment_method": "credit_card",
            "card_last_four": "1234",
            "user_id": "user_123"
        }
        
        with patch.object(assessor, '_get_velocity_data', return_value={
            "count_last_hour": 15,
            "count_last_day": 100
        }):
            risk_score = assessor.assess(transaction)
            
            assert isinstance(risk_score, RiskScore)
            assert len(risk_score.factors) > 0
            assert risk_score.overall_score > 0.5  # Should be high risk
            assert risk_score.recommendation in ["REVIEW", "BLOCK"]


class TestUserRiskAssessor:
    """Test cases for UserRiskAssessor class."""
    
    def test_initialization(self):
        """Test user risk assessor initialization."""
        assessor = UserRiskAssessor()
        assert assessor.name == "UserRiskAssessor"
    
    def test_assess_account_age_risk(self):
        """Test account age risk assessment."""
        assessor = UserRiskAssessor()
        
        # New account
        new_user = {
            "user_id": "user_new",
            "account_created": datetime.now() - timedelta(days=1)
        }
        
        new_risk = assessor._assess_account_age_risk(new_user)
        assert new_risk.score > 0.5  # High risk for new accounts
        
        # Old account
        old_user = {
            "user_id": "user_old",
            "account_created": datetime.now() - timedelta(days=365)
        }
        
        old_risk = assessor._assess_account_age_risk(old_user)
        assert old_risk.score < new_risk.score
    
    def test_assess_user_behavior_risk(self):
        """Test user behavior risk assessment."""
        assessor = UserRiskAssessor()
        
        user = {
            "user_id": "user_123",
            "transaction_history": [
                {"amount": 100.0, "timestamp": datetime.now() - timedelta(days=1)},
                {"amount": 200.0, "timestamp": datetime.now() - timedelta(days=2)}
            ],
            "typical_amount_range": [50, 300],
            "preferred_locations": ["US"],
            "typical_devices": ["device_123"]
        }
        
        risk = assessor._assess_user_behavior_risk(user)
        assert isinstance(risk, RiskFactor)
        assert risk.factor_type == "user_behavior"
    
    def test_assess_user_history_risk(self):
        """Test user history risk assessment."""
        assessor = UserRiskAssessor()
        
        # User with fraud history
        risky_user = {
            "user_id": "user_risky",
            "previous_fraud_reports": 3,
            "account_suspensions": 2,
            "failed_verification_attempts": 5
        }
        
        high_risk = assessor._assess_user_history_risk(risky_user)
        assert high_risk.score > 0.7
        
        # Clean user
        clean_user = {
            "user_id": "user_clean",
            "previous_fraud_reports": 0,
            "account_suspensions": 0,
            "failed_verification_attempts": 0
        }
        
        low_risk = assessor._assess_user_history_risk(clean_user)
        assert low_risk.score < 0.3
    
    def test_assess_user_comprehensive(self):
        """Test comprehensive user risk assessment."""
        assessor = UserRiskAssessor()
        
        user = {
            "user_id": "user_123",
            "account_created": datetime.now() - timedelta(days=2),  # Very new
            "transaction_history": [
                {"amount": 5000.0, "timestamp": datetime.now() - timedelta(hours=1)}
            ],
            "previous_fraud_reports": 1,
            "preferred_locations": ["CN"],
            "typical_devices": []
        }
        
        risk_score = assessor.assess(user)
        
        assert isinstance(risk_score, RiskScore)
        assert len(risk_score.factors) > 0
        assert risk_score.overall_score > 0.6  # Should be high risk


class TestMerchantRiskAssessor:
    """Test cases for MerchantRiskAssessor class."""
    
    def test_initialization(self):
        """Test merchant risk assessor initialization."""
        assessor = MerchantRiskAssessor()
        assert assessor.name == "MerchantRiskAssessor"
    
    def test_assess_merchant_reputation_risk(self):
        """Test merchant reputation risk assessment."""
        assessor = MerchantRiskAssessor()
        
        # High-risk merchant
        risky_merchant = {
            "merchant_id": "merchant_123",
            "fraud_reports": 10,
            "chargeback_rate": 0.05,  # 5%
            "verification_status": "pending"
        }
        
        high_risk = assessor._assess_merchant_reputation_risk(risky_merchant)
        assert high_risk.score > 0.6
        
        # Low-risk merchant
        safe_merchant = {
            "merchant_id": "merchant_456",
            "fraud_reports": 0,
            "chargeback_rate": 0.001,  # 0.1%
            "verification_status": "verified"
        }
        
        low_risk = assessor._assess_merchant_reputation_risk(safe_merchant)
        assert low_risk.score < 0.3
    
    def test_assess_merchant_category_risk(self):
        """Test merchant category risk assessment."""
        assessor = MerchantRiskAssessor()
        
        # High-risk category
        risky_transaction = {
            "merchant_id": "merchant_123",
            "merchant_category": "adult_entertainment"
        }
        
        risk1 = assessor._assess_merchant_category_risk(risky_transaction)
        assert risk1.score > 0.5
        
        # Low-risk category
        safe_transaction = {
            "merchant_id": "merchant_456",
            "merchant_category": "grocery"
        }
        
        risk2 = assessor._assess_merchant_category_risk(safe_transaction)
        assert risk2.score < risk1.score
    
    def test_assess_merchant_comprehensive(self):
        """Test comprehensive merchant risk assessment."""
        assessor = MerchantRiskAssessor()
        
        merchant_transaction = {
            "merchant_id": "merchant_123",
            "merchant_category": "electronics",
            "amount": 2000.0,
            "fraud_reports": 5,
            "chargeback_rate": 0.03,
            "verification_status": "verified"
        }
        
        risk_score = assessor.assess(merchant_transaction)
        
        assert isinstance(risk_score, RiskScore)
        assert len(risk_score.factors) > 0


class TestDeviceRiskAssessor:
    """Test cases for DeviceRiskAssessor class."""
    
    def test_initialization(self):
        """Test device risk assessor initialization."""
        assessor = DeviceRiskAssessor()
        assert assessor.name == "DeviceRiskAssessor"
    
    def test_assess_device_fingerprint_risk(self):
        """Test device fingerprint risk assessment."""
        assessor = DeviceRiskAssessor()
        
        # Suspicious device
        suspicious_device = {
            "device_fingerprint": "device_xyz",
            "user_agent": "Mozilla/5.0 (Linux; Android 10)",
            "screen_resolution": "1920x1080",
            "timezone": "UTC",
            "language": "en-US",
            "plugins": ["plugin1", "plugin2"]
        }
        
        # Simulate new device
        with patch.object(assessor, '_get_device_history', return_value=None):
            risk = assessor._assess_device_fingerprint_risk(suspicious_device)
            assert risk.score > 0.5  # New device is higher risk
        
        # Known device
        known_device = {
            "device_fingerprint": "device_abc",
            "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "user_id": "user_123"
        }
        
        with patch.object(assessor, '_get_device_history', return_value={"last_seen": datetime.now() - timedelta(days=1)}):
            lower_risk = assessor._assess_device_fingerprint_risk(known_device)
            assert lower_risk.score < 0.5
    
    def test_assess_device_consistency_risk(self):
        """Test device consistency risk assessment."""
        assessor = DeviceRiskAssessor()
        
        transaction = {
            "device_fingerprint": "device_123",
            "ip_address": "192.168.1.100",
            "location": {"country": "US", "city": "New York"}
        }
        
        # Mock user's typical device patterns
        with patch.object(assessor, '_get_user_device_patterns', return_value={
            "typical_devices": ["device_456"],
            "typical_ips": ["10.0.0.1"],
            "typical_locations": ["US", "CA"]
        }):
            risk = assessor._assess_device_consistency_risk(transaction)
            assert isinstance(risk, RiskFactor)
            assert risk.factor_type == "device_consistency"
    
    def test_assess_device_comprehensive(self):
        """Test comprehensive device risk assessment."""
        assessor = DeviceRiskAssessor()
        
        device_transaction = {
            "device_fingerprint": "device_new",
            "ip_address": "203.0.113.1",  # Suspicious IP
            "user_agent": "Mozilla/5.0 (Linux; Android 10)",
            "location": {"country": "CN", "city": "Beijing"},
            "user_id": "user_123"
        }
        
        with patch.object(assessor, '_get_device_history', return_value=None), \
             patch.object(assessor, '_get_user_device_patterns', return_value={
                 "typical_devices": ["device_123"],
                 "typical_ips": ["192.168.1.1"],
                 "typical_locations": ["US"]
             }):
            risk_score = assessor.assess(device_transaction)
            
            assert isinstance(risk_score, RiskScore)
            assert len(risk_score.factors) > 0
            assert risk_score.overall_score > 0.6  # Should be high risk


class TestComprehensiveRiskEngine:
    """Test cases for ComprehensiveRiskEngine class."""
    
    def test_initialization(self):
        """Test comprehensive risk engine initialization."""
        engine = ComprehensiveRiskEngine()
        assert engine.transaction_assessor is not None
        assert engine.user_assessor is not None
        assert engine.merchant_assessor is not None
        assert engine.device_assessor is not None
        assert len(engine.assessors) == 4
    
    def test_assess_transaction_comprehensive(self):
        """Test comprehensive transaction risk assessment."""
        engine = ComprehensiveRiskEngine()
        
        transaction = {
            "transaction_id": "tx_123",
            "user_id": "user_123",
            "merchant_id": "merchant_456",
            "amount": 3000.0,
            "currency": "USD",
            "timestamp": datetime(2023, 10, 26, 2, 0, 0),  # Unusual time
            "location": {
                "country": "CN",  # International
                "city": "Beijing"
            },
            "payment_method": "credit_card",
            "card_last_four": "1234",
            "device_fingerprint": "device_xyz",
            "ip_address": "203.0.113.1"
        }
        
        with patch.object(engine, '_get_user_data', return_value={
            "account_created": datetime.now() - timedelta(days=5),
            "previous_fraud_reports": 0
        }), \
        patch.object(engine, '_get_merchant_data', return_value={
            "fraud_reports": 2,
            "chargeback_rate": 0.02,
            "verification_status": "verified"
        }), \
        patch.object(engine, '_get_device_history', return_value=None):
            risk_score = engine.assess_transaction(transaction)
            
            assert isinstance(risk_score, RiskScore)
            assert len(risk_score.factors) > 0
            assert risk_score.overall_score > 0.5  # Should be high risk
            assert risk_score.recommendation in ["REVIEW", "BLOCK"]
    
    def test_assess_batch_transactions(self):
        """Test batch transaction assessment."""
        engine = ComprehensiveRiskEngine()
        
        transactions = [
            {
                "transaction_id": "tx_1",
                "user_id": "user_1",
                "merchant_id": "merchant_1",
                "amount": 150.0,
                "timestamp": datetime.now()
            },
            {
                "transaction_id": "tx_2",
                "user_id": "user_2",
                "merchant_id": "merchant_2",
                "amount": 3000.0,
                "timestamp": datetime.now()
            }
        ]
        
        with patch.object(engine, '_get_user_data', return_value={}), \
             patch.object(engine, '_get_merchant_data', return_value={}), \
             patch.object(engine, '_get_device_history', return_value={}):
            results = engine.assess_batch_transactions(transactions)
            
            assert len(results) == 2
            assert all(isinstance(result, RiskScore) for result in results)
            # Second transaction should be higher risk
            assert results[1].overall_score > results[0].overall_score
    
    def test_dynamic_threshold_adjustment(self):
        """Test dynamic threshold adjustment based on risk patterns."""
        engine = ComprehensiveRiskEngine()
        
        # Test with different risk profiles
        normal_transaction = {
            "transaction_id": "tx_normal",
            "amount": 100.0,
            "timestamp": datetime.now(),
            "user_id": "user_trusted"
        }
        
        suspicious_transaction = {
            "transaction_id": "tx_suspicious",
            "amount": 5000.0,
            "timestamp": datetime.now() - timedelta(hours=2),
            "user_id": "user_new"
        }
        
        with patch.object(engine, '_get_user_data', return_value={}), \
             patch.object(engine, '_get_merchant_data', return_value={}), \
             patch.object(engine, '_get_device_history', return_value={}):
            normal_score = engine.assess_transaction(normal_transaction)
            suspicious_score = engine.assess_transaction(suspicious_transaction)
            
            assert suspicious_score.overall_score > normal_score.overall_score
            assert normal_score.recommendation in ["APPROVE", "REVIEW"]
            assert suspicious_score.recommendation in ["REVIEW", "BLOCK"]
    
    def test_risk_score_calculation_accuracy(self):
        """Test risk score calculation accuracy and consistency."""
        engine = ComprehensiveRiskEngine()
        
        transaction = {
            "transaction_id": "tx_test",
            "amount": 1000.0,
            "timestamp": datetime.now(),
            "user_id": "user_test",
            "merchant_id": "merchant_test"
        }
        
        with patch.object(engine, '_get_user_data', return_value={}), \
             patch.object(engine, '_get_merchant_data', return_value={}), \
             patch.object(engine, '_get_device_history', return_value={}):
            score1 = engine.assess_transaction(transaction)
            score2 = engine.assess_transaction(transaction)
            
            # Same transaction should give same result
            assert score1.overall_score == score2.overall_score
            assert score1.recommendation == score2.recommendation
            assert len(score1.factors) == len(score2.factors)
    
    def test_get_risk_insights(self):
        """Test risk insights generation."""
        engine = ComprehensiveRiskEngine()
        
        # Add some transactions to build insights
        with patch.object(engine, '_get_user_data', return_value={}), \
             patch.object(engine, '_get_merchant_data', return_value={}), \
             patch.object(engine, '_get_device_history', return_value={}):
            
            insights = engine.get_risk_insights()
            
            assert isinstance(insights, dict)
            assert "top_risk_factors" in insights
            assert "geographic_distribution" in insights
            assert "temporal_patterns" in insights
            assert "device_patterns" in insights
    
    def test_update_risk_model(self):
        """Test risk model updates with new data."""
        engine = ComprehensiveRiskEngine()
        
        # Simulate new risk data
        new_risk_data = {
            "patterns": [
                {"pattern_type": "high_velocity", "weight": 0.8},
                {"pattern_type": "round_amount", "weight": 0.6}
            ],
            "thresholds": {
                "high_risk": 0.7,
                "medium_risk": 0.4
            }
        }
        
        engine.update_risk_model(new_risk_data)
        
        # Verify updates
        assert engine.thresholds["high_risk"] == 0.7
        assert engine.thresholds["medium_risk"] == 0.4