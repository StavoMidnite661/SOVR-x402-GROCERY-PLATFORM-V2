"""
Risk Scoring and Assessment Engine
Combines multiple risk factors to generate comprehensive risk scores
"""
import numpy as np
import pandas as pd
from typing import Dict, List, Tuple, Optional, Any, Set
from datetime import datetime, timedelta
from dataclasses import dataclass, asdict
from enum import Enum
import json
import logging
from collections import defaultdict, deque

from config.config import get_risk_scoring_config, get_monitoring_config

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class RiskCategory(Enum):
    """Risk categories"""
    TRANSACTION_AMOUNT = "transaction_amount"
    VELOCITY = "velocity"
    GEOLOCATION = "geolocation"
    DEVICE = "device"
    BEHAVIOR = "behavior"
    BLACKLIST = "blacklist"
    WHITELIST = "whitelist"
    PATTERN = "pattern"
    ML_MODEL = "ml_model"
    TEMPORAL = "temporal"
    VELOCITY_CHECK = "velocity_check"


class RiskLevel(Enum):
    """Risk levels"""
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"
    BLOCKED = "blocked"


@dataclass
class RiskFactor:
    """Individual risk factor"""
    category: RiskCategory
    score: float  # 0-100
    weight: float
    description: str
    confidence: float
    metadata: Dict[str, Any]
    timestamp: datetime


@dataclass
class RiskAssessment:
    """Complete risk assessment result"""
    transaction_id: str
    user_id: str
    overall_score: float
    risk_level: RiskLevel
    confidence: float
    risk_factors: List[RiskFactor]
    recommendations: List[str]
    actions: List[str]
    timestamp: datetime
    model_predictions: Dict[str, Any]
    anomaly_detections: List[Dict[str, Any]]
    decision: str  # "approve", "decline", "review", "block"


