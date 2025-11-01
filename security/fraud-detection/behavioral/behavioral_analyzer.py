"""
Behavioral Analysis and Anomaly Detection System
Analyzes user behavior patterns and detects anomalies
"""
import numpy as np
import pandas as pd
from typing import Dict, List, Tuple, Optional, Any, Set
from datetime import datetime, timedelta
from collections import defaultdict, deque
from dataclasses import dataclass, asdict
from enum import Enum
import asyncio
import json
import logging
from scipy import stats
from sklearn.preprocessing import StandardScaler, RobustScaler
from sklearn.cluster import DBSCAN
from sklearn.ensemble import IsolationForest
from sklearn.covariance import EllipticEnvelope
import warnings
warnings.filterwarnings('ignore')

from config.config import get_monitoring_config

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class AnomalyType(Enum):
    """Types of anomalies"""
    BEHAVIORAL = "behavioral"
    TRANSACTION = "transaction"
    TEMPORAL = "temporal"
    LOCATION = "location"
    DEVICE = "device"
    AMOUNT = "amount"
    VELOCITY = "velocity"
    PATTERN = "pattern"


class SeverityLevel(Enum):
    """Severity levels"""
    LOW = 1
    MEDIUM = 2
    HIGH = 3
    CRITICAL = 4


@dataclass
class UserBehaviorProfile:
    """User behavior profile"""
    user_id: str
    average_amount: float
    median_amount: float
    transaction_frequency: float
    common_merchants: Set[str]
    common_payment_methods: Set[str]
    common_locations: Set[Tuple[float, float]]
    common_devices: Set[str]
    typical_hours: List[int]  # Hour of day
    typical_days: List[int]   # Day of week
    average_daily_transactions: float
    risk_score: float
    created_at: datetime
    updated_at: datetime


@dataclass
class AnomalyDetection:
    """Anomaly detection result"""
    anomaly_id: str
    user_id: str
    anomaly_type: AnomalyType
    severity: SeverityLevel
    confidence: float
    description: str
    baseline_behavior: Dict[str, Any]
    current_behavior: Dict[str, Any]
    deviation_score: float
    timestamp: datetime
    metadata: Dict[str, Any]


