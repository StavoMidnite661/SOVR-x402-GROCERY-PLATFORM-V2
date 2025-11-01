"""
Fraud Detection System Configuration
"""
import os
from typing import Dict, Any
from pydantic import BaseSettings, Field


class DatabaseConfig(BaseSettings):
    """Database configuration"""
    POSTGRES_URL: str = Field(default="postgresql://localhost:5432/fraud_db")
    MONGODB_URL: str = Field(default="mongodb://localhost:27017/fraud_detection")
    REDIS_URL: str = Field(default="redis://localhost:6379/0")
    ELASTICSEARCH_URL: str = Field(default="http://localhost:9200")


class MLModelConfig(BaseSettings):
    """ML Model configuration"""
    ISOLATION_FOREST_CONTAMINATION: float = Field(default=0.1)
    NEURAL_NETWORK_MODEL_PATH: str = Field(default="./models/neural_network.h5")
    XGBOOST_MODEL_PATH: str = Field(default="./models/xgboost_model.json")
    LIGHTGBM_MODEL_PATH: str = Field(default="./models/lightgbm_model.txt")
    MODEL_UPDATE_INTERVAL: int = Field(default=3600)  # 1 hour in seconds
    CONFIDENCE_THRESHOLD: float = Field(default=0.8)


class MonitoringConfig(BaseSettings):
    """Real-time monitoring configuration"""
    TRANSACTION_WINDOW_SIZE: int = Field(default=100)
    PATTERN_DETECTION_MIN_OCCURRENCES: int = Field(default=3)
    ANOMALY_DETECTION_THRESHOLD: float = Field(default=0.95)
    MONITORING_INTERVAL: int = Field(default=1)  # seconds
    MAX_TRANSACTIONS_PER_SECOND: int = Field(default=1000)


class RiskScoringConfig(BaseSettings):
    """Risk scoring configuration"""
    BASE_RISK_SCORE: int = Field(default=50)
    HIGH_RISK_THRESHOLD: int = Field(default=80)
    CRITICAL_RISK_THRESHOLD: int = Field(default=95)
    RISK_DECAY_RATE: float = Field(default=0.99)
    RISK_FACTOR_WEIGHTS: Dict[str, float] = Field(default={
        "amount": 0.25,
        "velocity": 0.20,
        "geolocation": 0.15,
        "device": 0.15,
        "behavior": 0.15,
        "blacklist": 0.10
    })


class ListManagementConfig(BaseSettings):
    """Blacklist/Whitelist configuration"""
    BLACKLIST_UPDATE_INTERVAL: int = Field(default=300)  # 5 minutes
    WHITELIST_UPDATE_INTERVAL: int = Field(default=600)  # 10 minutes
    MAX_BLACKLIST_SIZE: int = Field(default=1000000)
    MAX_WHITELIST_SIZE: int = Field(default=500000)


class VelocityConfig(BaseSettings):
    """Velocity checking configuration"""
    MAX_TRANSACTIONS_PER_MINUTE: int = Field(default=10)
    MAX_AMOUNT_PER_HOUR: float = Field(default=10000.0)
    MAX_TRANSACTIONS_PER_DAY: int = Field(default=100)
    MAX_DIFFERENT_ACCOUNTS_PER_HOUR: int = Field(default=5)
    VELOCITY_CHECK_INTERVAL: int = Field(default=1)  # seconds


class GeolocationConfig(BaseSettings):
    """Geolocation configuration"""
    MAX_DISTANCE_BETWEEN_TRANSACTIONS: float = Field(default=1000.0)  # km
    UNUSUAL_LOCATION_THRESHOLD: float = Field(default=500.0)  # km
    RISK_COUNTRIES: list = Field(default=[
        "AF", "KP", "IR", "SY", "BY", "MM", "LY", "CF", "GQ", "NE"
    ])
    IP_LOOKUP_TIMEOUT: int = Field(default=2)  # seconds


class AlertConfig(BaseSettings):
    """Alert system configuration"""
    ALERT_CHANNELS: list = Field(default=["email", "slack", "sms"])
    EMAIL_SMTP_SERVER: str = Field(default="smtp.gmail.com")
    EMAIL_PORT: int = Field(default=587)
    EMAIL_USERNAME: str = Field(default="")
    EMAIL_PASSWORD: str = Field(default="")
    SLACK_WEBHOOK_URL: str = Field(default="")
    SMS_API_KEY: str = Field(default="")
    ALERT_COOLDOWN_PERIOD: int = Field(default=300)  # 5 minutes


class IntegrationConfig(BaseSettings):
    """Payment gateway integration configuration"""
    STRIPE_API_KEY: str = Field(default="")
    PAYPAL_CLIENT_ID: str = Field(default="")
    PAYPAL_CLIENT_SECRET: str = Field(default="")
    SQUARE_APPLICATION_ID: str = Field(default="")
    SQUARE_ACCESS_TOKEN: str = Field(default="")
    WEBHOOK_SECRET: str = Field(default="")


class FraudDetectionConfig(BaseSettings):
    """Main configuration class"""
    
    # Environment
    ENVIRONMENT: str = Field(default="development")
    DEBUG: bool = Field(default=True)
    
    # Components
    database: DatabaseConfig = DatabaseConfig()
    ml_models: MLModelConfig = MLModelConfig()
    monitoring: MonitoringConfig = MonitoringConfig()
    risk_scoring: RiskScoringConfig = RiskScoringConfig()
    lists: ListManagementConfig = ListManagementConfig()
    velocity: VelocityConfig = VelocityConfig()
    geolocation: GeolocationConfig = GeolocationConfig()
    alerts: AlertConfig = AlertConfig()
    integration: IntegrationConfig = IntegrationConfig()
    
    class Config:
        env_file = ".env"
        case_sensitive = True


# Global configuration instance
config = FraudDetectionConfig()


def get_config() -> FraudDetectionConfig:
    """Get the global configuration instance"""
    return config


def get_database_config() -> DatabaseConfig:
    """Get database configuration"""
    return config.database


def get_ml_model_config() -> MLModelConfig:
    """Get ML model configuration"""
    return config.ml_models


def get_monitoring_config() -> MonitoringConfig:
    """Get monitoring configuration"""
    return config.monitoring


def get_risk_scoring_config() -> RiskScoringConfig:
    """Get risk scoring configuration"""
    return config.risk_scoring


def get_velocity_config() -> VelocityConfig:
    """Get velocity configuration"""
    return config.velocity


def get_geolocation_config() -> GeolocationConfig:
    """Get geolocation configuration"""
    return config.geolocation


def get_alert_config() -> AlertConfig:
    """Get alert configuration"""
    return config.alerts


def get_integration_config() -> IntegrationConfig:
    """Get integration configuration"""
    return config.integration