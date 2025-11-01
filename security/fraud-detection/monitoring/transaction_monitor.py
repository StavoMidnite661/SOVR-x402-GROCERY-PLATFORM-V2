"""
Real-time Transaction Monitoring with Pattern Detection
Monitors transactions in real-time and detects suspicious patterns
"""
import asyncio
import json
import time
from typing import Dict, List, Tuple, Optional, Any, Set
from datetime import datetime, timedelta
from collections import defaultdict, deque
import numpy as np
import pandas as pd
import logging
from dataclasses import dataclass, asdict
from enum import Enum

from redis import Redis
from kafka import KafkaProducer, KafkaConsumer
import aioredis
import asyncio_mqtt

from config.config import get_monitoring_config

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class TransactionStatus(Enum):
    """Transaction status enumeration"""
    PENDING = "pending"
    APPROVED = "approved"
    DECLINED = "declined"
    FLAGGED = "flagged"
    BLOCKED = "blocked"
    UNDER_REVIEW = "under_review"


class RiskLevel(Enum):
    """Risk level enumeration"""
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


@dataclass
class TransactionEvent:
    """Transaction event data structure"""
    transaction_id: str
    user_id: str
    amount: float
    currency: str
    timestamp: datetime
    status: TransactionStatus
    ip_address: str
    device_id: str
    location: Tuple[float, float]  # (latitude, longitude)
    merchant_id: str
    payment_method: str
    metadata: Dict[str, Any]


@dataclass
class PatternMatch:
    """Pattern match result"""
    pattern_id: str
    pattern_type: str
    confidence: float
    match_count: int
    first_seen: datetime
    last_seen: datetime
    description: str


