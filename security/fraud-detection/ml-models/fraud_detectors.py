"""
ML-Powered Fraud Detection Models
Implements Isolation Forest, Neural Networks, and other ML algorithms
"""
import numpy as np
import pandas as pd
import pickle
import joblib
from sklearn.ensemble import IsolationForest
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, confusion_matrix, roc_auc_score
import tensorflow as tf
from tensorflow import keras
from tensorflow.keras import layers
import xgboost as xgb
import lightgbm as lgb
from typing import Dict, List, Tuple, Optional, Any
import logging
from datetime import datetime
import os

from config.config import get_ml_model_config

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class IsolationForestModel:
    """Isolation Forest for anomaly detection"""
    
    def __init__(self, contamination: float = 0.1):
        self.contamination = contamination
        self.model = IsolationForest(
            contamination=contamination,
            random_state=42,
            n_estimators=100,
            max_samples='auto'
        )
        self.scaler = StandardScaler()
        self.is_fitted = False
        
    def fit(self, X: np.ndarray) -> None:
        """Fit the isolation forest model"""
        logger.info("Fitting Isolation Forest model...")
        
        # Scale features
        X_scaled = self.scaler.fit_transform(X)
        
        # Fit model
        self.model.fit(X_scaled)
        self.is_fitted = True
        
        logger.info("Isolation Forest model fitted successfully")
    
    def predict(self, X: np.ndarray) -> np.ndarray:
        """Predict anomalies"""
        if not self.is_fitted:
            raise ValueError("Model must be fitted before prediction")
        
        X_scaled = self.scaler.transform(X)
        predictions = self.model.predict(X_scaled)
        
        # Convert to 0/1 (0=normal, 1=anomaly)
        return np.where(predictions == -1, 1, 0)
    
    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        """Predict anomaly probabilities"""
        if not self.is_fitted:
            raise ValueError("Model must be fitted before prediction")
        
        X_scaled = self.scaler.transform(X)
        scores = self.model.decision_function(X_scaled)
        
        # Convert scores to probabilities
        # Higher scores = more normal, lower scores = more anomalous
        probabilities = 1 / (1 + np.exp(scores))
        
        return np.column_stack([1 - probabilities, probabilities])
    
    def save_model(self, filepath: str) -> None:
        """Save model to file"""
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        
        model_data = {
            'model': self.model,
            'scaler': self.scaler,
            'is_fitted': self.is_fitted,
            'contamination': self.contamination
        }
        
        with open(filepath, 'wb') as f:
            pickle.dump(model_data, f)
        
        logger.info(f"Isolation Forest model saved to {filepath}")
    
    def load_model(self, filepath: str) -> None:
        """Load model from file"""
        with open(filepath, 'rb') as f:
            model_data = pickle.load(f)
        
        self.model = model_data['model']
        self.scaler = model_data['scaler']
        self.is_fitted = model_data['is_fitted']
        self.contamination = model_data['contamination']
        
        logger.info(f"Isolation Forest model loaded from {filepath}")


