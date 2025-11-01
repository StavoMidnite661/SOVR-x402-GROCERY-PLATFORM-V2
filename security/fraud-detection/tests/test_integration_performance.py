"""
Integration tests for end-to-end fraud detection workflow and performance benchmarks.
"""
import pytest
from unittest.mock import Mock, patch, AsyncMock
from datetime import datetime, timedelta
import asyncio
import json
import time
import statistics
import random

from fraud_detection_service import FraudDetectionService


class TestEndToEndIntegration:
    """Integration tests for complete fraud detection workflow."""
    
    @pytest.mark.integration
    @pytest.mark.slow
    def test_complete_transaction_analysis_workflow(self, test_config, realistic_transaction_data, mock_redis, mock_kafka_producer):
        """Test complete transaction analysis from ingestion to decision."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            
            # Initialize the fraud detection service
            service = FraudDetectionService()
            service.config = test_config
            
            # Use a suspicious transaction
            suspicious_transaction = {
                "transaction_id": "tx_suspicious_e2e",
                "user_id": "user_suspicious_1",
                "merchant_id": "merchant_123",
                "amount": 5000.0,  # High amount
                "currency": "USD",
                "timestamp": datetime.now(),
                "ip_address": "203.0.113.1",  # Suspicious IP
                "device_fingerprint": "device_suspicious",
                "location": {
                    "country": "CN",  # International
                    "city": "Beijing",
                    "latitude": 39.9042,
                    "longitude": 116.4074
                },
                "payment_method": "credit_card",
                "card_last_four": "1234",
                "user_agent": "Mozilla/5.0 (Linux; Android 10)"
            }
            
            # Mock the analysis components
            mock_redis.get.return_value = None
            mock_redis.set.return_value = True
            mock_redis.zadd.return_value = 1
            mock_redis.hset.return_value = 1
            
            # Analyze the transaction
            result = asyncio.run(service.analyze_transaction(suspicious_transaction))
            
            # Verify complete analysis
            assert "transaction_id" in result
            assert "fraud_score" in result
            assert "risk_assessment" in result
            assert "ml_analysis" in result
            assert "behavioral_analysis" in result
            assert "geographic_analysis" in result
            assert "device_analysis" in result
            assert "velocity_analysis" in result
            assert "list_checks" in result
            assert "gateway_analysis" in result
            assert "final_decision" in result
            assert "recommendations" in result
            
            # Should detect high risk due to multiple factors
            assert result["fraud_score"] > 0.7
            assert result["final_decision"]["action"] in ["BLOCK", "REVIEW"]
    
    @pytest.mark.integration
    @pytest.mark.slow
    def test_real_time_transaction_streaming(self, test_config, mock_redis, mock_kafka_producer):
        """Test real-time transaction streaming and processing."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer), \
             patch('kafka.KafkaConsumer'):
            
            service = FraudDetectionService()
            service.config = test_config
            
            # Generate stream of transactions
            transaction_stream = []
            for i in range(20):
                is_suspicious = i % 5 == 0  # Every 5th transaction is suspicious
                
                transaction = {
                    "transaction_id": f"tx_stream_{i}",
                    "user_id": f"user_{i % 10}",
                    "merchant_id": f"merchant_{i % 5}",
                    "amount": 1000.0 if is_suspicious else random.uniform(50, 300),
                    "currency": "USD",
                    "timestamp": datetime.now() - timedelta(minutes=i),
                    "ip_address": "203.0.113.1" if is_suspicious else f"192.168.1.{i % 255}",
                    "device_fingerprint": f"device_{i}",
                    "location": {
                        "country": "CN" if is_suspicious else "US",
                        "city": "Beijing" if is_suspicious else "New York"
                    } if is_suspicious else {
                        "country": "US",
                        "city": "New York"
                    },
                    "payment_method": "credit_card",
                    "card_last_four": f"{random.randint(1000, 9999)}"
                }
                transaction_stream.append(transaction)
            
            # Mock Redis operations
            mock_redis.get.return_value = None
            mock_redis.set.return_value = True
            mock_redis.zadd.return_value = 1
            mock_redis.hset.return_value = 1
            mock_redis.zcard.return_value = 2  # Recent transaction count
            mock_redis.zrange.return_value = [f"tx_{j}".encode() for j in range(2)]
            mock_redis.get.side_effect = lambda key: json.dumps({"total_amount": 500.0}) if "velocity" in key else None
            
            # Process streaming transactions
            start_time = time.time()
            results = asyncio.run(service.process_transaction_stream(transaction_stream))
            processing_time = time.time() - start_time
            
            # Verify results
            assert len(results) == 20
            assert processing_time < 10.0  # Should process 20 tx in <10s
            
            # Verify suspicious transactions are detected
            suspicious_count = sum(1 for r in results if r["fraud_score"] > 0.7)
            assert suspicious_count >= 3  # At least 3 out of 4 suspicious should be caught
    
    @pytest.mark.integration
    @pytest.mark.slow
    def test_user_behavioral_profiling_workflow(self, test_config, mock_redis, mock_kafka_producer):
        """Test user behavioral profiling and anomaly detection workflow."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            
            service = FraudDetectionService()
            service.config = test_config
            
            # Create user profile with normal behavior
            normal_transactions = []
            for i in range(50):  # 50 normal transactions
                transaction = {
                    "transaction_id": f"tx_normal_{i}",
                    "user_id": "user_normal_profile",
                    "amount": random.uniform(50, 200),  # Normal amounts
                    "timestamp": datetime.now() - timedelta(days=i//2),  # Over ~25 days
                    "location": {"country": "US", "city": "New York"},  # Consistent location
                    "device_fingerprint": "device_normal"  # Consistent device
                }
                normal_transactions.append(transaction)
            
            # Update user profile
            asyncio.run(service.update_user_behavioral_profile("user_normal_profile", normal_transactions))
            
            # Now create suspicious transactions
            suspicious_transactions = [
                {
                    "transaction_id": "tx_suspicious_1",
                    "user_id": "user_normal_profile",
                    "amount": 3000.0,  # Much higher than normal
                    "timestamp": datetime.now(),
                    "location": {"country": "CN", "city": "Beijing"},  # Different country
                    "device_fingerprint": "device_suspicious"  # New device
                },
                {
                    "transaction_id": "tx_suspicious_2",
                    "user_id": "user_normal_profile",
                    "amount": 2500.0,  # High amount
                    "timestamp": datetime.now() - timedelta(minutes=30),
                    "location": {"country": "CN", "city": "Shanghai"},  # Different Chinese city
                    "device_fingerprint": "device_suspicious"
                }
            ]
            
            # Mock user profile data
            mock_redis.hgetall.return_value = {
                "average_amount": "125.0",
                "transaction_frequency": "2.0",
                "typical_locations": json.dumps(["US"]),
                "typical_devices": json.dumps(["device_normal"]),
                "behavioral_score": "80.0"
            }
            mock_redis.get.return_value = json.dumps({"transactions": normal_transactions[-10:]})
            
            # Analyze suspicious transactions
            behavioral_analysis_1 = asyncio.run(service.analyze_behavioral_anomaly("user_normal_profile", suspicious_transactions[0]))
            behavioral_analysis_2 = asyncio.run(service.analyze_behavioral_anomaly("user_normal_profile", suspicious_transactions[1]))
            
            # Verify anomaly detection
            assert behavioral_analysis_1["is_anomalous"] is True
            assert behavioral_analysis_1["anomaly_type"] in ["AMOUNT_PATTERN", "LOCATION_CHANGE", "DEVICE_CHANGE"]
            assert behavioral_analysis_1["confidence"] > 0.7
            
            assert behavioral_analysis_2["is_anomalous"] is True
            assert behavioral_analysis_2["anomaly_type"] in ["LOCATION_CHANGE", "DEVICE_CHANGE"]
    
    @pytest.mark.integration
    @pytest.mark.slow
    def test_cross_component_data_consistency(self, test_config, mock_redis, mock_kafka_producer):
        """Test data consistency across all fraud detection components."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            
            service = FraudDetectionService()
            service.config = test_config
            
            # Test transaction
            test_transaction = {
                "transaction_id": "tx_consistency_test",
                "user_id": "user_consistency_1",
                "merchant_id": "merchant_1",
                "amount": 1500.0,
                "currency": "USD",
                "timestamp": datetime.now(),
                "ip_address": "192.168.1.100",
                "device_fingerprint": "device_test",
                "location": {"country": "US", "city": "New York"},
                "payment_method": "credit_card",
                "card_last_four": "1234"
            }
            
            # Mock all Redis operations
            mock_redis.get.return_value = None
            mock_redis.set.return_value = True
            mock_redis.hset.return_value = 1
            mock_redis.zadd.return_value = 1
            mock_redis.hgetall.return_value = {
                "fraud_reports": "0",
                "account_created": str(int((datetime.now() - timedelta(days=100)).timestamp())),
                "average_amount": "200.0"
            }
            mock_redis.get.side_effect = lambda key: json.dumps({
                "transactions": [{"amount": 150.0, "timestamp": datetime.now() - timedelta(hours=2)}]
            }) if "velocity" in key else None
            
            # Get complete analysis
            result = asyncio.run(service.analyze_transaction(test_transaction))
            
            # Verify consistency across components
            assert "fraud_score" in result
            assert "risk_assessment" in result
            assert "ml_analysis" in result
            assert "behavioral_analysis" in result
            assert "geographic_analysis" in result
            assert "device_analysis" in result
            assert "velocity_analysis" in result
            assert "list_checks" in result
            assert "gateway_analysis" in result
            
            # Verify component scores are consistent with overall fraud score
            ml_score = result["ml_analysis"]["ensemble_score"]
            risk_score = result["risk_assessment"]["overall_score"]
            
            # Scores should be reasonably aligned (within 0.3)
            assert abs(ml_score - result["fraud_score"]) < 0.3
            assert abs(risk_score - result["fraud_score"]) < 0.3
    
    @pytest.mark.integration
    def test_error_handling_and_recovery(self, test_config, mock_redis, mock_kafka_producer):
        """Test system behavior under various error conditions."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            
            service = FraudDetectionService()
            service.config = test_config
            
            test_transaction = {
                "transaction_id": "tx_error_test",
                "user_id": "user_error_1",
                "amount": 100.0,
                "timestamp": datetime.now()
            }
            
            # Test with Redis connection error
            mock_redis.get.side_effect = Exception("Redis connection error")
            mock_redis.set.side_effect = Exception("Redis connection error")
            
            # Should still return result with reduced confidence
            result = asyncio.run(service.analyze_transaction(test_transaction))
            assert result is not None
            assert "fraud_score" in result
            assert result["confidence"] < 1.0  # Reduced confidence due to errors
            
            # Test with missing transaction fields
            incomplete_transaction = {
                "transaction_id": "tx_incomplete",
                "user_id": "user_incomplete"
                # Missing amount, timestamp, etc.
            }
            
            result2 = asyncio.run(service.analyze_transaction(incomplete_transaction))
            assert result2 is not None
            assert "fraud_score" in result2
            assert result2["fraud_score"] >= 0.0  # Should handle gracefully


class TestPerformanceBenchmarks:
    """Performance benchmarks for real-time fraud detection."""
    
    @pytest.mark.performance
    @pytest.mark.slow
    def test_single_transaction_processing_latency(self, test_config, mock_redis, mock_kafka_producer, performance_monitor):
        """Test single transaction processing latency."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            
            service = FraudDetectionService()
            service.config = test_config
            
            test_transaction = {
                "transaction_id": "tx_latency_test",
                "user_id": "user_latency_1",
                "amount": 100.0,
                "timestamp": datetime.now(),
                "ip_address": "192.168.1.100",
                "device_fingerprint": "device_latency"
            }
            
            # Mock Redis operations
            mock_redis.get.return_value = None
            mock_redis.set.return_value = True
            mock_redis.hset.return_value = 1
            mock_redis.zadd.return_value = 1
            
            # Measure processing time
            processing_times = []
            for _ in range(10):  # 10 measurements
                performance_monitor["start_timer"]()
                asyncio.run(service.analyze_transaction(test_transaction))
                processing_time = performance_monitor["end_timer"]()
                processing_times.append(processing_time)
            
            avg_latency = statistics.mean(processing_times)
            max_latency = max(processing_times)
            p95_latency = statistics.quantiles(processing_times, n=20)[18]  # 95th percentile
            
            # Performance assertions
            assert avg_latency < 1.0  # Average should be < 1 second
            assert max_latency < 2.0  # Max should be < 2 seconds
            assert p95_latency < 1.5  # 95th percentile should be < 1.5 seconds
    
    @pytest.mark.performance
    @pytest.mark.slow
    def test_batch_processing_throughput(self, test_config, mock_redis, mock_kafka_producer, performance_monitor):
        """Test batch processing throughput."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            
            service = FraudDetectionService()
            service.config = test_config
            
            # Generate batch of transactions
            batch_size = 100
            transaction_batch = []
            for i in range(batch_size):
                transaction = {
                    "transaction_id": f"tx_batch_{i}",
                    "user_id": f"user_batch_{i % 20}",  # 20 unique users
                    "amount": random.uniform(50, 500),
                    "timestamp": datetime.now() - timedelta(minutes=i),
                    "ip_address": f"192.168.1.{i % 255}",
                    "device_fingerprint": f"device_batch_{i % 10}"  # 10 devices
                }
                transaction_batch.append(transaction)
            
            # Mock consistent Redis responses
            mock_redis.get.return_value = None
            mock_redis.set.return_value = True
            mock_redis.hset.return_value = 1
            mock_redis.zadd.return_value = 1
            mock_redis.zcard.return_value = 3
            mock_redis.zrange.return_value = [b"tx1", b"tx2", b"tx3"]
            
            # Measure batch processing time
            performance_monitor["start_timer"]()
            results = asyncio.run(service.analyze_transaction_batch(transaction_batch))
            total_time = performance_monitor["end_timer"]()
            performance_monitor["calculate_throughput"](batch_size)
            
            # Performance assertions
            assert len(results) == batch_size
            assert total_time < 30.0  # Should process 100 tx in <30 seconds
            assert performance_monitor["throughput"] > 3.0  # Should be >3 tx/second
    
    @pytest.mark.performance
    @pytest.mark.slow
    def test_concurrent_transaction_processing(self, test_config, mock_redis, mock_kafka_producer, performance_monitor):
        """Test concurrent transaction processing."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            
            service = FraudDetectionService()
            service.config = test_config
            
            # Generate concurrent transaction stream
            concurrent_transactions = []
            for i in range(50):
                transaction = {
                    "transaction_id": f"tx_concurrent_{i}",
                    "user_id": f"user_concurrent_{i % 15}",
                    "amount": random.uniform(50, 300),
                    "timestamp": datetime.now() - timedelta(minutes=i),
                    "ip_address": f"10.0.{i % 255}.{i % 255}",
                    "device_fingerprint": f"device_concurrent_{i % 8}"
                }
                concurrent_transactions.append(transaction)
            
            # Mock Redis operations
            mock_redis.get.return_value = None
            mock_redis.set.return_value = True
            mock_redis.hset.return_value = 1
            mock_redis.zadd.return_value = 1
            mock_redis.zcard.return_value = 2
            mock_redis.zrange.return_value = [b"tx1", b"tx2"]
            
            async def process_single_transaction(transaction):
                """Process a single transaction asynchronously."""
                return await service.analyze_transaction(transaction)
            
            # Process transactions concurrently
            performance_monitor["start_timer"]()
            
            tasks = [process_single_transaction(tx) for tx in concurrent_transactions]
            results = await asyncio.gather(*tasks)
            
            total_time = performance_monitor["end_timer"]()
            performance_monitor["calculate_throughput"](len(concurrent_transactions))
            
            # Verify all transactions were processed
            assert len(results) == len(concurrent_transactions)
            assert total_time < 20.0  # Should process 50 concurrent tx in <20 seconds
            assert performance_monitor["throughput"] > 2.5  # Should be >2.5 tx/second
    
    @pytest.mark.performance
    @pytest.mark.slow
    def test_real_time_streaming_performance(self, test_config, mock_redis, mock_kafka_producer, performance_monitor):
        """Test real-time streaming transaction performance."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer), \
             patch('kafka.KafkaConsumer'):
            
            service = FraudDetectionService()
            service.config = test_config
            
            # Simulate continuous transaction stream
            stream_duration_seconds = 30  # 30 second test
            target_tps = 10  # Target 10 transactions per second
            total_transactions = stream_duration_seconds * target_tps
            
            # Generate transaction stream
            transaction_stream = []
            for i in range(total_transactions):
                transaction = {
                    "transaction_id": f"tx_stream_{i}",
                    "user_id": f"user_stream_{i % 25}",
                    "amount": random.uniform(50, 200),
                    "timestamp": datetime.now() - timedelta(seconds=i),
                    "ip_address": f"172.16.{i % 255}.{i % 255}",
                    "device_fingerprint": f"device_stream_{i % 12}"
                }
                transaction_stream.append(transaction)
            
            # Mock Redis operations
            mock_redis.get.return_value = None
            mock_redis.set.return_value = True
            mock_redis.hset.return_value = 1
            mock_redis.zadd.return_value = 1
            mock_redis.zcard.return_value = 5
            mock_redis.zrange.return_value = [f"tx_{j}".encode() for j in range(5)]
            
            # Process streaming transactions
            start_time = time.time()
            results = asyncio.run(service.process_transaction_stream(transaction_stream))
            processing_time = time.time() - start_time
            
            achieved_tps = len(results) / processing_time
            actual_stream_duration = len(transaction_stream) / target_tps  # Expected duration based on target TPS
            
            # Performance assertions
            assert len(results) == total_transactions
            assert processing_time < stream_duration_seconds * 1.5  # Allow some overhead
            assert achieved_tps > target_tps * 0.8  # At least 80% of target TPS
            assert achieved_tps > 8.0  # Absolute minimum of 8 TPS
    
    @pytest.mark.performance
    @pytest.mark.slow
    def test_memory_usage_under_load(self, test_config, mock_redis, mock_kafka_producer, performance_monitor):
        """Test memory usage under high load."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            
            service = FraudDetectionService()
            service.config = test_config
            
            # Generate large number of transactions
            large_batch_size = 200
            large_transaction_batch = []
            for i in range(large_batch_size):
                transaction = {
                    "transaction_id": f"tx_memory_{i}",
                    "user_id": f"user_memory_{i % 50}",
                    "amount": random.uniform(50, 300),
                    "timestamp": datetime.now() - timedelta(minutes=i),
                    "ip_address": f"10.0.{i % 255}.{i % 255}",
                    "device_fingerprint": f"device_memory_{i % 20}",
                    "location": {
                        "country": random.choice(["US", "CA", "CN", "GB"]),
                        "city": random.choice(["New York", "Los Angeles", "Beijing", "London"])
                    },
                    "user_agent": random.choice([
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
                        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
                        "Mozilla/5.0 (Linux; Android 10)"
                    ])
                }
                large_transaction_batch.append(transaction)
            
            # Mock Redis operations
            mock_redis.get.return_value = None
            mock_redis.set.return_value = True
            mock_redis.hset.return_value = 1
            mock_redis.zadd.return_value = 1
            
            import psutil
            import os
            
            process = psutil.Process(os.getpid())
            initial_memory = process.memory_info().rss / 1024 / 1024  # MB
            
            # Process large batch
            start_time = time.time()
            results = asyncio.run(service.analyze_transaction_batch(large_transaction_batch))
            processing_time = time.time() - start_time
            
            peak_memory = process.memory_info().rss / 1024 / 1024  # MB
            memory_increase = peak_memory - initial_memory
            
            # Memory usage assertions
            assert len(results) == large_batch_size
            assert processing_time < 60.0  # Should process 200 tx in <60 seconds
            assert memory_increase < 500  # Memory increase should be <500MB
            assert peak_memory < 1024  # Peak memory should be <1GB
    
    @pytest.mark.performance
    @pytest.mark.slow
    def test_database_query_performance(self, test_config, mock_redis, mock_kafka_producer):
        """Test database query performance for user profiles and historical data."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            
            service = FraudDetectionService()
            service.config = test_config
            
            # Simulate complex user profile data
            user_profile_data = {
                "user_id": "user_perf_test",
                "account_created": datetime.now() - timedelta(days=365),
                "total_transactions": 500,
                "average_amount": 150.0,
                "typical_locations": json.dumps(["US", "CA", "GB"]),
                "typical_devices": json.dumps([f"device_{i}" for i in range(10)]),
                "behavioral_score": 75.0,
                "risk_score": 25.0
            }
            
            # Mock Redis responses with simulated delay
            def slow_get(key):
                time.sleep(0.01)  # Simulate 10ms database delay
                if "user_profile" in key:
                    return json.dumps(user_profile_data)
                elif "velocity" in key:
                    return json.dumps({
                        "transactions_last_hour": 3,
                        "transactions_last_day": 15,
                        "amount_last_hour": 450.0,
                        "amount_last_day": 2250.0
                    })
                return None
            
            mock_redis.get.side_effect = slow_get
            mock_redis.hgetall.return_value = user_profile_data
            
            # Test query performance
            query_times = []
            for _ in range(10):
                start_time = time.time()
                asyncio.run(service.get_user_profile_data("user_perf_test"))
                query_time = time.time() - start_time
                query_times.append(query_time)
            
            avg_query_time = statistics.mean(query_times)
            max_query_time = max(query_times)
            
            # Database performance assertions
            assert avg_query_time < 0.5  # Average query should be <500ms
            assert max_query_time < 1.0  # Max query should be <1 second
    
    @pytest.mark.performance
    @pytest.mark.slow
    def test_ml_model_prediction_performance(self, test_config, mock_redis, mock_kafka_producer):
        """Test ML model prediction performance."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            
            service = FraudDetectionService()
            service.config = test_config
            
            # Generate features for ML prediction
            feature_sets = []
            for i in range(50):
                features = [
                    random.uniform(50, 1000),    # amount
                    random.randint(0, 23),      # hour
                    random.randint(0, 6),       # day_of_week
                    random.uniform(0, 1),       # risk_score
                    random.uniform(0, 1),       # velocity_score
                    random.uniform(0, 1),       # behavioral_score
                    random.uniform(0, 1),       # location_score
                    random.uniform(0, 1),       # device_score
                    random.uniform(0, 1),       # merchant_score
                    random.uniform(0, 1)        # payment_score
                ]
                feature_sets.append(features)
            
            # Measure ML prediction performance
            prediction_times = []
            for features in feature_sets:
                start_time = time.time()
                
                # Mock ML model predictions
                with patch.object(service.ml_system.isolation_detector, 'predict', return_value=(False, 0.3)), \
                     patch.object(service.ml_system.neural_detector, 'predict', return_value=(False, 0.4)):
                    
                    result = service.ml_system.detect_fraud_batch([{"features": features}])
                    prediction_time = time.time() - start_time
                    prediction_times.append(prediction_time)
            
            avg_prediction_time = statistics.mean(prediction_times)
            max_prediction_time = max(prediction_times)
            
            # ML performance assertions
            assert avg_prediction_time < 0.1  # Average prediction should be <100ms
            assert max_prediction_time < 0.2  # Max prediction should be <200ms
    
    @pytest.mark.performance
    @pytest.mark.slow
    def test_system_scalability_limit(self, test_config, mock_redis, mock_kafka_producer, performance_monitor):
        """Test system scalability limits."""
        with patch('redis.Redis', return_value=mock_redis), \
             patch('kafka.KafkaProducer', return_value=mock_kafka_producer):
            
            service = FraudDetectionService()
            service.config = test_config
            
            # Test increasing batch sizes to find scalability limits
            batch_sizes = [50, 100, 200, 500]
            performance_results = []
            
            for batch_size in batch_sizes:
                transaction_batch = []
                for i in range(batch_size):
                    transaction = {
                        "transaction_id": f"tx_scale_{batch_size}_{i}",
                        "user_id": f"user_scale_{i % (batch_size // 10)}",
                        "amount": random.uniform(50, 200),
                        "timestamp": datetime.now() - timedelta(minutes=i),
                        "ip_address": f"192.168.{i % 255}.{i % 255}",
                        "device_fingerprint": f"device_scale_{i % 20}"
                    }
                    transaction_batch.append(transaction)
                
                # Mock Redis operations
                mock_redis.get.return_value = None
                mock_redis.set.return_value = True
                mock_redis.hset.return_value = 1
                mock_redis.zadd.return_value = 1
                mock_redis.zcard.return_value = 3
                mock_redis.zrange.return_value = [b"tx1", b"tx2", b"tx3"]
                
                # Measure processing time
                performance_monitor["start_timer"]()
                results = asyncio.run(service.analyze_transaction_batch(transaction_batch))
                processing_time = performance_monitor["end_timer"]()
                performance_monitor["calculate_throughput"](batch_size)
                
                throughput = performance_monitor["throughput"]
                
                performance_results.append({
                    "batch_size": batch_size,
                    "processing_time": processing_time,
                    "throughput": throughput,
                    "success_rate": len(results) / batch_size
                })
            
            # Scalability assertions
            for result in performance_results:
                assert result["success_rate"] == 1.0  # All transactions should succeed
                assert result["throughput"] > 1.0  # Minimum 1 tx/second
            
            # Verify throughput doesn't degrade severely with batch size
            early_throughput = performance_results[0]["throughput"]
            later_throughput = performance_results[-1]["throughput"]
            throughput_ratio = later_throughput / early_throughput
            
            assert throughput_ratio > 0.5  # Throughput should not drop below 50%