class PatternDetector:
    """Detects various fraud patterns in transaction data"""
    
    def __init__(self, min_occurrences: int = 3):
        self.min_occurrences = min_occurrences
        self.patterns = {}
        self.transaction_windows = defaultdict(deque)
        self.pattern_history = defaultdict(list)
        
    def register_pattern(self, pattern_id: str, pattern_type: str, 
                        detection_func: callable, description: str = ""):
        """Register a new pattern detection function"""
        self.patterns[pattern_id] = {
            'type': pattern_type,
            'function': detection_func,
            'description': description,
            'matches': []
        }
        logger.info(f"Registered pattern: {pattern_id} ({pattern_type})")
    
    def analyze_transaction(self, transaction: TransactionEvent) -> List[PatternMatch]:
        """Analyze a transaction for pattern matches"""
        matches = []
        
        for pattern_id, pattern_info in self.patterns.items():
            try:
                result = pattern_info['function'](transaction)
                
                if result['matches']:
                    for match in result['matches']:
                        pattern_match = PatternMatch(
                            pattern_id=pattern_id,
                            pattern_type=pattern_info['type'],
                            confidence=match['confidence'],
                            match_count=match['count'],
                            first_seen=match['first_seen'],
                            last_seen=match['last_seen'],
                            description=pattern_info['description']
                        )
                        matches.append(pattern_match)
                        
                        # Store in history
                        self.pattern_history[pattern_id].append({
                            'transaction_id': transaction.transaction_id,
                            'timestamp': transaction.timestamp,
                            'confidence': match['confidence']
                        })
                        
            except Exception as e:
                logger.error(f"Error in pattern {pattern_id}: {e}")
        
        return matches
    
    def detect_velocity_pattern(self) -> callable:
        """Detect velocity-based patterns"""
        def detect(transaction: TransactionEvent) -> Dict[str, Any]:
            user_id = transaction.user_id
            current_time = transaction.timestamp
            
            # Clean old transactions (keep last 1 hour)
            window = self.transaction_windows[user_id]
            while window and (current_time - window[0]['timestamp']).total_seconds() > 3600:
                window.popleft()
            
            # Add current transaction
            window.append({
                'timestamp': current_time,
                'amount': transaction.amount,
                'transaction_id': transaction.transaction_id
            })
            
            matches = []
            
            # High frequency transactions
            if len(window) >= 10:
                recent_transactions = [t for t in window if 
                                     (current_time - t['timestamp']).total_seconds() < 300]  # 5 minutes
                
                if len(recent_transactions) >= 10:
                    matches.append({
                        'pattern': 'high_frequency',
                        'confidence': min(1.0, len(recent_transactions) / 20.0),
                        'count': len(recent_transactions),
                        'first_seen': recent_transactions[0]['timestamp'],
                        'last_seen': current_time
                    })
            
            # Round amount transactions
            for t in window:
                if t['amount'] % 1 == 0 and t['amount'] >= 100:  # Round amounts >= 100
                    matches.append({
                        'pattern': 'round_amount',
                        'confidence': 0.7,
                        'count': 1,
                        'first_seen': t['timestamp'],
                        'last_seen': current_time
                    })
            
            return {'matches': matches}
        
        return detect
    
    def detect_location_pattern(self) -> callable:
        """Detect location-based patterns"""
        def detect(transaction: TransactionEvent) -> Dict[str, Any]:
            user_id = transaction.user_id
            current_time = transaction.timestamp
            current_location = transaction.location
            
            # Store location history
            if not hasattr(self, 'location_history'):
                self.location_history = defaultdict(list)
            
            user_locations = self.location_history[user_id]
            user_locations.append({
                'timestamp': current_time,
                'location': current_location
            })
            
            # Clean old locations (keep last 24 hours)
            while user_locations and (current_time - user_locations[0]['timestamp']).total_seconds() > 86400:
                user_locations.pop(0)
            
            matches = []
            
            # Impossible travel
            if len(user_locations) >= 2:
                # Check if current location is too far from recent locations
                from haversine import haversine
                
                for past_loc in user_locations[-5:]:  # Check last 5 locations
                    if past_loc['location'] != current_location:
                        distance = haversine(past_loc['location'], current_location)
                        
                        # If distance is more than 500km and time difference is less than 2 hours
                        time_diff = (current_time - past_loc['timestamp']).total_seconds() / 3600
                        if distance > 500 and time_diff < 2:
                            matches.append({
                                'pattern': 'impossible_travel',
                                'confidence': min(1.0, distance / 2000.0),
                                'count': 1,
                                'first_seen': past_loc['timestamp'],
                                'last_seen': current_time
                            })
            
            return {'matches': matches}
        
        return detect
    
    def detect_device_pattern(self) -> callable:
        """Detect device-based patterns"""
        def detect(transaction: TransactionEvent) -> Dict[str, Any]:
            user_id = transaction.user_id
            device_id = transaction.device_id
            current_time = transaction.timestamp
            
            # Store device history
            if not hasattr(self, 'device_history'):
                self.device_history = defaultdict(list)
            
            user_devices = self.device_history[user_id]
            user_devices.append({
                'timestamp': current_time,
                'device_id': device_id,
                'ip_address': transaction.ip_address
            })
            
            # Clean old device usage (keep last 7 days)
            while user_devices and (current_time - user_devices[0]['timestamp']).total_seconds() > 604800:
                user_devices.pop(0)
            
            matches = []
            
            # Multiple devices in short time
            unique_devices = set([d['device_id'] for d in user_devices[-10:]])
            if len(unique_devices) >= 5:
                recent_device_changes = 0
                prev_device = None
                
                for device_info in reversed(user_devices[-10:]):
                    if prev_device and device_info['device_id'] != prev_device:
                        recent_device_changes += 1
                    prev_device = device_info['device_id']
                
                if recent_device_changes >= 3:
                    matches.append({
                        'pattern': 'multiple_devices',
                        'confidence': min(1.0, recent_device_changes / 5.0),
                        'count': recent_device_changes,
                        'first_seen': user_devices[-10]['timestamp'],
                        'last_seen': current_time
                    })
            
            # New device for user
            if len(user_devices) >= 2:
                recent_devices = [d['device_id'] for d in user_devices[-5:]]
                if device_id not in recent_devices[:-1]:  # Not in previous transactions
                    matches.append({
                        'pattern': 'new_device',
                        'confidence': 0.6,
                        'count': 1,
                        'first_seen': current_time,
                        'last_seen': current_time
                    })
            
            return {'matches': matches}
        
        return detect
    
    def detect_amount_pattern(self) -> callable:
        """Detect amount-based patterns"""
        def detect(transaction: TransactionEvent) -> Dict[str, Any]:
            user_id = transaction.user_id
            current_time = transaction.timestamp
            amount = transaction.amount
            
            # Store amount history
            if not hasattr(self, 'amount_history'):
                self.amount_history = defaultdict(list)
            
            user_amounts = self.amount_history[user_id]
            user_amounts.append({
                'timestamp': current_time,
                'amount': amount
            })
            
            # Clean old amounts (keep last 30 days)
            while user_amounts and (current_time - user_amounts[0]['timestamp']).total_seconds() > 2592000:
                user_amounts.pop(0)
            
            matches = []
            
            if len(user_amounts) >= 5:
                amounts = [a['amount'] for a in user_amounts[-20:]]  # Last 20 transactions
                
                # Just below limit transactions (potential structuring)
                if 9000 <= amount <= 9999:
                    matches.append({
                        'pattern': 'just_below_limit',
                        'confidence': 0.8,
                        'count': 1,
                        'first_seen': current_time,
                        'last_seen': current_time
                    })
                
                # Gradual increase in amount (testing)
                if len(amounts) >= 5:
                    recent_amounts = amounts[-5:]
                    if all(recent_amounts[i] <= recent_amounts[i+1] for i in range(len(recent_amounts)-1)):
                        # Check if amounts are increasing progressively
                        increases = [recent_amounts[i+1] - recent_amounts[i] for i in range(len(recent_amounts)-1)]
                        if all(0 < inc < 100 for inc in increases):  # Small consistent increases
                            matches.append({
                                'pattern': 'gradual_increase',
                                'confidence': 0.7,
                                'count': len(recent_amounts),
                                'first_seen': current_time - timedelta(minutes=30),
                                'last_seen': current_time
                            })
            
            return {'matches': matches}
        
        return detect


