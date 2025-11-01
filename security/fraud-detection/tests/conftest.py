"""
Common test fixtures and configuration for fraud detection system tests.
"""
import asyncio
import pytest
import json
import redis
import time
from datetime import datetime, timedelta
from unittest.mock import Mock, AsyncMock, patch
from typing import Dict, List, Any
import uuid
import random
from kafka import KafkaConsumer, KafkaProducer
import aiohttp
from aioresponses import aioresponses


# Import all modules to be tested
import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from config.config import FraudDetectionConfig
from ml_models.fraud_detectors import IsolationForestDetector, NeuralNetworkDetector
from monitoring.transaction_monitor import TransactionPattern, RuleEngine
from behavioral.behavioral_analyzer import UserProfile, BehavioralAnalyzer
from risk_scoring.risk_engine import RiskScore, ComprehensiveRiskEngine
from lists.list_manager import ListManager, ListType
from velocity.velocity_checker import VelocityTracker
from geolocation.geo_device_analyzer import DeviceFingerprint
from integration.gateway_integration import UnifiedGatewayIntegration
from alerts.alert_system import AlertManager
from fraud_detection_service import FraudDetectionService


@pytest.fixture
def event_loop():
    """Create an instance of the default event loop for the test session."""
    loop = asyncio.get_event_loop_policy().new_event_loop()
    yield loop
    loop.close()


@pytest.fixture
def test_config():
    """Test configuration with mock external services."""
    config = FraudDetectionConfig()
    config.REDIS_HOST = "localhost"
    config.REDIS_PORT = 6379
    config.REDIS_DB = 1  # Use different DB for tests
    config.KAFKA_BOOTSTRAP_SERVERS = ["localhost:9092"]
    config.EMAIL_SMTP_SERVER = "localhost"
    config.EMAIL_SMTP_PORT = 587
    config.TWILIO_ACCOUNT_SID = "test_sid"
    config.TWILIO_AUTH_TOKEN = "test_token"
    config.SLACK_WEBHOOK_URL = "https://hooks.slack.com/test"
    return config


@pytest.fixture
def mock_redis():
    """Mock Redis client for testing."""
    redis_mock = Mock(spec=redis.Redis)
    redis_mock.get.return_value = None
    redis_mock.set.return_value = True
    redis_mock.exists.return_value = False
    redis_mock.delete.return_value = 1
    redis_mock.incr.return_value = 1
    redis_mock.hgetall.return_value = {}
    redis_mock.hset.return_value = 1
    redis_mock.expire.return_value = True
    redis_mock.zadd.return_value = 1
    redis_mock.zrevrange.return_value = []
    redis_mock.zrem.return_value = 1
    return redis_mock


@pytest.fixture
def mock_kafka_producer():
    """Mock Kafka producer for testing."""
    producer_mock = Mock(spec=KafkaProducer)
    producer_mock.send.return_value = Mock()
    producer_mock.flush.return_value = None
    producer_mock.close.return_value = None
    return producer_mock


@pytest.fixture
def mock_kafka_consumer():
    """Mock Kafka consumer for testing."""
    consumer_mock = Mock(spec=KafkaConsumer)
    consumer_mock.poll.return_value = {}
    consumer_mock.close.return_value = None
    return consumer_mock


@pytest.fixture
def mock_http_session():
    """Mock HTTP session for external API calls."""
    with aioresponses() as m:
        yield m


