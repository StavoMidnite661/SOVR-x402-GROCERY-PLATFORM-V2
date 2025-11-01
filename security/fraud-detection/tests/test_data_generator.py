"""
Test data generator for fraud detection system tests.
"""
import json
import random
import uuid
from datetime import datetime, timedelta
from typing import List, Dict, Any, Optional
from faker import Faker
import numpy as np

fake = Faker()

class FraudTestDataGenerator:
    """Generate realistic test data for fraud detection testing."""
    
    def __init__(self, seed: Optional[int] = None):
        """Initialize with optional random seed for reproducibility."""
        if seed:
            random.seed(seed)
            np.random.seed(seed)
            fake.seed_instance(seed)
    
    def generate_transaction(self, 
                           user_id: Optional[str] = None,
                           amount: Optional[float] = None,
                           is_fraudulent: bool = False,
                           risk_factors: Optional[List[str]] = None) -> Dict[str, Any]:
        """Generate a realistic transaction."""
        
        if user_id is None:
            user_id = f"user_{random.randint(1, 1000)}"
        
        if amount is None:
            if is_fraudulent:
                # Fraudulent transactions tend to be higher value
                amount = random.uniform(1000, 10000)
            else:
                # Normal transactions have wider distribution
                amount = random.uniform(5, 1000)
        
        # Generate location based on risk factors
        location = self._generate_location(risk_factors)
        
        # Generate device fingerprint
        device_fingerprint = self._generate_device_fingerprint(is_fraudulent)
        
        # Generate timestamp (recent transactions)
        timestamp = datetime.now() - timedelta(
            days=random.randint(0, 30),
            hours=random.randint(0, 23),
            minutes=random.randint(0, 59)
        )
        
        transaction = {
            "transaction_id": str(uuid.uuid4()),
            "user_id": user_id,
            "merchant_id": f"merchant_{random.randint(1, 100)}",
            "amount": round(amount, 2),
            "currency": "USD",
            "timestamp": timestamp,
            "ip_address": self._generate_ip_address(location.get("country")),
            "device_fingerprint": device_fingerprint,
            "location": location,
            "payment_method": random.choice(["credit_card", "debit_card", "paypal", "apple_pay", "crypto"]),
            "card_last_four": f"{random.randint(1000, 9999)}",
            "is_recurring": random.choice([True, False]) if not is_fraudulent else False,
            "channel": random.choice(["web", "mobile", "api", "in_store"]),
            "status": "completed",
            "user_agent": self._generate_user_agent(is_fraudulent)
        }
        
        return transaction
    
    def generate_transaction_batch(self, 
                                 count: int = 100,
                                 fraud_ratio: float = 0.1,
                                 user_distribution: Optional[Dict[str, int]] = None) -> List[Dict[str, Any]]:
        """Generate a batch of transactions."""
        
        transactions = []
        fraud_count = int(count * fraud_ratio)
        normal_count = count - fraud_count
        
        # Generate normal transactions
        for _ in range(normal_count):
            transaction = self.generate_transaction(is_fraudulent=False)
            transactions.append(transaction)
        
        # Generate fraudulent transactions
        fraud_types = [
            "high_amount", "international", "velocity", "device_change", 
            "round_amount", "structuring", "location_anomaly", "suspicious_pattern"
        ]
        
        for i in range(fraud_count):
            fraud_type = random.choice(fraud_types)
            risk_factors = [fraud_type]
            
            transaction = self.generate_transaction(
                is_fraudulent=True,
                risk_factors=risk_factors
            )
            
            # Customize based on fraud type
            if fraud_type == "high_amount":
                transaction["amount"] = random.uniform(5000, 50000)
            elif fraud_type == "international":
                transaction["location"]["country"] = random.choice(["CN", "RU", "NG", "UA", "VN"])
            elif fraud_type == "velocity":
                # Generate rapid succession
                transaction["timestamp"] = datetime.now() - timedelta(minutes=random.randint(1, 5))
            elif fraud_type == "device_change":
                transaction["device_fingerprint"] = "suspicious_device_" + str(random.randint(1, 100))
            elif fraud_type == "round_amount":
                transaction["amount"] = round(transaction["amount"] / 100) * 100
                if transaction["amount"] < 100:
                    transaction["amount"] = 100
            
            transactions.append(transaction)
        
        return transactions
    
    def generate_user_profile(self, 
                            user_id: str,
                            account_age_days: Optional[int] = None,
                            risk_level: str = "normal") -> Dict[str, Any]:
        """Generate a user profile with behavioral patterns."""
        
        if account_age_days is None:
            if risk_level == "new":
                account_age_days = random.randint(1, 30)
            elif risk_level == "trusted":
                account_age_days = random.randint(365, 3650)
            else:
                account_age_days = random.randint(30, 365)
        
        # Generate typical patterns based on risk level
        if risk_level == "high":
            avg_amount = random.uniform(200, 1000)
            frequency = random.randint(5, 20)
            locations = ["CN", "RU", "NG"]
            devices = [f"suspicious_device_{i}" for i in range(1, random.randint(5, 15))]
            payment_methods = ["crypto", "unknown"]
        elif risk_level == "new":
            avg_amount = random.uniform(50, 200)
            frequency = random.randint(1, 3)
            locations = ["US"]
            devices = ["device_" + user_id.split("_")[1]]
            payment_methods = ["credit_card"]
        else:  # normal
            avg_amount = random.uniform(75, 300)
            frequency = random.randint(2, 8)
            locations = random.sample(["US", "CA", "GB", "AU"], random.randint(1, 3))
            devices = [f"device_{i}" for i in range(1, random.randint(2, 6))]
            payment_methods = random.sample(["credit_card", "debit_card", "paypal"], random.randint(1, 3))
        
        profile = {
            "user_id": user_id,
            "account_created": datetime.now() - timedelta(days=account_age_days),
            "average_transaction_amount": round(avg_amount, 2),
            "transaction_frequency_per_day": frequency,
            "typical_locations": locations,
            "typical_devices": devices,
            "typical_payment_methods": payment_methods,
            "risk_score": self._calculate_risk_score(risk_level),
            "behavioral_score": self._calculate_behavioral_score(risk_level),
            "total_transactions": frequency * account_age_days,
            "successful_transactions": int(frequency * account_age_days * 0.95),
            "failed_transactions": int(frequency * account_age_days * 0.05)
        }
        
        return profile
    
    def generate_behavioral_anomaly(self,
                                  user_id: str,
                                  anomaly_type: str = "amount_pattern") -> Dict[str, Any]:
        """Generate a behavioral anomaly scenario."""
        
        base_anomaly = {
            "anomaly_id": str(uuid.uuid4()),
            "anomaly_type": anomaly_type,
            "user_id": user_id,
            "description": f"Anomaly detected: {anomaly_type}",
            "severity": random.choice(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
            "confidence": round(random.uniform(0.6, 0.99), 2),
            "detected_at": datetime.now(),
            "transaction_data": {},
            "affected_attributes": []
        }
        
        # Customize based on anomaly type
        if anomaly_type == "amount_pattern":
            base_anomaly["transaction_data"] = {
                "typical_amount": 150.0,
                "recent_amount": 5000.0,
                "amount_increase": 3233.33
            }
            base_anomaly["affected_attributes"] = ["transaction_amount"]
        elif anomaly_type == "location_change":
            base_anomaly["transaction_data"] = {
                "typical_locations": ["US"],
                "recent_location": "CN",
                "distance_miles": 7456.0
            }
            base_anomaly["affected_attributes"] = ["location"]
        elif anomaly_type == "device_change":
            base_anomaly["transaction_data"] = {
                "typical_devices": ["device_123"],
                "recent_device": "suspicious_device_456",
                "device_similarity": 0.3
            }
            base_anomaly["affected_attributes"] = ["device_fingerprint"]
        elif anomaly_type == "time_pattern":
            base_anomaly["transaction_data"] = {
                "typical_hours": [9, 10, 11, 14, 15, 16, 17],
                "recent_hour": 3,
                "unusual_time_score": 0.9
            }
            base_anomaly["affected_attributes"] = ["transaction_time"]
        elif anomaly_type == "transaction_frequency":
            base_anomaly["transaction_data"] = {
                "typical_frequency": 3.0,
                "recent_frequency": 25.0,
                "frequency_increase": 733.33
            }
            base_anomaly["affected_attributes"] = ["transaction_frequency"]
        
        return base_anomaly
    
    def generate_velocity_data(self,
                             user_id: str,
                             time_window_hours: int = 1,
                             transaction_count: int = 5,
                             total_amount: float = 500.0) -> Dict[str, Any]:
        """Generate velocity tracking data."""
        
        transactions = []
        base_time = datetime.now() - timedelta(hours=time_window_hours)
        
        for i in range(transaction_count):
            transaction = {
                "transaction_id": str(uuid.uuid4()),
                "user_id": user_id,
                "amount": round(total_amount / transaction_count, 2),
                "timestamp": base_time + timedelta(minutes=i * (time_window_hours * 60 / transaction_count)),
                "merchant_id": f"merchant_{random.randint(1, 50)}"
            }
            transactions.append(transaction)
        
        velocity_data = {
            "user_id": user_id,
            "time_window_hours": time_window_hours,
            "transaction_count": transaction_count,
            "total_amount": round(total_amount, 2),
            "average_amount": round(total_amount / transaction_count, 2),
            "transactions": transactions,
            "velocity_score": self._calculate_velocity_score(transaction_count, total_amount)
        }
        
        return velocity_data
    
    def generate_blacklist_entry(self,
                               entry_type: str = "ip",
                               value: Optional[str] = None,
                               reason: Optional[str] = None) -> Dict[str, Any]:
        """Generate blacklist/whitelist entries."""
        
        if value is None:
            if entry_type == "ip":
                value = self._generate_ip_address("suspicious")
            elif entry_type == "email":
                value = fake.email()
            elif entry_type == "card":
                value = f"{random.randint(4000000000000000, 4999999999999999)}"
            elif entry_type == "device":
                value = f"suspicious_device_{random.randint(1, 1000)}"
            elif entry_type == "merchant":
                value = f"suspicious_merchant_{random.randint(1, 100)}"
        
        if reason is None:
            reasons = {
                "ip": "Associated with fraudulent activity",
                "email": "Known fraudulent email address",
                "card": "Stolen or compromised card",
                "device": "Device used in fraud",
                "merchant": "Merchant with high chargeback rate"
            }
            reason = reasons.get(entry_type, "Blacklisted for security reasons")
        
        entry = {
            "entry_id": str(uuid.uuid4()),
            "list_type": f"{entry_type}_blacklist",
            "value": value,
            "reason": reason,
            "created_at": datetime.now(),
            "expires_at": datetime.now() + timedelta(days=random.randint(30, 365)),
            "metadata": {
                "confidence": round(random.uniform(0.7, 0.99), 2),
                "source": random.choice(["manual", "automated", "intelligence_feed"]),
                "threat_level": random.choice(["low", "medium", "high", "critical"])
            }
        }
        
        return entry
    
    def generate_ml_training_data(self,
                                sample_count: int = 1000,
                                feature_count: int = 10,
                                fraud_ratio: float = 0.15) -> Dict[str, Any]:
        """Generate training data for ML models."""
        
        features = []
        labels = []
        
        fraud_count = int(sample_count * fraud_ratio)
        normal_count = sample_count - fraud_count
        
        # Generate normal samples
        for _ in range(normal_count):
            sample = [
                random.uniform(10, 500),      # amount
                random.randint(0, 23),        # hour
                random.randint(0, 6),         # day_of_week
                random.uniform(0, 0.3),       # risk_score
                random.uniform(0, 0.2),       # velocity_score
                random.uniform(0, 0.2),       # behavioral_score
                random.uniform(0, 0.1),       # location_score
                random.uniform(0, 0.2),       # device_score
                random.uniform(0, 0.2),       # merchant_score
                random.uniform(0, 0.1)        # payment_score
            ]
            features.append(sample)
            labels.append(0)  # Normal
        
        # Generate fraudulent samples
        for _ in range(fraud_count):
            sample = [
                random.uniform(1000, 10000),  # high amount
                random.randint(0, 23),        # hour
                random.randint(0, 6),         # day_of_week
                random.uniform(0.5, 1.0),     # high risk
                random.uniform(0.5, 1.0),     # high velocity
                random.uniform(0.5, 1.0),     # abnormal behavior
                random.uniform(0.5, 1.0),     # suspicious location
                random.uniform(0.5, 1.0),     # new device
                random.uniform(0.5, 1.0),     # risky merchant
                random.uniform(0.5, 1.0)      # risky payment
            ]
            features.append(sample)
            labels.append(1)  # Fraud
        
        return {
            "features": features,
            "labels": labels,
            "feature_names": [
                "transaction_amount", "hour", "day_of_week", "risk_score",
                "velocity_score", "behavioral_score", "location_score",
                "device_score", "merchant_score", "payment_score"
            ],
            "sample_count": sample_count,
            "fraud_count": fraud_count,
            "normal_count": normal_count,
            "fraud_ratio": fraud_ratio
        }
    
    def _generate_location(self, risk_factors: Optional[List[str]] = None) -> Dict[str, Any]:
        """Generate location data."""
        
        if risk_factors and "international" in risk_factors:
            countries = ["CN", "RU", "NG", "UA", "VN", "BR", "IN"]
            cities = ["Beijing", "Moscow", "Lagos", "Kharkiv", "Ho Chi Minh City", "São Paulo", "Mumbai"]
        else:
            countries = ["US", "CA", "GB", "AU", "DE", "FR"]
            cities = ["New York", "Los Angeles", "Toronto", "London", "Sydney", "Berlin", "Paris"]
        
        country = random.choice(countries)
        city = random.choice(cities)
        
        # Generate coordinates
        if country == "US":
            lat, lon = self._generate_us_coordinates(city)
        elif country == "CA":
            lat, lon = self._generate_canada_coordinates(city)
        else:
            lat, lon = self._generate_international_coordinates(country)
        
        return {
            "country": country,
            "city": city,
            "latitude": lat,
            "longitude": lon,
            "timezone": fake.timezone(),
            "is_high_risk": country in ["CN", "RU", "NG", "UA"]
        }
    
    def _generate_ip_address(self, country: str) -> str:
        """Generate IP address based on country."""
        if country == "suspicious":
            return f"{random.randint(203, 223)}.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"
        elif country == "CN":
            return f"114.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"
        elif country == "RU":
            return f"178.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"
        else:
            return f"192.168.{random.randint(0, 255)}.{random.randint(1, 254)}"
    
    def _generate_device_fingerprint(self, is_fraudulent: bool = False) -> str:
        """Generate device fingerprint."""
        if is_fraudulent:
            return f"suspicious_device_{random.randint(1, 10000)}"
        else:
            return f"device_{random.randint(1, 1000)}"
    
    def _generate_user_agent(self, is_fraudulent: bool = False) -> str:
        """Generate user agent string."""
        if is_fraudulent:
            return random.choice([
                "Mozilla/5.0 (Linux; Android 10)",
                "HeadlessChrome/91.0.4472.124",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
                "curl/7.68.0"
            ])
        else:
            return random.choice([
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
                "Mozilla/5.0 (iPhone; CPU iPhone OS 14_6 like Mac OS X)",
                "Mozilla/5.0 (Linux; Android 11; SM-G991B)"
            ])
    
    def _generate_us_coordinates(self, city: str) -> tuple:
        """Generate coordinates for US cities."""
        city_coords = {
            "New York": (40.7128, -74.0060),
            "Los Angeles": (34.0522, -118.2437),
            "Chicago": (41.8781, -87.6298),
            "Houston": (29.7604, -95.3698),
            "Phoenix": (33.4484, -112.0740),
            "Philadelphia": (39.9526, -75.1652),
            "San Antonio": (29.4241, -98.4936),
            "San Diego": (32.7157, -117.1611),
            "Dallas": (32.7767, -96.7970),
            "San Jose": (37.3382, -121.8863)
        }
        return city_coords.get(city, (40.7128, -74.0060))
    
    def _generate_canada_coordinates(self, city: str) -> tuple:
        """Generate coordinates for Canadian cities."""
        city_coords = {
            "Toronto": (43.6532, -79.3832),
            "Montreal": (45.5017, -73.5673),
            "Vancouver": (49.2827, -123.1207),
            "Calgary": (51.0447, -114.0719),
            "Ottawa": (45.4215, -75.6972)
        }
        return city_coords.get(city, (45.5017, -73.5673))
    
    def _generate_international_coordinates(self, country: str) -> tuple:
        """Generate coordinates for international locations."""
        country_coords = {
            "GB": (51.5074, -0.1278),  # London
            "AU": (-33.8688, 151.2093),  # Sydney
            "DE": (52.5200, 13.4050),  # Berlin
            "FR": (48.8566, 2.3522),   # Paris
            "CN": (39.9042, 116.4074), # Beijing
            "RU": (55.7558, 37.6173),  # Moscow
            "NG": (6.5244, 3.3792),    # Lagos
            "UA": (50.4501, 30.5234)   # Kyiv
        }
        return country_coords.get(country, (51.5074, -0.1278))
    
    def _calculate_risk_score(self, risk_level: str) -> float:
        """Calculate risk score based on risk level."""
        if risk_level == "high":
            return random.uniform(60, 95)
        elif risk_level == "new":
            return random.uniform(30, 70)
        else:  # normal
            return random.uniform(10, 40)
    
    def _calculate_behavioral_score(self, risk_level: str) -> float:
        """Calculate behavioral score based on risk level."""
        if risk_level == "high":
            return random.uniform(20, 60)
        elif risk_level == "new":
            return random.uniform(40, 80)
        else:  # normal
            return random.uniform(60, 90)
    
    def _calculate_velocity_score(self, transaction_count: int, total_amount: float) -> float:
        """Calculate velocity risk score."""
        # Simple velocity calculation
        amount_score = min(total_amount / 1000, 1.0)  # Normalize to 0-1
        count_score = min(transaction_count / 10, 1.0)  # Normalize to 0-1
        
        return (amount_score + count_score) / 2
    
    def export_test_data(self, data: Dict[str, Any], filename: str):
        """Export test data to JSON file."""
        with open(filename, 'w') as f:
            json.dump(data, f, indent=2, default=str)
    
    def generate_performance_test_data(self, transaction_count: int = 1000) -> Dict[str, Any]:
        """Generate test data optimized for performance testing."""
        
        # Generate diverse user base
        user_count = min(transaction_count // 10, 100)  # 10 transactions per user max
        users = [f"user_perf_{i}" for i in range(user_count)]
        
        transactions = []
        for i in range(transaction_count):
            user_id = random.choice(users)
            transaction = self.generate_transaction(
                user_id=user_id,
                amount=random.uniform(50, 300),
                is_fraudulent=random.random() < 0.1
            )
            transactions.append(transaction)
        
        # Generate user profiles
        user_profiles = []
        for user_id in users:
            profile = self.generate_user_profile(user_id)
            user_profiles.append(profile)
        
        return {
            "transactions": transactions,
            "user_profiles": user_profiles,
            "metadata": {
                "transaction_count": transaction_count,
                "user_count": user_count,
                "generated_at": datetime.now(),
                "fraud_ratio": sum(1 for tx in transactions if tx["amount"] > 1000) / transaction_count
            }
        }


# Example usage and testing functions
def main():
    """Example usage of the test data generator."""
    generator = FraudTestDataGenerator(seed=42)
    
    # Generate a single transaction
    normal_tx = generator.generate_transaction(is_fraudulent=False)
    print("Normal Transaction:", json.dumps(normal_tx, indent=2, default=str))
    
    fraud_tx = generator.generate_transaction(is_fraudulent=True)
    print("\nFraudulent Transaction:", json.dumps(fraud_tx, indent=2, default=str))
    
    # Generate transaction batch
    batch = generator.generate_transaction_batch(count=10, fraud_ratio=0.3)
    print(f"\nGenerated {len(batch)} transactions")
    print(f"Fraudulent: {sum(1 for tx in batch if tx['amount'] > 1000)}")
    
    # Generate ML training data
    ml_data = generator.generate_ml_training_data(sample_count=100)
    print(f"\nML Training Data: {len(ml_data['features'])} samples")
    print(f"Fraud ratio: {ml_data['fraud_ratio']}")
    
    # Export sample data
    sample_data = {
        "transactions": batch[:5],
        "user_profiles": [generator.generate_user_profile("user_test_1")],
        "anomalies": [generator.generate_behavioral_anomaly("user_test_1")]
    }
    
    generator.export_test_data(sample_data, "/tmp/fraud_test_sample.json")
    print("\nSample data exported to /tmp/fraud_test_sample.json")


if __name__ == "__main__":
    main()