class UserBehaviorAnalyzer:
    """Analyzes user behavior patterns"""
    
    def __init__(self):
        self.behavior_profiles = {}
        self.transaction_history = defaultdict(list)
        self.feature_scalers = {
            'standard': StandardScaler(),
            'robust': RobustScaler()
        }
        self.is_trained = False
        
    def update_user_behavior(self, user_id: str, transaction_data: Dict[str, Any]) -> None:
        """Update user behavior profile with new transaction"""
        transaction = {
            'timestamp': datetime.fromisoformat(transaction_data['timestamp']),
            'amount': transaction_data['amount'],
            'merchant_id': transaction_data['merchant_id'],
            'payment_method': transaction_data['payment_method'],
            'location': tuple(transaction_data['location']),
            'device_id': transaction_data['device_id'],
            'ip_address': transaction_data['ip_address']
        }
        
        self.transaction_history[user_id].append(transaction)
        
        # Clean old transactions (keep last 90 days)
        cutoff_date = datetime.now() - timedelta(days=90)
        self.transaction_history[user_id] = [
            t for t in self.transaction_history[user_id] 
            if t['timestamp'] > cutoff_date
        ]
        
        # Update behavior profile
        self._update_behavior_profile(user_id)
    
    def _update_behavior_profile(self, user_id: str) -> None:
        """Update user's behavior profile"""
        transactions = self.transaction_history[user_id]
        
        if len(transactions) < 5:  # Need minimum transactions for profile
            return
        
        # Calculate basic statistics
        amounts = [t['amount'] for t in transactions]
        timestamps = [t['timestamp'] for t in transactions]
        
        # Amount statistics
        avg_amount = np.mean(amounts)
        median_amount = np.median(amounts)
        
        # Transaction frequency
        if len(timestamps) > 1:
            time_span = (timestamps[-1] - timestamps[0]).total_seconds()
            transaction_frequency = len(transactions) / max(time_span / 86400, 1)  # transactions per day
        else:
            transaction_frequency = 0
        
        # Common patterns
        merchants = set(t['merchant_id'] for t in transactions)
        payment_methods = set(t['payment_method'] for t in transactions)
        locations = set(t['location'] for t in transactions)
        devices = set(t['device_id'] for t in transactions)
        
        # Temporal patterns
        hours = [t['timestamp'].hour for t in transactions]
        days = [t['timestamp'].weekday() for t in transactions]
        
        # Daily transaction count
        daily_counts = defaultdict(int)
        for t in transactions:
            date = t['timestamp'].date()
            daily_counts[date] += 1
        
        avg_daily_transactions = np.mean(list(daily_counts.values())) if daily_counts else 0
        
        # Create or update profile
        if user_id in self.behavior_profiles:
            profile = self.behavior_profiles[user_id]
            profile.average_amount = avg_amount
            profile.median_amount = median_amount
            profile.transaction_frequency = transaction_frequency
            profile.common_merchants = merchants
            profile.common_payment_methods = payment_methods
            profile.common_locations = locations
            profile.common_devices = devices
            profile.typical_hours = list(set(hours))
            profile.typical_days = list(set(days))
            profile.average_daily_transactions = avg_daily_transactions
            profile.updated_at = datetime.now()
        else:
            self.behavior_profiles[user_id] = UserBehaviorProfile(
                user_id=user_id,
                average_amount=avg_amount,
                median_amount=median_amount,
                transaction_frequency=transaction_frequency,
                common_merchants=merchants,
                common_payment_methods=payment_methods,
                common_locations=locations,
                common_devices=devices,
                typical_hours=list(set(hours)),
                typical_days=list(set(days)),
                average_daily_transactions=avg_daily_transactions,
                risk_score=0.0,
                created_at=datetime.now(),
                updated_at=datetime.now()
            )
    
    def get_user_behavior_features(self, user_id: str, 
                                 transaction: Dict[str, Any]) -> np.ndarray:
        """Extract behavior features for a transaction"""
        if user_id not in self.behavior_profiles:
            return np.array([])
        
        profile = self.behavior_profiles[user_id]
        transaction_time = datetime.fromisoformat(transaction['timestamp'])
        
        features = []
        
        # Amount deviation
        if profile.average_amount > 0:
            amount_ratio = transaction['amount'] / profile.average_amount
            features.extend([
                amount_ratio,
                np.log(amount_ratio + 1)  # Log transformation to handle extreme values
            ])
        else:
            features.extend([0, 0])
        
        # Temporal features
        hour = transaction_time.hour
        day_of_week = transaction_time.weekday()
        
        features.extend([
            1 if hour in profile.typical_hours else 0,
            1 if day_of_week in profile.typical_days else 0,
            abs(hour - np.mean(profile.typical_hours)) if profile.typical_hours else 12,
            0 if profile.typical_hours else 0  # Default hour deviation
        ])
        
        # Merchant unfamiliarity
        features.append(1 if transaction['merchant_id'] not in profile.common_merchants else 0)
        
        # Payment method unfamiliarity
        features.append(1 if transaction['payment_method'] not in profile.common_payment_methods else 0)
        
        # Location unfamiliarity
        features.append(1 if tuple(transaction['location']) not in profile.common_locations else 0)
        
        # Device unfamiliarity
        features.append(1 if transaction['device_id'] not in profile.common_devices else 0)
        
        # Velocity features
        if len(self.transaction_history[user_id]) > 0:
            recent_transactions = [
                t for t in self.transaction_history[user_id][-10:]  # Last 10
                if (transaction_time - t['timestamp']).total_seconds() < 3600  # Last hour
            ]
            features.append(len(recent_transactions))  # Transactions in last hour
        else:
            features.append(0)
        
        return np.array(features)
    
    def analyze_behavioral_anomaly(self, user_id: str, 
                                 transaction: Dict[str, Any]) -> Optional[AnomalyDetection]:
        """Analyze if transaction represents behavioral anomaly"""
        if user_id not in self.behavior_profiles:
            return None
        
        profile = self.behavior_profiles[user_id]
        features = self.get_user_behavior_features(user_id, transaction)
        
        if len(features) == 0:
            return None
        
        # Calculate various anomaly scores
        scores = {}
        transaction_time = datetime.fromisoformat(transaction['timestamp'])
        
        # Amount anomaly
        if profile.average_amount > 0:
            amount_z_score = abs((transaction['amount'] - profile.average_amount) / 
                               np.std([t['amount'] for t in self.transaction_history[user_id]]))
            scores['amount'] = min(amount_z_score / 3, 1.0)  # Normalize to [0,1]
        else:
            scores['amount'] = 0
        
        # Temporal anomaly
        hour = transaction_time.hour
        if profile.typical_hours:
            hour_deviation = min(abs(hour - np.mean(profile.typical_hours)), 12) / 12
            day_deviation = 0  # Simplified
            scores['temporal'] = (hour_deviation + day_deviation) / 2
        else:
            scores['temporal'] = 0.5
        
        # Unfamiliarity score
        unfamiliarity_factors = [
            1 if transaction['merchant_id'] not in profile.common_merchants else 0,
            1 if transaction['payment_method'] not in profile.common_payment_methods else 0,
            1 if tuple(transaction['location']) not in profile.common_locations else 0,
            1 if transaction['device_id'] not in profile.common_devices else 0
        ]
        scores['unfamiliarity'] = np.mean(unfamiliarity_factors)
        
        # Velocity anomaly
        recent_transactions = [
            t for t in self.transaction_history[user_id]
            if (transaction_time - t['timestamp']).total_seconds() < 3600
        ]
        expected_hourly = profile.average_daily_transactions / 24
        velocity_score = min(len(recent_transactions) / max(expected_hourly * 2, 1), 1.0)
        scores['velocity'] = velocity_score
        
        # Overall anomaly score
        overall_score = np.mean(list(scores.values()))
        
        # Determine severity
        if overall_score >= 0.8:
            severity = SeverityLevel.CRITICAL
        elif overall_score >= 0.6:
            severity = SeverityLevel.HIGH
        elif overall_score >= 0.4:
            severity = SeverityLevel.MEDIUM
        else:
            severity = SeverityLevel.LOW
        
        # Only flag as anomaly if confidence is high enough
        confidence_threshold = 0.6
        if overall_score < confidence_threshold:
            return None
        
        # Create anomaly detection
        anomaly = AnomalyDetection(
            anomaly_id=f"{user_id}_{transaction['transaction_id']}",
            user_id=user_id,
            anomaly_type=AnomalyType.BEHAVIORAL,
            severity=severity,
            confidence=overall_score,
            description=f"Behavioral anomaly detected (score: {overall_score:.2f})",
            baseline_behavior={
                'average_amount': profile.average_amount,
                'typical_hours': profile.typical_hours,
                'typical_days': profile.typical_days,
                'common_merchants': list(profile.common_merchants),
                'common_payment_methods': list(profile.common_payment_methods),
                'common_locations': [list(loc) for loc in profile.common_locations]
            },
            current_behavior={
                'amount': transaction['amount'],
                'hour': transaction_time.hour,
                'day': transaction_time.weekday(),
                'merchant_id': transaction['merchant_id'],
                'payment_method': transaction['payment_method'],
                'location': transaction['location'],
                'device_id': transaction['device_id']
            },
            deviation_score=overall_score,
            timestamp=transaction_time,
            metadata={
                'individual_scores': scores,
                'feature_count': len(features)
            }
        )
        
        return anomaly
    
    def get_behavior_summary(self, user_id: str) -> Dict[str, Any]:
        """Get behavior summary for user"""
        if user_id not in self.behavior_profiles:
            return {}
        
        profile = self.behavior_profiles[user_id]
        transactions = self.transaction_history[user_id]
        
        # Recent activity (last 7 days)
        recent_cutoff = datetime.now() - timedelta(days=7)
        recent_transactions = [t for t in transactions if t['timestamp'] > recent_cutoff]
        
        return {
            'user_id': user_id,
            'profile': asdict(profile),
            'total_transactions': len(transactions),
            'recent_transactions': len(recent_transactions),
            'account_age_days': (datetime.now() - profile.created_at).days,
            'last_updated': profile.updated_at.isoformat(),
            'risk_level': self._calculate_risk_level(profile)
        }
    
    def _calculate_risk_level(self, profile: UserBehaviorProfile) -> str:
        """Calculate risk level based on behavior profile"""
        risk_factors = 0
        
        # High transaction frequency
        if profile.transaction_frequency > 10:  # More than 10 transactions per day
            risk_factors += 1
        
        # High amount variance
        # This would need transaction history to calculate properly
        if profile.average_daily_transactions > 20:  # Very high daily transaction count
            risk_factors += 1
        
        # Many devices
        if len(profile.common_devices) > 5:
            risk_factors += 1
        
        # Many locations
        if len(profile.common_locations) > 10:
            risk_factors += 1
        
        if risk_factors >= 3:
            return "high"
        elif risk_factors >= 2:
            return "medium"
        else:
            return "low"


