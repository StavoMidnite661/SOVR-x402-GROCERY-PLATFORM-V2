"""
Unit tests for ML fraud detection models.
"""
import pytest
import numpy as np
import pandas as pd
from unittest.mock import Mock, patch, MagicMock
import joblib
import os

from ml_models.fraud_detectors import (
    IsolationForestDetector, 
    NeuralNetworkDetector, 
    MLFraudDetectionSystem,
    FeatureEngine
)


class TestIsolationForestDetector:
    """Test cases for Isolation Forest detector."""
    
    @pytest.mark.ml
    def test_initialization(self):
        """Test detector initialization."""
        detector = IsolationForestDetector()
        assert detector.contamination == 0.1
        assert detector.random_state == 42
        assert detector.model is None
        assert detector.is_trained is False
    
    @pytest.mark.ml
    def test_initialization_with_params(self):
        """Test detector initialization with custom parameters."""
        detector = IsolationForestDetector(
            contamination=0.05,
            random_state=123
        )
        assert detector.contamination == 0.05
        assert detector.random_state == 123
    
    @pytest.mark.ml
    def test_train(self, isolation_forest_detector):
        """Test model training."""
        detector = isolation_forest_detector
        assert detector.is_trained is True
        assert detector.model is not None
    
    @pytest.mark.ml
    def test_train_invalid_data(self):
        """Test training with invalid data."""
        detector = IsolationForestDetector()
        
        # Empty data
        with pytest.raises(ValueError):
            detector.train([])
        
        # Wrong dimensions
        with pytest.raises(ValueError):
            detector.train([[1, 2]])  # Only 2 features, expecting 5
    
    @pytest.mark.ml
    def test_predict_single_transaction(self, isolation_forest_detector):
        """Test single transaction prediction."""
        detector = isolation_forest_detector
        
        # Normal transaction
        normal_features = [100.0, 14, 3, 0.1, 0.2]
        is_fraud, confidence = detector.predict([normal_features])
        assert isinstance(is_fraud, bool)
        assert isinstance(confidence, float)
        assert 0 <= confidence <= 1
    
    @pytest.mark.ml
    def test_predict_batch(self, isolation_forest_detector):
        """Test batch prediction."""
        detector = isolation_forest_detector
        
        # Normal transactions
        normal_features = [[100.0, 14, 3, 0.1, 0.2],
                          [200.0, 15, 4, 0.2, 0.3],
                          [50.0, 16, 5, 0.1, 0.1]]
        
        predictions = detector.predict(normal_features)
        assert len(predictions) == 3
        for pred in predictions:
            assert isinstance(pred[0], bool)
            assert isinstance(pred[1], float)
            assert 0 <= pred[1] <= 1
    
    @pytest.mark.ml
    def test_predict_untrained_model(self):
        """Test prediction with untrained model."""
        detector = IsolationForestDetector()
        
        with pytest.raises(ValueError):
            detector.predict([[100.0, 14, 3, 0.1, 0.2]])
    
    @pytest.mark.ml
    def test_save_and_load_model(self, isolation_forest_detector):
        """Test model persistence."""
        detector = isolation_forest_detector
        model_path = "/tmp/test_isolation_forest.pkl"
        
        try:
            # Save model
            detector.save_model(model_path)
            assert os.path.exists(model_path)
            
            # Load model
            new_detector = IsolationForestDetector()
            new_detector.load_model(model_path)
            assert new_detector.is_trained is True
            
            # Test predictions
            normal_features = [100.0, 14, 3, 0.1, 0.2]
            result1 = detector.predict([normal_features])
            result2 = new_detector.predict([normal_features])
            assert result1 == result2
            
        finally:
            if os.path.exists(model_path):
                os.remove(model_path)