class NeuralNetworkFraudDetector:
    """Neural Network for fraud detection"""
    
    def __init__(self, input_dim: int, hidden_layers: List[int] = [128, 64, 32]):
        self.input_dim = input_dim
        self.hidden_layers = hidden_layers
        self.model = None
        self.scaler = StandardScaler()
        self.label_encoder = LabelEncoder()
        self.is_fitted = False
        
    def _build_model(self) -> keras.Model:
        """Build the neural network model"""
        model = keras.Sequential()
        
        # Input layer
        model.add(layers.Dense(
            self.hidden_layers[0],
            activation='relu',
            input_shape=(self.input_dim,)
        ))
        model.add(layers.Dropout(0.3))
        
        # Hidden layers
        for units in self.hidden_layers[1:]:
            model.add(layers.Dense(units, activation='relu'))
            model.add(layers.Dropout(0.3))
        
        # Output layer
        model.add(layers.Dense(1, activation='sigmoid'))
        
        # Compile model
        model.compile(
            optimizer='adam',
            loss='binary_crossentropy',
            metrics=['accuracy', 'precision', 'recall']
        )
        
        return model
    
    def fit(self, X: np.ndarray, y: np.ndarray, 
            validation_split: float = 0.2, epochs: int = 100) -> None:
        """Fit the neural network model"""
        logger.info("Fitting Neural Network model...")
        
        # Scale features
        X_scaled = self.scaler.fit_transform(X)
        
        # Encode labels if string
        if y.dtype == 'object':
            y = self.label_encoder.fit_transform(y)
        
        # Build model
        self.model = self._build_model()
        
        # Callbacks
        early_stopping = keras.callbacks.EarlyStopping(
            monitor='val_loss',
            patience=10,
            restore_best_weights=True
        )
        
        reduce_lr = keras.callbacks.ReduceLROnPlateau(
            monitor='val_loss',
            factor=0.2,
            patience=5,
            min_lr=0.001
        )
        
        # Train model
        history = self.model.fit(
            X_scaled, y,
            validation_split=validation_split,
            epochs=epochs,
            batch_size=32,
            callbacks=[early_stopping, reduce_lr],
            verbose=1
        )
        
        self.is_fitted = True
        
        # Log training metrics
        final_loss = history.history['loss'][-1]
        final_val_loss = history.history['val_loss'][-1]
        
        logger.info(f"Training completed. Final loss: {final_loss:.4f}, "
                   f"Validation loss: {final_val_loss:.4f}")
    
    def predict(self, X: np.ndarray) -> np.ndarray:
        """Make predictions"""
        if not self.is_fitted:
            raise ValueError("Model must be fitted before prediction")
        
        X_scaled = self.scaler.transform(X)
        predictions = self.model.predict(X_scaled)
        
        # Convert probabilities to binary predictions
        return (predictions > 0.5).astype(int).flatten()
    
    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        """Predict probabilities"""
        if not self.is_fitted:
            raise ValueError("Model must be fitted before prediction")
        
        X_scaled = self.scaler.transform(X)
        probabilities = self.model.predict(X_scaled)
        
        return np.column_stack([1 - probabilities.flatten(), probabilities.flatten()])
    
    def save_model(self, filepath: str) -> None:
        """Save model to file"""
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        
        # Save neural network
        self.model.save(f"{filepath}.h5")
        
        # Save preprocessing objects
        preprocessors = {
            'scaler': self.scaler,
            'label_encoder': self.label_encoder,
            'input_dim': self.input_dim,
            'hidden_layers': self.hidden_layers,
            'is_fitted': self.is_fitted
        }
        
        with open(f"{filepath}_preprocessors.pkl", 'wb') as f:
            pickle.dump(preprocessors, f)
        
        logger.info(f"Neural Network model saved to {filepath}")
    
    def load_model(self, filepath: str) -> None:
        """Load model from file"""
        # Load neural network
        self.model = keras.models.load_model(f"{filepath}.h5")
        
        # Load preprocessing objects
        with open(f"{filepath}_preprocessors.pkl", 'rb') as f:
            preprocessors = pickle.load(f)
        
        self.scaler = preprocessors['scaler']
        self.label_encoder = preprocessors['label_encoder']
        self.input_dim = preprocessors['input_dim']
        self.hidden_layers = preprocessors['hidden_layers']
        self.is_fitted = preprocessors['is_fitted']
        
        logger.info(f"Neural Network model loaded from {filepath}")