@pytest.fixture
def realistic_transaction_data():
    """Generate realistic transaction data for testing."""
    transactions = []
    
    # Normal transactions
    for i in range(100):
        transactions.append({
            "transaction_id": str(uuid.uuid4()),
            "user_id": f"user_{random.randint(1, 20)}",
            "merchant_id": f"merchant_{random.randint(1, 50)}",
            "amount": round(random.uniform(5, 500), 2),
            "currency": "USD",
            "timestamp": datetime.now() - timedelta(hours=random.randint(0, 168)),
            "ip_address": f"192.168.{random.randint(1, 255)}.{random.randint(1, 255)}",
            "device_fingerprint": f"device_{random.randint(1, 100)}",
            "location": {
                "country": "US",
                "city": random.choice(["New York", "Los Angeles", "Chicago", "Houston", "Phoenix"]),
                "latitude": round(random.uniform(25.0, 49.0), 6),
                "longitude": round(random.uniform(-125.0, -66.0), 6)
            },
            "payment_method": random.choice(["credit_card", "debit_card", "paypal", "apple_pay"]),
            "card_last_four": f"{random.randint(1000, 9999)}",
            "is_recurring": random.choice([True, False]),
            "channel": random.choice(["web", "mobile", "api"]),
            "status": "completed"
        })
    
    # Suspicious transactions
    for i in range(20):
        transactions.append({
            "transaction_id": str(uuid.uuid4()),
            "user_id": f"user_{random.randint(1, 10)}",
            "merchant_id": f"merchant_{random.randint(1, 20)}",
            "amount": round(random.uniform(1000, 10000), 2),
            "currency": "USD",
            "timestamp": datetime.now() - timedelta(minutes=random.randint(0, 60)),
            "ip_address": random.choice(["192.168.1.100", "10.0.0.1", "172.16.0.1"]),
            "device_fingerprint": f"device_{random.randint(200, 250)}",
            "location": {
                "country": random.choice(["US", "RU", "CN", "NG", "UA"]),
                "city": "Unknown",
                "latitude": round(random.uniform(-90, 90), 6),
                "longitude": round(random.uniform(-180, 180), 6)
            },
            "payment_method": "credit_card",
            "card_last_four": f"{random.randint(1000, 9999)}",
            "is_recurring": False,
            "channel": "web",
            "status": random.choice(["completed", "failed", "declined"])
        })
    
    return transactions


@pytest.fixture
def suspicious_transaction_patterns():
    """Generate suspicious transaction patterns for testing."""
    patterns = []
    
    # High velocity pattern
    patterns.append({
        "pattern_type": "high_velocity",
        "description": "Multiple transactions in short time period",
        "transactions": [
            {
                "transaction_id": str(uuid.uuid4()),
                "user_id": "user_suspicious_1",
                "amount": 500.0,
                "timestamp": datetime.now() - timedelta(minutes=5),
                "ip_address": "192.168.1.100"
            },
            {
                "transaction_id": str(uuid.uuid4()),
                "user_id": "user_suspicious_1",
                "amount": 750.0,
                "timestamp": datetime.now() - timedelta(minutes=3),
                "ip_address": "192.168.1.100"
            },
            {
                "transaction_id": str(uuid.uuid4()),
                "user_id": "user_suspicious_1",
                "amount": 600.0,
                "timestamp": datetime.now() - timedelta(minutes=1),
                "ip_address": "192.168.1.100"
            }
        ]
    })
    
    # Large amount pattern
    patterns.append({
        "pattern_type": "large_amount",
        "description": "Unusually large transaction amount",
        "transactions": [
            {
                "transaction_id": str(uuid.uuid4()),
                "user_id": "user_suspicious_2",
                "amount": 50000.0,
                "timestamp": datetime.now() - timedelta(hours=2),
                "ip_address": "192.168.1.101"
            }
        ]
    })
    
    # International transaction pattern
    patterns.append({
        "pattern_type": "international",
        "description": "Transactions from unusual locations",
        "transactions": [
            {
                "transaction_id": str(uuid.uuid4()),
                "user_id": "user_suspicious_3",
                "amount": 1000.0,
                "timestamp": datetime.now() - timedelta(minutes=30),
                "ip_address": "203.0.113.1",
                "location": {
                    "country": "CN",
                    "city": "Beijing",
                    "latitude": 39.9042,
                    "longitude": 116.4074
                }
            }
        ]
    })
    
    return patterns


@pytest.fixture
def user_profiles():
    """Generate realistic user profiles for testing."""
    profiles = []
    
    for i in range(50):
        profile = UserProfile(
            user_id=f"user_{i+1}",
            account_created=datetime.now() - timedelta(days=random.randint(30, 3650)),
            average_transaction_amount=round(random.uniform(50, 300), 2),
            transaction_frequency_per_day=random.randint(1, 10),
            typical_locations=[
                {
                    "country": "US",
                    "city": random.choice(["New York", "Los Angeles", "Chicago"]),
                    "frequency": random.randint(1, 100)
                }
            ],
            typical_devices=[f"device_{i+1}"],
            typical_payment_methods=random.choice(["credit_card", "debit_card", "paypal"]),
            risk_score=random.randint(10, 90),
            behavioral_score=random.randint(20, 80)
        )
        profiles.append(profile)
    
    return profiles