class TestNeuralNetworkDetector:
    """Test cases for Neural Network detector."""
    
    @pytest.mark.ml
    def test_initialization(self):
        """Test detector initialization."""
        detector = NeuralNetworkDetector(input_dim=10)
        assert detector.input_dim == 10
        assert detector.hidden_dims == [64, 32]
        assert detector.learning_rate == 0.001
        assert detector.epochs == 100
        assert detector.model is None
        assert detector.is_trained is False
    
    @pytest.mark.ml
    def test_initialization_with_params(self):
        """Test detector initialization with custom parameters."""
        detector = NeuralNetworkDetector(
            input_dim=15,
            hidden_dims=[128, 64, 32],
            learning_rate=0.01,
            epochs=50
        )
        assert detector.input_dim == 15
        assert detector.hidden_dims == [128, 64, 32]
        assert detector.learning_rate == 0.01
        assert detector.epochs == 50
    
    @pytest.mark.ml
    @pytest.mark.slow
    def test_train(self, neural_network_detector):
        """Test model training."""
        detector = neural_network_detector
        assert detector.is_trained is True
        assert detector.model is not None
    
    @pytest.mark.ml
    def test_train_invalid_data(self):
        """Test training with invalid data."""
        detector = NeuralNetworkDetector(input_dim=10)
        
        # Empty data
        with pytest.raises(ValueError):
            detector.train([], [])
        
        # Mismatched dimensions
        with pytest.raises(ValueError):
            detector.train([[1, 2, 3]], [0, 1])  # 1 sample vs 2 labels
    
    @pytest.mark.ml
    def test_train_very_small_dataset(self):
        """Test training with minimal dataset."""
        detector = NeuralNetworkDetector(input_dim=10, epochs=5)
        
        # Very small dataset
        X_train = [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]] * 10
        y_train = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1]
        
        detector.train(X_train, y_train)
        assert detector.is_trained is True
    
    @pytest.mark.ml
    def test_predict_single_transaction(self, neural_network_detector):
        """Test single transaction prediction."""
        detector = neural_network_detector
        
        # Normal transaction
        normal_features = [100.0, 14, 3, 0.1, 0.2, 0.1, 0.1, 0.1, 0.1, 0.1]
        is_fraud, confidence = detector.predict([normal_features])
        assert isinstance(is_fraud, bool)
        assert isinstance(confidence, float)
        assert 0 <= confidence <= 1
    
    @pytest.mark.ml
    def test_predict_batch(self, neural_network_detector):
        """Test batch prediction."""
        detector = neural_network_detector
        
        normal_features = [
            [100.0, 14, 3, 0.1, 0.2, 0.1, 0.1, 0.1, 0.1, 0.1],
            [200.0, 15, 4, 0.2, 0.3, 0.1, 0.1, 0.1, 0.1, 0.1],
            [50.0, 16, 5, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1]
        ]
        
        predictions = detector.predict(normal_features)
        assert len(predictions) == 3
        for pred in predictions:
            assert isinstance(pred[0], bool)
            assert isinstance(pred[1], float)
            assert 0 <= pred[1] <= 1
    
    @pytest.mark.ml
    def test_predict_untrained_model(self):
        """Test prediction with untrained model."""
        detector = NeuralNetworkDetector(input_dim=10)
        
        with pytest.raises(ValueError):
            detector.predict([[100.0, 14, 3, 0.1, 0.2, 0.1, 0.1, 0.1, 0.1, 0.1]])
    
    @pytest.mark.ml
    def test_get_model_info(self, neural_network_detector):
        """Test model information retrieval."""
        detector = neural_network_detector
        info = detector.get_model_info()
        
        assert "model_type" in info
        assert "is_trained" in info
        assert "input_dim" in info
        assert "hidden_dims" in info
        assert info["model_type"] == "neural_network"
        assert info["is_trained"] is True


class TestFeatureEngine:
    """Test cases for feature engineering."""
    
    def test_extract_transaction_features(self):
        """Test transaction feature extraction."""
        engine = FeatureEngine()
        
        transaction = {
            "amount": 100.50,
            "timestamp": "2023-10-26T14:30:00Z",
            "user_id": "user_123",
            "merchant_id": "merchant_456",
            "payment_method": "credit_card",
            "location": {
                "country": "US",
                "city": "New York"
            },
            "device_fingerprint": "device_abc"
        }
        
        features = engine.extract_transaction_features(transaction)
        
        assert len(features) == 10
        assert isinstance(features[0], float)  # amount
        assert isinstance(features[1], int)    # hour
        assert isinstance(features[2], int)    # day_of_week
        assert isinstance(features[3], float)  # amount_normalized
        assert features[1] == 14  # 2:30 PM
        assert features[2] == 3   # Thursday
    
    def test_extract_behavioral_features(self):
        """Test behavioral feature extraction."""
        engine = FeatureEngine()
        
        user_profile = {
            "user_id": "user_123",
            "average_transaction_amount": 150.0,
            "transaction_frequency_per_day": 3,
            "account_age_days": 365,
            "typical_locations": ["US", "CA"],
            "typical_devices": ["device_abc"],
            "typical_payment_methods": ["credit_card"]
        }
        
        features = engine.extract_behavioral_features(user_profile)
        
        assert len(features) == 6
        assert all(isinstance(f, float) for f in features)
        assert features[0] == user_profile["average_transaction_amount"]
    
    def test_normalize_features(self):
        """Test feature normalization."""
        engine = FeatureEngine()
        
        features = [100.0, 14, 3, 0.5]
        normalized = engine.normalize_features(features)
        
        assert len(normalized) == len(features)
        assert all(0 <= f <= 1 for f in normalized)