class XGBoostFraudDetector:
    """XGBoost for fraud detection"""
    
    def __init__(self):
        self.model = xgb.XGBClassifier(
            objective='binary:logistic',
            eval_metric='auc',
            n_estimators=100,
            max_depth=6,
            learning_rate=0.1,
            subsample=0.8,
            colsample_bytree=0.8,
            random_state=42
        )
        self.is_fitted = False
        
    def fit(self, X: np.ndarray, y: np.ndarray) -> None:
        """Fit XGBoost model"""
        logger.info("Fitting XGBoost model...")
        
        self.model.fit(X, y)
        self.is_fitted = True
        
        logger.info("XGBoost model fitted successfully")
    
    def predict(self, X: np.ndarray) -> np.ndarray:
        """Make predictions"""
        if not self.is_fitted:
            raise ValueError("Model must be fitted before prediction")
        
        return self.model.predict(X)
    
    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        """Predict probabilities"""
        if not self.is_fitted:
            raise ValueError("Model must be fitted before prediction")
        
        return self.model.predict_proba(X)
    
    def get_feature_importance(self) -> pd.DataFrame:
        """Get feature importance"""
        if not self.is_fitted:
            raise ValueError("Model must be fitted first")
        
        importance = self.model.feature_importances_
        feature_names = [f"feature_{i}" for i in range(len(importance))]
        
        return pd.DataFrame({
            'feature': feature_names,
            'importance': importance
        }).sort_values('importance', ascending=False)
    
    def save_model(self, filepath: str) -> None:
        """Save model to file"""
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        joblib.dump(self.model, f"{filepath}.joblib")
        logger.info(f"XGBoost model saved to {filepath}")
    
    def load_model(self, filepath: str) -> None:
        """Load model from file"""
        self.model = joblib.load(f"{filepath}.joblib")
        self.is_fitted = True
        logger.info(f"XGBoost model loaded from {filepath}")


class LightGBMFraudDetector:
    """LightGBM for fraud detection"""
    
    def __init__(self):
        self.model = lgb.LGBMClassifier(
            objective='binary',
            metric='auc',
            n_estimators=100,
            max_depth=6,
            learning_rate=0.1,
            feature_fraction=0.8,
            bagging_fraction=0.8,
            bagging_freq=5,
            random_state=42
        )
        self.is_fitted = False
        
    def fit(self, X: np.ndarray, y: np.ndarray) -> None:
        """Fit LightGBM model"""
        logger.info("Fitting LightGBM model...")
        
        self.model.fit(X, y)
        self.is_fitted = True
        
        logger.info("LightGBM model fitted successfully")
    
    def predict(self, X: np.ndarray) -> np.ndarray:
        """Make predictions"""
        if not self.is_fitted:
            raise ValueError("Model must be fitted before prediction")
        
        return self.model.predict(X)
    
    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        """Predict probabilities"""
        if not self.is_fitted:
            raise ValueError("Model must be fitted before prediction")
        
        return self.model.predict_proba(X)
    
    def get_feature_importance(self) -> pd.DataFrame:
        """Get feature importance"""
        if not self.is_fitted:
            raise ValueError("Model must be fitted first")
        
        importance = self.model.feature_importances_
        feature_names = [f"feature_{i}" for i in range(len(importance))]
        
        return pd.DataFrame({
            'feature': feature_names,
            'importance': importance
        }).sort_values('importance', ascending=False)
    
    def save_model(self, filepath: str) -> None:
        """Save model to file"""
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        self.model.booster_.save_model(f"{filepath}.txt")
        
        # Save sklearn wrapper data
        model_data = {
            'is_fitted': self.is_fitted,
            'model_params': self.model.get_params()
        }
        
        with open(f"{filepath}_metadata.pkl", 'wb') as f:
            pickle.dump(model_data, f)
        
        logger.info(f"LightGBM model saved to {filepath}")
    
    def load_model(self, filepath: str) -> None:
        """Load model from file"""
        # Load metadata
        with open(f"{filepath}_metadata.pkl", 'rb') as f:
            model_data = pickle.load(f)
        
        # Create new model with saved parameters
        self.model = lgb.LGBMClassifier(**model_data['model_params'])
        
        # Load booster
        self.model.booster_ = lgb.Booster(model_file=f"{filepath}.txt")
        
        self.is_fitted = model_data['is_fitted']
        logger.info(f"LightGBM model loaded from {filepath}")