class StatisticalAnomalyDetector:
    """Statistical anomaly detection using various methods"""
    
    def __init__(self):
        self.isolation_forest = IsolationForest(contamination=0.1, random_state=42)
        self.elliptic_envelope = EllipticEnvelope(contamination=0.1, random_state=42)
        self.dbscan = DBSCAN(eps=0.5, min_samples=5)
        self.is_trained = False
        self.feature_names = []
        
    def prepare_features(self, transactions: List[Dict[str, Any]]) -> np.ndarray:
        """Prepare features for anomaly detection"""
        features = []
        
        for tx in transactions:
            tx_time = datetime.fromisoformat(tx['timestamp'])
            
            feature_row = [
                tx['amount'],
                tx_time.hour,
                tx_time.weekday(),
                hash(tx['merchant_id']) % 1000,  # Hashed merchant ID
                hash(tx['payment_method']) % 100,  # Hashed payment method
                tx['location'][0],  # Latitude
                tx['location'][1],  # Longitude
                hash(tx['device_id']) % 1000,  # Hashed device ID
                len(tx['metadata']) if 'metadata' in tx else 0,  # Metadata complexity
            ]
            
            features.append(feature_row)
        
        feature_matrix = np.array(features)
        
        # Store feature names
        self.feature_names = [
            'amount', 'hour', 'weekday', 'merchant_hash', 
            'payment_method_hash', 'latitude', 'longitude', 
            'device_hash', 'metadata_complexity'
        ]
        
        return feature_matrix
    
    def train(self, transactions: List[Dict[str, Any]]) -> None:
        """Train anomaly detection models"""
        if len(transactions) < 50:
            logger.warning("Not enough transactions for training")
            return
        
        features = self.prepare_features(transactions)
        
        # Scale features
        scaler = StandardScaler()
        features_scaled = scaler.fit_transform(features)
        
        # Train isolation forest
        self.isolation_forest.fit(features_scaled)
        
        # Train elliptic envelope
        self.elliptic_envelope.fit(features_scaled)
        
        # Train DBSCAN for clustering
        self.dbscan.fit(features_scaled)
        
        self.is_trained = True
        logger.info(f"Trained anomaly detectors on {len(transactions)} transactions")
    
    def detect_anomalies(self, transaction: Dict[str, Any]) -> List[AnomalyDetection]:
        """Detect anomalies in a single transaction"""
        if not self.is_trained:
            return []
        
        # For single transaction, we need to use a sliding window approach
        # This is a simplified version - in practice, you'd maintain a window
        anomalies = []
        
        # Note: This would typically use the last N transactions + current
        # For demonstration, we'll flag based on feature ranges
        
        tx_time = datetime.fromisoformat(transaction['timestamp'])
        feature_row = np.array([
            transaction['amount'],
            tx_time.hour,
            tx_time.weekday(),
            hash(transaction['merchant_id']) % 1000,
            hash(transaction['payment_method']) % 100,
            transaction['location'][0],
            transaction['location'][1],
            hash(transaction['device_id']) % 1000,
            len(transaction.get('metadata', {}))
        ]).reshape(1, -1)
        
        # Simple statistical anomaly detection
        # Amount anomaly (using z-score based on rough estimates)
        if transaction['amount'] > 10000:  # High amount threshold
            anomalies.append(AnomalyDetection(
                anomaly_id=f"stat_{transaction['transaction_id']}",
                user_id=transaction['user_id'],
                anomaly_type=AnomalyType.TRANSACTION,
                severity=SeverityLevel.HIGH,
                confidence=0.8,
                description=f"High transaction amount: ${transaction['amount']:,.2f}",
                baseline_behavior={'amount_threshold': 10000},
                current_behavior={'amount': transaction['amount']},
                deviation_score=0.8,
                timestamp=tx_time,
                metadata={'anomaly_type': 'high_amount'}
            ))
        
        # Time-based anomaly (unusual hour)
        if tx_time.hour < 6 or tx_time.hour > 23:  # Late night/early morning
            anomalies.append(AnomalyDetection(
                anomaly_id=f"time_{transaction['transaction_id']}",
                user_id=transaction['user_id'],
                anomaly_type=AnomalyType.TEMPORAL,
                severity=SeverityLevel.MEDIUM,
                confidence=0.6,
                description=f"Unusual transaction time: {tx_time.hour}:00",
                baseline_behavior={'typical_hours': list(range(8, 22))},
                current_behavior={'hour': tx_time.hour},
                deviation_score=0.6,
                timestamp=tx_time,
                metadata={'anomaly_type': 'unusual_time'}
            ))
        
        return anomalies
    
    def get_feature_importance(self) -> Dict[str, float]:
        """Get feature importance for anomaly detection"""
        if not self.is_trained:
            return {}
        
        # For isolation forest, we can get feature importance
        # This is a simplified version
        return {name: 1.0/len(self.feature_names) for name in self.feature_names}