class TestMLFraudDetectionSystem:
    """Test cases for the ML fraud detection system."""
    
    @pytest.mark.ml
    def test_initialization(self):
        """Test system initialization."""
        system = MLFraudDetectionSystem()
        assert system.isolation_detector is not None
        assert system.neural_detector is not None
        assert system.feature_engine is not None
        assert system.ensemble_weights == {"isolation": 0.4, "neural": 0.6}
    
    def test_initialization_with_params(self):
        """Test system initialization with custom parameters."""
        system = MLFraudDetectionSystem(
            ensemble_weights={"isolation": 0.7, "neural": 0.3},
            use_ensemble=True
        )
        assert system.ensemble_weights == {"isolation": 0.7, "neural": 0.3}
        assert system.use_ensemble is True
    
    @pytest.mark.ml
    @pytest.mark.slow
    def test_train_models(self, realistic_transaction_data):
        """Test model training with realistic data."""
        system = MLFraudDetectionSystem()
        
        # Prepare training data
        training_data = []
        labels = []
        for transaction in realistic_transaction_data[:80]:  # Use 80% for training
            features = system.feature_engine.extract_transaction_features(transaction)
            training_data.append(features)
            # Create labels based on amount (simplified)
            labels.append(1 if transaction["amount"] > 2000 else 0)
        
        system.train_models(training_data, labels)
        
        assert system.isolation_detector.is_trained is True
        assert system.neural_detector.is_trained is True
    
    def test_detect_fraud_single_transaction(self, realistic_transaction_data):
        """Test single transaction fraud detection."""
        system = MLFraudDetectionSystem()
        
        # Train with minimal data
        training_data = [[100.0, 14, 3, 0.1, 0.2, 0.1, 0.1, 0.1, 0.1, 0.1]] * 20
        labels = [0] * 10 + [1] * 10
        system.train_models(training_data, labels)
        
        transaction = realistic_transaction_data[0]
        result = system.detect_fraud_single_transaction(transaction)
        
        assert "is_fraud" in result
        assert "confidence" in result
        assert "isolation_score" in result
        assert "neural_score" in result
        assert "ensemble_score" in result
        assert "features" in result
        assert isinstance(result["is_fraud"], bool)
        assert isinstance(result["confidence"], float)
    
    def test_detect_fraud_batch(self, realistic_transaction_data):
        """Test batch fraud detection."""
        system = MLFraudDetectionSystem()
        
        # Train with minimal data
        training_data = [[100.0, 14, 3, 0.1, 0.2, 0.1, 0.1, 0.1, 0.1, 0.1]] * 20
        labels = [0] * 10 + [1] * 10
        system.train_models(training_data, labels)
        
        transactions = realistic_transaction_data[:10]
        results = system.detect_fraud_batch(transactions)
        
        assert len(results) == 10
        for result in results:
            assert "is_fraud" in result
            assert "confidence" in result
            assert isinstance(result["is_fraud"], bool)
    
    def test_get_model_metrics(self):
        """Test model metrics retrieval."""
        system = MLFraudDetectionSystem()
        
        metrics = system.get_model_metrics()
        
        assert "isolation_forest" in metrics
        assert "neural_network" in metrics
        assert "ensemble" in metrics
        
        for model_name, model_metrics in metrics.items():
            assert "is_trained" in model_metrics
            assert "model_info" in model_metrics
            if model_name == "ensemble":
                assert "weights" in model_metrics
    
    def test_update_ensemble_weights(self):
        """Test ensemble weight updates."""
        system = MLFraudDetectionSystem()
        
        new_weights = {"isolation": 0.3, "neural": 0.7}
        system.update_ensemble_weights(new_weights)
        
        assert system.ensemble_weights == new_weights
    
    def test_get_feature_importance(self):
        """Test feature importance calculation."""
        system = MLFraudDetectionSystem()
        
        # This is a simplified test since neural network feature importance
        # requires specific Keras functionality
        importance = system.get_feature_importance()
        
        assert len(importance) == 10  # Based on feature_engine features
        assert all(isinstance(score, float) for score in importance.values())
        assert all(0 <= score <= 1 for score in importance.values())
    
    def test_retrain_on_new_data(self, realistic_transaction_data):
        """Test model retraining on new data."""
        system = MLFraudDetectionSystem()
        
        # Initial training
        training_data = [[100.0, 14, 3, 0.1, 0.2, 0.1, 0.1, 0.1, 0.1, 0.1]] * 20
        labels = [0] * 10 + [1] * 10
        system.train_models(training_data, labels)
        
        # Retrain with different data
        new_training_data = [[200.0, 10, 1, 0.5, 0.6, 0.3, 0.4, 0.2, 0.3, 0.1]] * 20
        new_labels = [1] * 10 + [0] * 10
        
        system.retrain_on_new_data(new_training_data, new_labels)
        
        assert system.isolation_detector.is_trained is True
        assert system.neural_detector.is_trained is True