class RiskScoringEngine:
    """Core risk scoring engine"""
    
    def __init__(self):
        self.config = get_risk_scoring_config()
        self.monitoring_config = get_monitoring_config()
        self.risk_histories = defaultdict(deque)  # User risk history
        self.velocity_data = defaultdict(lambda: defaultdict(deque))  # User velocity tracking
        self.risk_weights = self.config.RISK_FACTOR_WEIGHTS.copy()
        
        # Initialize risk thresholds
        self.risk_thresholds = {
            RiskLevel.LOW: (0, 30),
            RiskLevel.MEDIUM: (31, 60),
            RiskLevel.HIGH: (61, 80),
            RiskLevel.CRITICAL: (81, 95),
            RiskLevel.BLOCKED: (96, 100)
        }
    
    def calculate_transaction_amount_risk(self, amount: float, 
                                        user_id: str) -> RiskFactor:
        """Calculate risk based on transaction amount"""
        try:
            # Get user's historical transaction amounts
            user_history = list(self.risk_histories[user_id])
            
            if not user_history:
                # New user, use global statistics
                avg_amount = 1000.0  # Default average
                baseline_score = 50
            else:
                # Calculate from historical data
                historical_amounts = [
                    self._get_transaction_amount_from_history(h) 
                    for h in user_history[-50:]  # Last 50 transactions
                    if h is not None
                ]
                
                if historical_amounts:
                    avg_amount = np.mean(historical_amounts)
                    amount_ratio = amount / avg_amount if avg_amount > 0 else 1
                    
                    # Score based on deviation from normal
                    if amount_ratio <= 0.5:
                        baseline_score = 20  # Very low amount
                    elif amount_ratio <= 1.0:
                        baseline_score = 40  # Normal amount
                    elif amount_ratio <= 2.0:
                        baseline_score = 60  # Moderate increase
                    elif amount_ratio <= 5.0:
                        baseline_score = 80  # High increase
                    else:
                        baseline_score = 95  # Extreme increase
                else:
                    baseline_score = 50
            
            # Additional risk factors for high amounts
            if amount > 10000:
                baseline_score = min(100, baseline_score + 30)
            elif amount > 5000:
                baseline_score = min(100, baseline_score + 20)
            
            # Check for round amounts (potential structuring)
            if amount % 1 == 0 and amount >= 1000:
                baseline_score += 10
            
            # Ensure score is within bounds
            score = max(0, min(100, baseline_score))
            
            return RiskFactor(
                category=RiskCategory.TRANSACTION_AMOUNT,
                score=score,
                weight=self.risk_weights.get("amount", 0.25),
                description=f"Transaction amount risk: ${amount:,.2f}",
                confidence=0.8 if user_history else 0.5,
                metadata={
                    'amount': amount,
                    'average_historical': avg_amount if user_history else None,
                    'is_round_amount': amount % 1 == 0,
                    'is_high_amount': amount > 5000
                },
                timestamp=datetime.now()
            )
            
        except Exception as e:
            logger.error(f"Error calculating transaction amount risk: {e}")
            return RiskFactor(
                category=RiskCategory.TRANSACTION_AMOUNT,
                score=50,  # Default moderate risk
                weight=self.risk_weights.get("amount", 0.25),
                description="Transaction amount risk - calculation error",
                confidence=0.1,
                metadata={'error': str(e)},
                timestamp=datetime.now()
            )
    
    def calculate_velocity_risk(self, user_id: str, 
                              current_time: datetime) -> RiskFactor:
        """Calculate risk based on transaction velocity"""
        try:
            # Check different time windows
            windows = {
                '1min': 60,
                '5min': 300,
                '1hour': 3600,
                '1day': 86400
            }
            
            risk_scores = {}
            
            for window_name, window_seconds in windows.items():
                # Count transactions in window
                window_start = current_time - timedelta(seconds=window_seconds)
                
                transactions_in_window = [
                    tx for tx in self.velocity_data[user_id]['transactions']
                    if tx >= window_start
                ]
                
                count = len(transactions_in_window)
                
                # Calculate velocity risk
                if window_name == '1min':
                    threshold = self.monitoring_config.MAX_TRANSACTIONS_PER_SECOND * 60
                elif window_name == '1hour':
                    threshold = self.config.MAX_TRANSACTIONS_PER_HOUR
                elif window_name == '1day':
                    threshold = self.config.MAX_TRANSACTIONS_PER_DAY
                else:
                    threshold = 50  # Default for 5min
                
                velocity_ratio = count / max(threshold, 1)
                risk_scores[window_name] = min(100, velocity_ratio * 100)
            
            # Overall velocity risk is the maximum of all windows
            max_risk_score = max(risk_scores.values())
            
            return RiskFactor(
                category=RiskCategory.VELOCITY,
                score=max_risk_score,
                weight=self.risk_weights.get("velocity", 0.20),
                description=f"Velocity risk: {max_risk_score:.1f}",
                confidence=0.9,
                metadata={
                    'velocity_scores': risk_scores,
                    'transaction_counts': {
                        window: len([
                            tx for tx in self.velocity_data[user_id]['transactions']
                            if tx >= current_time - timedelta(seconds=seconds)
                        ])
                        for window, seconds in windows.items()
                    }
                },
                timestamp=current_time
            )
            
        except Exception as e:
            logger.error(f"Error calculating velocity risk: {e}")
            return RiskFactor(
                category=RiskCategory.VELOCITY,
                score=30,
                weight=self.risk_weights.get("velocity", 0.20),
                description="Velocity risk - calculation error",
                confidence=0.1,
                metadata={'error': str(e)},
                timestamp=current_time
            )
    
    def calculate_geolocation_risk(self, location: Tuple[float, float], 
                                 user_id: str) -> RiskFactor:
        """Calculate risk based on geolocation"""
        try:
            # This is a simplified implementation
            # In practice, you'd integrate with geolocation services
            
            latitude, longitude = location
            
            # Risk based on location characteristics
            risk_score = 0
            metadata = {
                'latitude': latitude,
                'longitude': longitude,
                'risk_factors': []
            }
            
            # High-risk locations (simplified)
            # In practice, this would use a comprehensive risk database
            high_risk_latitudes = [40.7128, 51.5074, 55.7558]  # Example coordinates
            high_risk_longitudes = [-74.0060, -0.1276, 37.6176]
            
            # Check distance from known high-risk areas
            for i, (risk_lat, risk_lon) in enumerate(zip(high_risk_latitudes, high_risk_longitudes)):
                # Simple distance calculation (not accurate for large distances)
                distance = abs(latitude - risk_lat) + abs(longitude - risk_lon)
                
                if distance < 1.0:  # Within 1 degree
                    risk_score += 40
                    metadata['risk_factors'].append(f'proximity_to_high_risk_{i}')
            
            # Unusual locations (very basic check)
            # Check if location is in ocean or uninhabited areas
            if (abs(latitude) > 80 or abs(longitude) > 180 or 
                (0 < latitude < 5 and 110 < longitude < 120)):  # Simplified ocean check
                risk_score += 60
                metadata['risk_factors'].append('unusual_location')
            
            # Limit maximum score
            risk_score = min(100, risk_score)
            
            return RiskFactor(
                category=RiskCategory.GEOLOCATION,
                score=risk_score,
                weight=self.risk_weights.get("geolocation", 0.15),
                description=f"Geolocation risk: {risk_score:.1f}",
                confidence=0.7 if risk_score < 50 else 0.9,
                metadata=metadata,
                timestamp=datetime.now()
            )
            
        except Exception as e:
            logger.error(f"Error calculating geolocation risk: {e}")
            return RiskFactor(
                category=RiskCategory.GEOLOCATION,
                score=20,
                weight=self.risk_weights.get("geolocation", 0.15),
                description="Geolocation risk - calculation error",
                confidence=0.1,
                metadata={'error': str(e)},
                timestamp=datetime.now()
            )
    
    def calculate_device_risk(self, device_id: str, ip_address: str, 
                            user_id: str) -> RiskFactor:
        """Calculate risk based on device and IP"""
        try:
            # Track device and IP usage
            if user_id not in self.velocity_data:
                self.velocity_data[user_id] = defaultdict(deque)
            
            user_devices = self.velocity_data[user_id]['devices']
            user_ips = self.velocity_data[user_id]['ips']
            
            # Add current device and IP
            user_devices.append(device_id)
            user_ips.append(ip_address)
            
            # Clean old entries (keep last 100)
            user_devices = deque(list(user_devices)[-100:], maxlen=100)
            user_ips = deque(list(user_ips)[-100:], maxlen=100)
            
            # Calculate risk factors
            device_risk = 0
            ip_risk = 0
            risk_factors = []
            
            # Device familiarity
            device_usage_count = sum(1 for d in user_devices if d == device_id)
            device_frequency = device_usage_count / len(user_devices) if user_devices else 0
            
            if device_frequency < 0.1:  # Rare device for user
                device_risk += 40
                risk_factors.append('new_device')
            
            # IP risk (simplified)
            ip_usage_count = sum(1 for ip in user_ips if ip == ip_address)
            ip_frequency = ip_usage_count / len(user_ips) if user_ips else 0
            
            if ip_frequency < 0.05:  # Rare IP for user
                ip_risk += 30
                risk_factors.append('new_ip')
            
            # Check for suspicious patterns
            # Multiple different devices in short time
            recent_devices = list(user_devices)[-10:]
            unique_recent_devices = len(set(recent_devices))
            
            if unique_recent_devices >= 5:
                device_risk += 20
                risk_factors.append('multiple_devices')
            
            total_risk = min(100, device_risk + ip_risk)
            
            return RiskFactor(
                category=RiskCategory.DEVICE,
                score=total_risk,
                weight=self.risk_weights.get("device", 0.15),
                description=f"Device/IP risk: {total_risk:.1f}",
                confidence=0.8,
                metadata={
                    'device_id': device_id,
                    'ip_address': ip_address,
                    'device_frequency': device_frequency,
                    'ip_frequency': ip_frequency,
                    'recent_unique_devices': unique_recent_devices,
                    'risk_factors': risk_factors
                },
                timestamp=datetime.now()
            )
            
        except Exception as e:
            logger.error(f"Error calculating device risk: {e}")
            return RiskFactor(
                category=RiskCategory.DEVICE,
                score=30,
                weight=self.risk_weights.get("device", 0.15),
                description="Device risk - calculation error",
                confidence=0.1,
                metadata={'error': str(e)},
                timestamp=datetime.now()
            )
    
    def calculate_ml_model_risk(self, model_predictions: Dict[str, Any]) -> RiskFactor:
        """Calculate risk based on ML model predictions"""
        try:
            if not model_predictions:
                return RiskFactor(
                    category=RiskCategory.ML_MODEL,
                    score=50,
                    weight=0.0,
                    description="No ML predictions available",
                    confidence=0.1,
                    metadata={},
                    timestamp=datetime.now()
                )
            
            # Combine predictions from different models
            predictions = []
            confidence_scores = []
            
            for model_name, prediction_data in model_predictions.items():
                if isinstance(prediction_data, dict):
                    if 'fraud_probability' in prediction_data:
                        prob = prediction_data['fraud_probability']
                    elif 'probabilities' in prediction_data:
                        # Take positive class probability
                        prob = prediction_data['probabilities'][1] if len(prediction_data['probabilities']) > 1 else 0.5
                    else:
                        prob = 0.5  # Default
                    
                    predictions.append(prob)
                    
                    # Model confidence (simplified)
                    confidence = prediction_data.get('confidence', 0.8)
                    confidence_scores.append(confidence)
            
            if not predictions:
                return RiskFactor(
                    category=RiskCategory.ML_MODEL,
                    score=50,
                    weight=0.0,
                    description="No valid ML predictions",
                    confidence=0.1,
                    metadata={},
                    timestamp=datetime.now()
                )
            
            # Weighted average of predictions
            if confidence_scores:
                # Weight predictions by their confidence
                weighted_sum = sum(pred * conf for pred, conf in zip(predictions, confidence_scores))
                total_confidence = sum(confidence_scores)
                final_probability = weighted_sum / max(total_confidence, 1)
            else:
                # Simple average
                final_probability = np.mean(predictions)
            
            # Convert probability to risk score (0-100)
            risk_score = final_probability * 100
            
            # Ensure score is within bounds
            risk_score = max(0, min(100, risk_score))
            
            return RiskFactor(
                category=RiskCategory.ML_MODEL,
                score=risk_score,
                weight=0.3,  # High weight for ML models
                description=f"ML model risk: {risk_score:.1f}",
                confidence=np.mean(confidence_scores) if confidence_scores else 0.8,
                metadata={
                    'individual_predictions': dict(zip(model_predictions.keys(), predictions)),
                    'average_prediction': final_probability,
                    'prediction_confidence': confidence_scores
                },
                timestamp=datetime.now()
            )
            
        except Exception as e:
            logger.error(f"Error calculating ML model risk: {e}")
            return RiskFactor(
                category=RiskCategory.ML_MODEL,
                score=50,
                weight=0.3,
                description="ML model risk - calculation error",
                confidence=0.1,
                metadata={'error': str(e)},
                timestamp=datetime.now()
            )
    
    def _get_transaction_amount_from_history(self, history_entry) -> float:
        """Extract transaction amount from history entry"""
        if isinstance(history_entry, dict):
            return history_entry.get('amount', 0)
        elif hasattr(history_entry, 'amount'):
            return history_entry.amount
        else:
            return 0
    
    def _update_risk_history(self, user_id: str, assessment: RiskAssessment) -> None:
        """Update user's risk history"""
        history_entry = {
            'timestamp': assessment.timestamp,
            'overall_score': assessment.overall_score,
            'risk_level': assessment.risk_level.value,
            'transaction_id': assessment.transaction_id
        }
        
        self.risk_histories[user_id].append(history_entry)
        
        # Keep only last 1000 entries
        if len(self.risk_histories[user_id]) > 1000:
            self.risk_histories[user_id].popleft()
    
    def _update_velocity_tracking(self, user_id: str, transaction_data: Dict[str, Any]) -> None:
        """Update velocity tracking data"""
        if user_id not in self.velocity_data:
            self.velocity_data[user_id] = defaultdict(deque)
        
        tx_time = datetime.fromisoformat(transaction_data['timestamp'])
        
        # Add to velocity tracking
        self.velocity_data[user_id]['transactions'].append(tx_time)
        self.velocity_data[user_id]['devices'].append(transaction_data['device_id'])
        self.velocity_data[user_id]['ips'].append(transaction_data['ip_address'])
        self.velocity_data[user_id]['amounts'].append(transaction_data['amount'])
        self.velocity_data[user_id]['merchants'].append(transaction_data['merchant_id'])
        
        # Clean old entries (keep last 1000)
        for key in self.velocity_data[user_id]:
            if len(self.velocity_data[user_id][key]) > 1000:
                # Convert to list, trim, then back to deque
                items = list(self.velocity_data[user_id][key])
                trimmed = deque(items[-1000:], maxlen=1000)
                self.velocity_data[user_id][key] = trimmed