class TemporalPatternAnalyzer:
    """Analyzes temporal patterns in transaction data"""
    
    def __init__(self):
        self.hourly_patterns = defaultdict(list)
        self.daily_patterns = defaultdict(list)
        self.weekly_patterns = defaultdict(list)
        
    def update_patterns(self, user_id: str, transaction: Dict[str, Any]) -> None:
        """Update temporal patterns with new transaction"""
        tx_time = datetime.fromisoformat(transaction['timestamp'])
        
        # Store patterns
        self.hourly_patterns[user_id].append(tx_time.hour)
        self.daily_patterns[user_id].append(tx_time.weekday())
        self.weekly_patterns[user_id].append(tx_time.isocalendar()[1])  # Week number
        
        # Clean old patterns (keep last 6 months)
        cutoff_date = datetime.now() - timedelta(days=180)
        # Note: This would need to be implemented with actual timestamps
    
    def detect_temporal_anomaly(self, user_id: str, 
                              transaction: Dict[str, Any]) -> Optional[AnomalyDetection]:
        """Detect temporal anomalies"""
        tx_time = datetime.fromisoformat(transaction['timestamp'])
        
        if user_id not in self.hourly_patterns:
            return None
        
        # Calculate statistical measures
        hourly_data = self.hourly_patterns[user_id]
        
        if len(hourly_data) < 10:  # Need minimum data
            return None
        
        # Calculate z-score for current hour
        hour_mean = np.mean(hourly_data)
        hour_std = np.std(hourly_data)
        
        if hour_std == 0:
            return None
        
        hour_z_score = abs(tx_time.hour - hour_mean) / hour_std
        
        # If z-score is high, it's an anomaly
        if hour_z_score > 2.5:  # More than 2.5 standard deviations
            return AnomalyDetection(
                anomaly_id=f"temporal_{transaction['transaction_id']}",
                user_id=user_id,
                anomaly_type=AnomalyType.TEMPORAL,
                severity=SeverityLevel.MEDIUM if hour_z_score < 3 else SeverityLevel.HIGH,
                confidence=min(hour_z_score / 4, 1.0),
                description=f"Unusual transaction time (hour {tx_time.hour}, z-score: {hour_z_score:.2f})",
                baseline_behavior={'typical_hour_mean': hour_mean, 'typical_hour_std': hour_std},
                current_behavior={'hour': tx_time.hour, 'z_score': hour_z_score},
                deviation_score=min(hour_z_score / 4, 1.0),
                timestamp=tx_time,
                metadata={'anomaly_type': 'temporal', 'hour_z_score': hour_z_score}
            )
        
        return None