class EnsembleFraudDetector:
    """Ensemble of multiple models for improved fraud detection"""
    
    def __init__(self):
        self.models = {}
        self.model_weights = {}
        self.is_fitted = False
        
    def add_model(self, name: str, model: Any, weight: float = 1.0) -> None:
        """Add a model to the ensemble"""
        self.models[name] = model
        self.model_weights[name] = weight
        
        # Normalize weights
        total_weight = sum(self.model_weights.values())
        self.model_weights = {
            name: weight / total_weight 
            for name, weight in self.model_weights.items()
        }
        
        logger.info(f"Added {name} model with weight {weight:.2f}")
    
    def fit(self, X: np.ndarray, y: np.ndarray) -> None:
        """Fit all models in the ensemble"""
        logger.info("Fitting ensemble models...")
        
        for name, model in self.models.items():
            logger.info(f"Fitting {name} model...")
            model.fit(X, y)
        
        self.is_fitted = True
        logger.info("All ensemble models fitted successfully")
    
    def predict(self, X: np.ndarray) -> np.ndarray:
        """Make ensemble predictions using weighted voting"""
        if not self.is_fitted:
            raise ValueError("Models must be fitted before prediction")
        
        predictions = []
        probabilities = []
        
        for name, model in self.models.items():
            weight = self.model_weights[name]
            
            try:
                if hasattr(model, 'predict_proba'):
                    proba = model.predict_proba(X)
                    predictions.append(proba[:, 1] * weight)  # Positive class probabilities
                    probabilities.append(proba)
                else:
                    pred = model.predict(X)
                    predictions.append(pred * weight)
            except Exception as e:
                logger.warning(f"Error getting predictions from {name}: {e}")
        
        # Average predictions
        if predictions:
            ensemble_predictions = np.sum(predictions, axis=0)
            return (ensemble_predictions > 0.5).astype(int)
        
        return np.zeros(X.shape[0])
    
    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        """Predict ensemble probabilities"""
        if not self.is_fitted:
            raise ValueError("Models must be fitted before prediction")
        
        predictions = []
        
        for name, model in self.models.items():
            weight = self.model_weights[name]
            
            try:
                if hasattr(model, 'predict_proba'):
                    proba = model.predict_proba(X)
                    predictions.append(proba * weight)
            except Exception as e:
                logger.warning(f"Error getting probabilities from {name}: {e}")
        
        # Average probabilities
        if predictions:
            ensemble_proba = np.sum(predictions, axis=0)
            # Normalize probabilities
            ensemble_proba = ensemble_proba / np.sum(ensemble_proba, axis=1, keepdims=True)
            return ensemble_proba
        
        return np.zeros((X.shape[0], 2))
    
    def get_model_performance(self, X: np.ndarray, y: np.ndarray) -> Dict[str, Any]:
        """Get performance metrics for each model"""
        if not self.is_fitted:
            raise ValueError("Models must be fitted first")
        
        performance = {}
        
        for name, model in self.models.items():
            try:
                predictions = model.predict(X)
                
                if hasattr(model, 'predict_proba'):
                    probabilities = model.predict_proba(X)
                    auc_score = roc_auc_score(y, probabilities[:, 1])
                else:
                    auc_score = None
                
                report = classification_report(y, predictions, output_dict=True)
                
                performance[name] = {
                    'accuracy': report['accuracy'],
                    'precision': report['1']['precision'],
                    'recall': report['1']['recall'],
                    'f1_score': report['1']['f1-score'],
                    'auc': auc_score,
                    'confusion_matrix': confusion_matrix(y, predictions).tolist()
                }
            except Exception as e:
                logger.warning(f"Error evaluating {name}: {e}")
                performance[name] = {'error': str(e)}
        
        return performance