@pytest.fixture
def fraud_detection_service(test_config, mock_redis, mock_kafka_producer):
    """Create a fraud detection service with mocked dependencies."""
    with patch('redis.Redis', return_value=mock_redis), \
         patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
        service = FraudDetectionService()
        service.config = test_config
        return service


@pytest.fixture
def isolation_forest_detector():
    """Create an Isolation Forest detector with sample training data."""
    detector = IsolationForestDetector()
    
    # Generate training data
    training_data = []
    for i in range(100):
        training_data.append([
            random.uniform(0, 1000),  # amount
            random.randint(0, 23),    # hour
            random.randint(0, 6),     # day_of_week
            random.uniform(0, 1),     # risk_score
            random.uniform(0, 1)      # velocity_score
        ])
    
    detector.train(training_data)
    return detector


@pytest.fixture
def neural_network_detector():
    """Create a Neural Network detector with sample training data."""
    detector = NeuralNetworkDetector(input_dim=10)
    
    # Generate training data
    X_train = []
    y_train = []
    for i in range(1000):
        # Normal transactions (80%)
        if random.random() < 0.8:
            X_train.append([
                random.uniform(10, 500),    # amount
                random.randint(0, 23),      # hour
                random.randint(0, 6),       # day_of_week
                random.uniform(0, 1),       # risk_score
                random.uniform(0, 0.3),     # velocity_score
                random.uniform(0, 0.2),     # behavioral_score
                random.uniform(0, 0.1),     # location_score
                random.uniform(0, 0.3),     # device_score
                random.uniform(0, 0.2),     # merchant_score
                random.uniform(0, 0.1)      # payment_score
            ])
            y_train.append(0)  # Normal
        else:
            X_train.append([
                random.uniform(1000, 10000), # amount
                random.randint(0, 23),       # hour
                random.randint(0, 6),        # day_of_week
                random.uniform(0.5, 1.0),    # risk_score
                random.uniform(0.5, 1.0),    # velocity_score
                random.uniform(0.5, 1.0),    # behavioral_score
                random.uniform(0.5, 1.0),    # location_score
                random.uniform(0.5, 1.0),    # device_score
                random.uniform(0.5, 1.0),    # merchant_score
                random.uniform(0.5, 1.0)     # payment_score
            ])
            y_train.append(1)  # Fraud
    
    detector.train(X_train, y_train)
    return detector


@pytest.fixture
def risk_engine():
    """Create a risk engine for testing."""
    return ComprehensiveRiskEngine()


@pytest.fixture
def velocity_tracker():
    """Create a velocity tracker for testing."""
    return VelocityTracker()


@pytest.fixture
def behavioral_analyzer():
    """Create a behavioral analyzer for testing."""
    return BehavioralAnalyzer()


@pytest.fixture
def list_manager(mock_redis):
    """Create a list manager with mocked Redis."""
    with patch('redis.Redis', return_value=mock_redis):
        return ListManager()


@pytest.fixture
def alert_manager(test_config):
    """Create an alert manager for testing."""
    with patch('smtplib.SMTP'), \
         patch('twilio.rest.Client'), \
         patch('requests.post'):
        return AlertManager()


@pytest.fixture
def performance_monitor():
    """Monitor performance metrics for tests."""
    metrics = {
        "start_time": None,
        "end_time": None,
        "duration": None,
        "throughput": None,
        "memory_usage": []
    }
    
    def start_timer():
        metrics["start_time"] = time.time()
    
    def end_timer():
        metrics["end_time"] = time.time()
        metrics["duration"] = metrics["end_time"] - metrics["start_time"]
        return metrics["duration"]
    
    def record_memory_usage(usage):
        metrics["memory_usage"].append(usage)
    
    def calculate_throughput(items_processed):
        if metrics["duration"]:
            metrics["throughput"] = items_processed / metrics["duration"]
        return metrics["throughput"]
    
    metrics["start_timer"] = start_timer
    metrics["end_timer"] = end_timer
    metrics["record_memory_usage"] = record_memory_usage
    metrics["calculate_throughput"] = calculate_throughput
    
    return metrics


# Custom markers for test categorization
pytestmark = pytest.mark.unit