class RiskAssessmentEngine:
    """Complete risk assessment engine"""
    
    def __init__(self):
        self.scoring_engine = RiskScoringEngine()
        self.risk_histories = defaultdict(deque)
        
    def assess_transaction_risk(self, 
                              transaction_data: Dict[str, Any],
                              model_predictions: Optional[Dict[str, Any]] = None,
                              anomaly_detections: Optional[List[Dict[str, Any]]] = None) -> RiskAssessment:
        """Perform comprehensive risk assessment"""
        try:
            user_id = transaction_data['user_id']
            transaction_id = transaction_data['transaction_id']
            current_time = datetime.fromisoformat(transaction_data['timestamp'])
            
            # Update tracking data
            self.scoring_engine._update_velocity_tracking(user_id, transaction_data)
            
            # Calculate individual risk factors
            risk_factors = []
            
            # Transaction amount risk
            amount_factor = self.scoring_engine.calculate_transaction_amount_risk(
                transaction_data['amount'], user_id
            )
            risk_factors.append(amount_factor)
            
            # Velocity risk
            velocity_factor = self.scoring_engine.calculate_velocity_risk(user_id, current_time)
            risk_factors.append(velocity_factor)
            
            # Geolocation risk
            location_factor = self.scoring_engine.calculate_geolocation_risk(
                tuple(transaction_data['location']), user_id
            )
            risk_factors.append(location_factor)
            
            # Device risk
            device_factor = self.scoring_engine.calculate_device_risk(
                transaction_data['device_id'], 
                transaction_data['ip_address'], 
                user_id
            )
            risk_factors.append(device_factor)
            
            # ML model risk
            if model_predictions:
                ml_factor = self.scoring_engine.calculate_ml_model_risk(model_predictions)
                risk_factors.append(ml_factor)
            
            # Calculate weighted overall score
            weighted_scores = []
            total_weight = 0
            
            for factor in risk_factors:
                weighted_scores.append(factor.score * factor.weight)
                total_weight += factor.weight
            
            if total_weight > 0:
                overall_score = sum(weighted_scores) / total_weight
            else:
                overall_score = 50  # Default moderate risk
            
            # Determine risk level
            risk_level = self._determine_risk_level(overall_score)
            
            # Calculate overall confidence
            confidences = [f.confidence for f in risk_factors]
            overall_confidence = np.mean(confidences) if confidences else 0.5
            
            # Generate recommendations
            recommendations = self._generate_recommendations(risk_factors, overall_score)
            
            # Determine actions
            actions = self._determine_actions(risk_level, overall_score, risk_factors)
            
            # Create assessment
            assessment = RiskAssessment(
                transaction_id=transaction_id,
                user_id=user_id,
                overall_score=overall_score,
                risk_level=risk_level,
                confidence=overall_confidence,
                risk_factors=risk_factors,
                recommendations=recommendations,
                actions=actions,
                timestamp=current_time,
                model_predictions=model_predictions or {},
                anomaly_detections=anomaly_detections or [],
                decision=self._make_decision(risk_level, overall_score)
            )
            
            # Update risk history
            self.scoring_engine._update_risk_history(user_id, assessment)
            
            # Log high-risk transactions
            if overall_score >= self.config.HIGH_RISK_THRESHOLD:
                logger.warning(f"HIGH RISK: Transaction {transaction_id} - Score: {overall_score:.1f}")
            
            return assessment
            
        except Exception as e:
            logger.error(f"Error in risk assessment: {e}")
            
            # Return default assessment on error
            return RiskAssessment(
                transaction_id=transaction_data.get('transaction_id', 'unknown'),
                user_id=transaction_data.get('user_id', 'unknown'),
                overall_score=75,  # Conservative high risk on error
                risk_level=RiskLevel.HIGH,
                confidence=0.1,
                risk_factors=[],
                recommendations=["Manual review required due to calculation error"],
                actions=["flag_for_review"],
                timestamp=datetime.now(),
                model_predictions=model_predictions or {},
                anomaly_detections=anomaly_detections or [],
                decision="review"
            )
    
    def _determine_risk_level(self, score: float) -> RiskLevel:
        """Determine risk level from score"""
        if score >= 96:
            return RiskLevel.BLOCKED
        elif score >= 81:
            return RiskLevel.CRITICAL
        elif score >= 61:
            return RiskLevel.HIGH
        elif score >= 31:
            return RiskLevel.MEDIUM
        else:
            return RiskLevel.LOW
    
    def _generate_recommendations(self, risk_factors: List[RiskFactor], 
                                overall_score: float) -> List[str]:
        """Generate recommendations based on risk factors"""
        recommendations = []
        
        # Analyze high-scoring factors
        high_risk_factors = [f for f in risk_factors if f.score >= 70]
        
        for factor in high_risk_factors:
            if factor.category == RiskCategory.TRANSACTION_AMOUNT:
                recommendations.append("Verify transaction amount with user")
            elif factor.category == RiskCategory.VELOCITY:
                recommendations.append("Review transaction velocity patterns")
            elif factor.category == RiskCategory.GEOLOCATION:
                recommendations.append("Confirm location with user")
            elif factor.category == RiskCategory.DEVICE:
                recommendations.append("Verify device authenticity")
            elif factor.category == RiskCategory.ML_MODEL:
                recommendations.append("Additional manual review recommended")
        
        # General recommendations based on overall score
        if overall_score >= 80:
            recommendations.append("Require additional authentication")
        if overall_score >= 90:
            recommendations.append("Consider blocking transaction")
        
        return list(set(recommendations))  # Remove duplicates
    
    def _determine_actions(self, risk_level: RiskLevel, overall_score: float,
                         risk_factors: List[RiskFactor]) -> List[str]:
        """Determine actions based on risk assessment"""
        actions = []
        
        # Base actions on risk level
        if risk_level == RiskLevel.BLOCKED:
            actions = ["block_transaction", "notify_security", "freeze_account"]
        elif risk_level == RiskLevel.CRITICAL:
            actions = ["flag_for_review", "require_verification"]
        elif risk_level == RiskLevel.HIGH:
            actions = ["flag_for_review", "enhanced_monitoring"]
        elif risk_level == RiskLevel.MEDIUM:
            actions = ["enhanced_monitoring"]
        
        # Additional actions based on specific factors
        high_risk_factors = [f for f in risk_factors if f.score >= 80]
        
        for factor in high_risk_factors:
            if factor.category == RiskCategory.VELOCITY:
                actions.append("velocity_check")
            elif factor.category == RiskCategory.BLACKLIST:
                actions.append("check_blacklist")
        
        return list(set(actions))
    
    def _make_decision(self, risk_level: RiskLevel, overall_score: float) -> str:
        """Make final decision based on risk assessment"""
        if risk_level == RiskLevel.BLOCKED:
            return "block"
        elif risk_level == RiskLevel.CRITICAL:
            return "decline"
        elif risk_level == RiskLevel.HIGH:
            return "review"
        elif overall_score >= 70:
            return "review"
        else:
            return "approve"
    
    def get_user_risk_summary(self, user_id: str) -> Dict[str, Any]:
        """Get risk summary for a user"""
        if user_id not in self.scoring_engine.risk_histories:
            return {'user_id': user_id, 'status': 'no_history'}
        
        history = list(self.scoring_engine.risk_histories[user_id])
        
        if not history:
            return {'user_id': user_id, 'status': 'no_transactions'}
        
        # Calculate statistics
        scores = [entry['overall_score'] for entry in history]
        
        recent_cutoff = datetime.now() - timedelta(days=7)
        recent_scores = [
            entry['overall_score'] for entry in history 
            if entry['timestamp'] > recent_cutoff
        ]
        
        return {
            'user_id': user_id,
            'total_assessments': len(history),
            'risk_statistics': {
                'current_score': scores[-1] if scores else 0,
                'average_score': np.mean(scores),
                'max_score': np.max(scores),
                'min_score': np.min(scores),
                'score_trend': 'increasing' if len(scores) >= 5 and scores[-1] > np.mean(scores[:-5]) else 'stable'
            },
            'recent_activity': {
                'last_7_days_count': len(recent_scores),
                'recent_average_score': np.mean(recent_scores) if recent_scores else 0,
                'recent_max_score': np.max(recent_scores) if recent_scores else 0
            },
            'risk_distribution': {
                'low': len([s for s in scores if s <= 30]),
                'medium': len([s for s in scores if 31 <= s <= 60]),
                'high': len([s for s in scores if 61 <= s <= 80]),
                'critical': len([s for s in scores if s >= 81])
            }
        }
    
    def get_velocity_data(self, user_id: str) -> Dict[str, Any]:
        """Get velocity data for user"""
        if user_id not in self.scoring_engine.velocity_data:
            return {}
        
        velocity_data = self.scoring_engine.velocity_data[user_id]
        
        return {
            'transactions_count': len(velocity_data['transactions']),
            'unique_devices': len(set(velocity_data['devices'])),
            'unique_ips': len(set(velocity_data['ips'])),
            'total_amount': sum(velocity_data['amounts']),
            'unique_merchants': len(set(velocity_data['merchants'])),
            'time_range': {
                'first_transaction': min(velocity_data['transactions']).isoformat() if velocity_data['transactions'] else None,
                'last_transaction': max(velocity_data['transactions']).isoformat() if velocity_data['transactions'] else None
            }
        }
    
    def decay_risk_scores(self) -> None:
        """Apply risk score decay over time"""
        decay_rate = self.config.RISK_DECAY_RATE
        
        for user_id in self.scoring_engine.risk_histories:
            history = self.scoring_engine.risk_histories[user_id]
            
            # Apply decay to each entry based on age
            current_time = datetime.now()
            decayed_entries = []
            
            for entry in history:
                age_days = (current_time - entry['timestamp']).days
                decay_factor = decay_rate ** age_days
                decayed_score = entry['overall_score'] * decay_factor
                
                entry['overall_score'] = decayed_score
                decayed_entries.append(entry)
            
            self.scoring_engine.risk_histories[user_id] = deque(decayed_entries, maxlen=1000)
        
        logger.info("Applied risk score decay")