class FraudDetectionModelManager:
    """Manager for fraud detection models"""
    
    def __init__(self):
        self.config = get_ml_model_config()
        self.models = {}
        self.model_update_time = None
        
    def initialize_models(self) -> None:
        """Initialize all fraud detection models"""
        logger.info("Initializing fraud detection models...")
        
        # Initialize Isolation Forest
        self.models['isolation_forest'] = IsolationForestModel(
            contamination=self.config.ISOLATION_FOREST_CONTAMINATION
        )
        
        # Initialize Neural Network (input_dim will be set during training)
        self.models['neural_network'] = NeuralNetworkFraudDetector(input_dim=10)
        
        # Initialize XGBoost
        self.models['xgboost'] = XGBoostFraudDetector()
        
        # Initialize LightGBM
        self.models['lightgbm'] = LightGBMFraudDetector()
        
        # Initialize Ensemble
        self.models['ensemble'] = EnsembleFraudDetector()
        self.models['ensemble'].add_model('isolation_forest', self.models['isolation_forest'], weight=0.2)
        self.models['ensemble'].add_model('xgboost', self.models['xgboost'], weight=0.3)
        self.models['ensemble'].add_model('lightgbm', self.models['lightgbm'], weight=0.3)
        self.models['ensemble'].add_model('neural_network', self.models['neural_network'], weight=0.2)
        
        logger.info("All models initialized successfully")
    
    def train_models(self, X: np.ndarray, y: np.ndarray) -> Dict[str, Any]:
        """Train all models"""
        logger.info("Training all fraud detection models...")
        
        training_results = {}
        
        for name, model in self.models.items():
            try:
                logger.info(f"Training {name} model...")
                
                if name == 'ensemble':
                    # Ensemble model has its own fitting logic
                    model.fit(X, y)
                elif name == 'neural_network':
                    # Neural network needs input_dim
                    model.input_dim = X.shape[1]
                    model.fit(X, y, epochs=50)
                else:
                    model.fit(X, y)
                
                # Get model performance
                if hasattr(model, 'get_model_performance'):
                    training_results[name] = model.get_model_performance(X, y)
                else:
                    predictions = model.predict(X)
                    training_results[name] = {
                        'accuracy': np.mean(predictions == y),
                        'predictions_sample': predictions[:10].tolist()
                    }
                
                logger.info(f"{name} model trained successfully")
                
            except Exception as e:
                logger.error(f"Error training {name} model: {e}")
                training_results[name] = {'error': str(e)}
        
        self.model_update_time = datetime.now()
        return training_results
    
    def predict_fraud(self, X: np.ndarray, model_name: str = 'ensemble') -> Dict[str, Any]:
        """Predict fraud using specified model"""
        if model_name not in self.models:
            raise ValueError(f"Model {model_name} not found")
        
        model = self.models[model_name]
        
        try:
            predictions = model.predict(X)
            
            if hasattr(model, 'predict_proba'):
                probabilities = model.predict_proba(X)
                return {
                    'predictions': predictions.tolist(),
                    'probabilities': probabilities.tolist(),
                    'fraud_probability': probabilities[:, 1].tolist()
                }
            else:
                return {
                    'predictions': predictions.tolist(),
                    'fraud_prediction': predictions.tolist()
                }
        
        except Exception as e:
            logger.error(f"Error making predictions with {model_name}: {e}")
            return {'error': str(e)}
    
    def save_models(self, base_path: str = './models') -> None:
        """Save all trained models"""
        logger.info("Saving fraud detection models...")
        
        os.makedirs(base_path, exist_ok=True)
        
        for name, model in self.models.items():
            try:
                model.save_model(f"{base_path}/{name}")
                logger.info(f"{name} model saved successfully")
            except Exception as e:
                logger.error(f"Error saving {name} model: {e}")
    
    def load_models(self, base_path: str = './models') -> None:
        """Load all trained models"""
        logger.info("Loading fraud detection models...")
        
        for name in ['isolation_forest', 'neural_network', 'xgboost', 'lightgbm', 'ensemble']:
            model_path = f"{base_path}/{name}"
            
            try:
                if name in self.models:
                    self.models[name].load_model(model_path)
                    logger.info(f"{name} model loaded successfully")
            except Exception as e:
                logger.error(f"Error loading {name} model: {e}")
    
    def update_models(self, new_data: pd.DataFrame, labels: pd.Series) -> Dict[str, Any]:
        """Update models with new data"""
        logger.info("Updating fraud detection models with new data...")
        
        # Prepare features
        X = new_data.values
        y = labels.values
        
        # Retrain models
        training_results = self.train_models(X, y)
        
        # Save updated models
        self.save_models()
        
        logger.info("Model update completed")
        return training_results
    
    def get_model_status(self) -> Dict[str, Any]:
        """Get status of all models"""
        status = {}
        
        for name, model in self.models.items():
            status[name] = {
                'is_fitted': getattr(model, 'is_fitted', False),
                'type': type(model).__name__,
                'weights': getattr(model, 'model_weights', {})
            }
        
        status['last_update'] = self.model_update_time.isoformat() if self.model_update_time else None
        
        return status