class TransactionMonitor:
    """Real-time transaction monitoring system"""
    
    def __init__(self):
        self.config = get_monitoring_config()
        self.redis_client = None
        self.kafka_producer = None
        self.kafka_consumer = None
        self.pattern_detector = PatternDetector(self.config.PATTERN_DETECTION_MIN_OCCURRENCES)
        self.is_running = False
        self.statistics = defaultdict(int)
        
        # Initialize pattern detection
        self._initialize_patterns()
    
    def _initialize_patterns(self) -> None:
        """Initialize pattern detection functions"""
        self.pattern_detector.register_pattern(
            "velocity_high", "velocity", 
            self.pattern_detector.detect_velocity_pattern(),
            "High frequency transactions"
        )
        
        self.pattern_detector.register_pattern(
            "location_impossible", "location",
            self.pattern_detector.detect_location_pattern(),
            "Impossible travel patterns"
        )
        
        self.pattern_detector.register_pattern(
            "device_multiple", "device",
            self.pattern_detector.detect_device_pattern(),
            "Multiple device usage"
        )
        
        self.pattern_detector.register_pattern(
            "amount_structuring", "amount",
            self.pattern_detector.detect_amount_pattern(),
            "Amount structuring patterns"
        )
        
        logger.info("Pattern detection initialized")
    
    async def initialize_connections(self) -> None:
        """Initialize Redis and Kafka connections"""
        try:
            # Initialize Redis
            self.redis_client = aioredis.from_url(
                "redis://localhost:6379/0",
                encoding="utf-8",
                decode_responses=True
            )
            
            # Initialize Kafka
            self.kafka_producer = KafkaProducer(
                bootstrap_servers=['localhost:9092'],
                value_serializer=lambda x: json.dumps(x).encode('utf-8')
            )
            
            self.kafka_consumer = KafkaConsumer(
                'transactions',
                bootstrap_servers=['localhost:9092'],
                value_deserializer=lambda m: json.loads(m.decode('utf-8')),
                group_id='fraud-monitoring-group'
            )
            
            logger.info("Connections initialized successfully")
            
        except Exception as e:
            logger.error(f"Error initializing connections: {e}")
    
    async def start_monitoring(self) -> None:
        """Start real-time transaction monitoring"""
        self.is_running = True
        logger.info("Starting transaction monitoring...")
        
        try:
            await self.initialize_connections()
            
            # Start monitoring tasks
            tasks = [
                asyncio.create_task(self._monitor_transactions()),
                asyncio.create_task(self._monitor_patterns()),
                asyncio.create_task(self._monitor_statistics()),
                asyncio.create_task(self._cleanup_expired_data())
            ]
            
            await asyncio.gather(*tasks)
            
        except Exception as e:
            logger.error(f"Error in monitoring: {e}")
            self.is_running = False
    
    async def stop_monitoring(self) -> None:
        """Stop transaction monitoring"""
        self.is_running = False
        logger.info("Stopping transaction monitoring...")
        
        if self.kafka_consumer:
            self.kafka_consumer.close()
        
        if self.kafka_producer:
            self.kafka_producer.close()
        
        if self.redis_client:
            await self.redis_client.close()
    
    async def _monitor_transactions(self) -> None:
        """Monitor incoming transactions"""
        while self.is_running:
            try:
                for message in self.kafka_consumer:
                    if not self.is_running:
                        break
                    
                    transaction_data = message.value
                    await self._process_transaction(transaction_data)
                    
            except Exception as e:
                logger.error(f"Error monitoring transactions: {e}")
                await asyncio.sleep(1)
    
    async def _monitor_patterns(self) -> None:
        """Monitor and analyze patterns periodically"""
        while self.is_running:
            try:
                # Analyze pattern statistics
                for pattern_id, pattern_info in self.pattern_detector.patterns.items():
                    if pattern_info['matches']:
                        self.statistics[f'pattern_{pattern_id}'] += len(pattern_info['matches'])
                
                await asyncio.sleep(self.config.MONITORING_INTERVAL)
                
            except Exception as e:
                logger.error(f"Error monitoring patterns: {e}")
                await asyncio.sleep(5)
    
    async def _monitor_statistics(self) -> None:
        """Monitor and report statistics"""
        while self.is_running:
            try:
                # Log statistics every minute
                logger.info(f"Monitor statistics: {dict(self.statistics)}")
                
                # Store statistics in Redis
                if self.redis_client:
                    for key, value in self.statistics.items():
                        await self.redis_client.setex(
                            f"stats:{key}",
                            3600,  # 1 hour expiration
                            value
                        )
                
                self.statistics.clear()
                
                await asyncio.sleep(60)  # Report every minute
                
            except Exception as e:
                logger.error(f"Error monitoring statistics: {e}")
                await asyncio.sleep(30)
    
    async def _cleanup_expired_data(self) -> None:
        """Cleanup expired transaction data"""
        while self.is_running:
            try:
                # Clean up old pattern matches (older than 24 hours)
                current_time = datetime.now()
                cutoff_time = current_time - timedelta(hours=24)
                
                for pattern_id, history in self.pattern_detector.pattern_history.items():
                    # Remove old entries
                    self.pattern_detector.pattern_history[pattern_id] = [
                        entry for entry in history 
                        if entry['timestamp'] > cutoff_time
                    ]
                
                logger.info("Cleaned up expired data")
                
                await asyncio.sleep(3600)  # Run every hour
                
            except Exception as e:
                logger.error(f"Error cleaning up data: {e}")
                await asyncio.sleep(1800)  # Retry in 30 minutes
    
    async def _process_transaction(self, transaction_data: Dict[str, Any]) -> None:
        """Process a single transaction"""
        try:
            # Convert to TransactionEvent
            transaction = TransactionEvent(
                transaction_id=transaction_data['transaction_id'],
                user_id=transaction_data['user_id'],
                amount=transaction_data['amount'],
                currency=transaction_data['currency'],
                timestamp=datetime.fromisoformat(transaction_data['timestamp']),
                status=TransactionStatus(transaction_data['status']),
                ip_address=transaction_data['ip_address'],
                device_id=transaction_data['device_id'],
                location=tuple(transaction_data['location']),
                merchant_id=transaction_data['merchant_id'],
                payment_method=transaction_data['payment_method'],
                metadata=transaction_data.get('metadata', {})
            )
            
            # Analyze for patterns
            pattern_matches = self.pattern_detector.analyze_transaction(transaction)
            
            # Store transaction in Redis for real-time access
            await self._store_transaction(transaction)
            
            # Handle pattern matches
            if pattern_matches:
                await self._handle_pattern_matches(transaction, pattern_matches)
            
            # Update statistics
            self.statistics['total_transactions'] += 1
            
            if transaction.status in [TransactionStatus.FLAGGED, TransactionStatus.BLOCKED]:
                self.statistics['flagged_transactions'] += 1
            
            # Publish monitoring events
            await self._publish_monitoring_event({
                'type': 'transaction_processed',
                'transaction_id': transaction.transaction_id,
                'user_id': transaction.user_id,
                'patterns_detected': len(pattern_matches),
                'timestamp': datetime.now().isoformat()
            })
            
        except Exception as e:
            logger.error(f"Error processing transaction: {e}")
    
    async def _store_transaction(self, transaction: TransactionEvent) -> None:
        """Store transaction in Redis"""
        if not self.redis_client:
            return
        
        try:
            # Store transaction data
            transaction_key = f"transaction:{transaction.transaction_id}"
            await self.redis_client.setex(
                transaction_key,
                86400,  # 24 hours
                json.dumps(asdict(transaction), default=str)
            )
            
            # Store user transaction history
            user_key = f"user:{transaction.user_id}:transactions"
            await self.redis_client.lpush(
                user_key,
                transaction.transaction_id
            )
            
            # Trim list to last 1000 transactions
            await self.redis_client.ltrim(user_key, 0, 999)
            await self.redis_client.expire(user_key, 86400)  # 24 hours
            
        except Exception as e:
            logger.error(f"Error storing transaction: {e}")
    
    async def _handle_pattern_matches(self, transaction: TransactionEvent, 
                                    matches: List[PatternMatch]) -> None:
        """Handle detected pattern matches"""
        try:
            high_confidence_matches = [m for m in matches if m.confidence >= 0.8]
            
            if high_confidence_matches:
                # Mark transaction as flagged
                await self._flag_transaction(transaction, high_confidence_matches)
                
                # Send alerts
                await self._send_pattern_alerts(transaction, high_confidence_matches)
            
            # Store pattern matches
            for match in matches:
                pattern_key = f"pattern:{match.pattern_id}:transactions"
                await self.redis_client.lpush(
                    pattern_key,
                    transaction.transaction_id
                )
                await self.redis_client.expire(pattern_key, 86400)  # 24 hours
            
        except Exception as e:
            logger.error(f"Error handling pattern matches: {e}")
    
    async def _flag_transaction(self, transaction: TransactionEvent, 
                              matches: List[PatternMatch]) -> None:
        """Flag a transaction based on pattern matches"""
        try:
            # Update transaction status
            transaction.status = TransactionStatus.FLAGGED
            
            # Store flagging reason
            flag_key = f"flag:{transaction.transaction_id}"
            flag_data = {
                'reason': 'pattern_detection',
                'patterns': [asdict(match) for match in matches],
                'timestamp': datetime.now().isoformat()
            }
            
            await self.redis_client.setex(
                flag_key,
                604800,  # 7 days
                json.dumps(flag_data)
            )
            
            logger.warning(f"Transaction {transaction.transaction_id} flagged for patterns: "
                         f"{[m.pattern_id for m in matches]}")
            
        except Exception as e:
            logger.error(f"Error flagging transaction: {e}")
    
    async def _send_pattern_alerts(self, transaction: TransactionEvent, 
                                 matches: List[PatternMatch]) -> None:
        """Send alerts for pattern matches"""
        try:
            alert_data = {
                'type': 'fraud_pattern_detected',
                'transaction_id': transaction.transaction_id,
                'user_id': transaction.user_id,
                'amount': transaction.amount,
                'patterns': [asdict(match) for match in matches],
                'timestamp': datetime.now().isoformat(),
                'severity': 'high'
            }
            
            await self._publish_alert(alert_data)
            
        except Exception as e:
            logger.error(f"Error sending pattern alerts: {e}")
    
    async def _publish_monitoring_event(self, event_data: Dict[str, Any]) -> None:
        """Publish monitoring event to Kafka"""
        try:
            if self.kafka_producer:
                self.kafka_producer.send('fraud-monitoring', event_data)
                self.kafka_producer.flush()
                
        except Exception as e:
            logger.error(f"Error publishing monitoring event: {e}")
    
    async def _publish_alert(self, alert_data: Dict[str, Any]) -> None:
        """Publish alert to Kafka"""
        try:
            if self.kafka_producer:
                self.kafka_producer.send('fraud-alerts', alert_data)
                self.kafka_producer.flush()
                
        except Exception as e:
            logger.error(f"Error publishing alert: {e}")
    
    def get_monitoring_stats(self) -> Dict[str, Any]:
        """Get current monitoring statistics"""
        return {
            'is_running': self.is_running,
            'active_patterns': len(self.pattern_detector.patterns),
            'statistics': dict(self.statistics),
            'patterns_registered': list(self.pattern_detector.patterns.keys())
        }
    
    def get_user_transaction_history(self, user_id: str, limit: int = 100) -> List[Dict[str, Any]]:
        """Get user transaction history"""
        if not self.redis_client:
            return []
        
        try:
            transaction_ids = self.redis_client.lrange(f"user:{user_id}:transactions", 0, limit-1)
            
            transactions = []
            for transaction_id in transaction_ids:
                transaction_data = self.redis_client.get(f"transaction:{transaction_id}")
                if transaction_data:
                    transactions.append(json.loads(transaction_data))
            
            return transactions
            
        except Exception as e:
            logger.error(f"Error getting user transaction history: {e}")
            return []
    
    def get_pattern_statistics(self) -> Dict[str, Any]:
        """Get pattern detection statistics"""
        stats = {}
        
        for pattern_id, history in self.pattern_detector.pattern_history.items():
            stats[pattern_id] = {
                'total_matches': len(history),
                'recent_matches': len([h for h in history if 
                                     (datetime.now() - h['timestamp']).total_seconds() < 3600]),
                'average_confidence': np.mean([h['confidence'] for h in history]) if history else 0
            }
        
        return stats


# Example usage and testing
if __name__ == "__main__":
    async def test_monitoring():
        """Test the transaction monitoring system"""
        monitor = TransactionMonitor()
        
        # Create sample transaction
        sample_transaction = TransactionEvent(
            transaction_id="tx_001",
            user_id="user_123",
            amount=1500.0,
            currency="USD",
            timestamp=datetime.now(),
            status=TransactionStatus.PENDING,
            ip_address="192.168.1.1",
            device_id="device_abc",
            location=(37.7749, -122.4194),  # San Francisco
            merchant_id="merchant_001",
            payment_method="credit_card",
            metadata={'source': 'web'}
        )
        
        # Test pattern detection
        matches = monitor.pattern_detector.analyze_transaction(sample_transaction)
        print(f"Pattern matches: {len(matches)}")
        
        for match in matches:
            print(f"  - {match.pattern_id}: {match.confidence:.2f}")
    
    # Run test
    # asyncio.run(test_monitoring())