# Example usage and testing
if __name__ == "__main__":
    async def test_risk_assessment():
        """Test the risk assessment engine"""
        engine = RiskAssessmentEngine()
        
        # Sample transaction
        sample_transaction = {
            'transaction_id': 'tx_001',
            'user_id': 'user_123',
            'amount': 2500.0,
            'currency': 'USD',
            'timestamp': datetime.now().isoformat(),
            'merchant_id': 'merchant_001',
            'payment_method': 'credit_card',
            'location': [37.7749, -122.4194],
            'device_id': 'device_001',
            'ip_address': '192.168.1.1'
        }
        
        # Sample ML predictions
        model_predictions = {
            'ensemble': {'fraud_probability': 0.3, 'confidence': 0.8},
            'xgboost': {'fraud_probability': 0.25, 'confidence': 0.9}
        }
        
        # Perform risk assessment
        assessment = engine.assess_transaction_risk(sample_transaction, model_predictions)
        
        print(f"Risk Assessment Results:")
        print(f"Overall Score: {assessment.overall_score:.1f}")
        print(f"Risk Level: {assessment.risk_level.value}")
        print(f"Decision: {assessment.decision}")
        print(f"Confidence: {assessment.confidence:.2f}")
        
        print("\nRisk Factors:")
        for factor in assessment.risk_factors:
            print(f"  - {factor.category.value}: {factor.score:.1f} (weight: {factor.weight:.2f})")
        
        print(f"\nRecommendations: {assessment.recommendations}")
        print(f"Actions: {assessment.actions}")
    
    # Run test
    # asyncio.run(test_risk_assessment())