class BehavioralAnomalyDetectionSystem:
    """Combined behavioral and anomaly detection system"""
    
    def __init__(self):
        self.behavior_analyzer = UserBehaviorAnalyzer()
        self.statistical_detector = StatisticalAnomalyDetector()
        self.temporal_analyzer = TemporalPatternAnalyzer()
        self.config = get_monitoring_config()
        
    def analyze_transaction(self, transaction_data: Dict[str, Any]) -> List[AnomalyDetection]:
        """Comprehensive anomaly analysis of a transaction"""
        user_id = transaction_data['user_id']
        all_anomalies = []
        
        try:
            # Update behavior profiles
            self.behavior_analyzer.update_user_behavior(user_id, transaction_data)
            self.temporal_analyzer.update_patterns(user_id, transaction_data)
            
            # Run behavioral analysis
            behavioral_anomaly = self.behavior_analyzer.analyze_behavioral_anomaly(
                user_id, transaction_data
            )
            if behavioral_anomaly:
                all_anomalies.append(behavioral_anomaly)
            
            # Run statistical analysis
            statistical_anomalies = self.statistical_detector.detect_anomalies(transaction_data)
            all_anomalies.extend(statistical_anomalies)
            
            # Run temporal analysis
            temporal_anomaly = self.temporal_analyzer.detect_temporal_anomaly(user_id, transaction_data)
            if temporal_anomaly:
                all_anomalies.append(temporal_anomaly)
            
            # Log results
            if all_anomalies:
                logger.warning(f"Detected {len(all_anomalies)} anomalies for user {user_id}")
                for anomaly in all_anomalies:
                    logger.warning(f"  - {anomaly.anomaly_type.value}: {anomaly.description}")
            
            return all_anomalies
            
        except Exception as e:
            logger.error(f"Error in anomaly detection: {e}")
            return []
    
    def get_user_analysis(self, user_id: str) -> Dict[str, Any]:
        """Get comprehensive user analysis"""
        return {
            'behavior_summary': self.behavior_analyzer.get_behavior_summary(user_id),
            'temporal_patterns': {
                'hourly_distribution': self.temporal_analyzer.hourly_patterns.get(user_id, []),
                'daily_distribution': self.temporal_analyzer.daily_patterns.get(user_id, [])
            },
            'feature_importance': self.statistical_detector.get_feature_importance()
        }
    
    def train_statistical_models(self, transactions: List[Dict[str, Any]]) -> None:
        """Train statistical anomaly detection models"""
        self.statistical_detector.train(transactions)
        logger.info("Statistical anomaly detection models trained")
    
    def get_anomaly_statistics(self) -> Dict[str, Any]:
        """Get anomaly detection statistics"""
        return {
            'behavior_profiles_count': len(self.behavior_analyzer.behavior_profiles),
            'users_analyzed': len(self.behavior_analyzer.transaction_history),
            'feature_names': self.statistical_detector.feature_names,
            'is_trained': self.statistical_detector.is_trained
        }


# Example usage and testing
if __name__ == "__main__":
    async def test_behavioral_analysis():
        """Test the behavioral analysis system"""
        detector = BehavioralAnomalyDetectionSystem()
        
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
            'ip_address': '192.168.1.1',
            'metadata': {'source': 'web'}
        }
        
        # Add some history transactions
        for i in range(10):
            history_tx = sample_transaction.copy()
            history_tx['transaction_id'] = f'hist_tx_{i}'
            history_tx['amount'] = 100.0 + i * 10  # Normal amounts
            history_tx['timestamp'] = (datetime.now() - timedelta(days=i+1)).isoformat()
            detector.behavior_analyzer.update_user_behavior('user_123', history_tx)
        
        # Analyze current transaction (different amount)
        anomalies = detector.analyze_transaction(sample_transaction)
        
        print(f"Detected {len(anomalies)} anomalies:")
        for anomaly in anomalies:
            print(f"  - {anomaly.anomaly_type.value}: {anomaly.description}")
    
    # Run test
    # asyncio.run(test_behavioral_analysis())