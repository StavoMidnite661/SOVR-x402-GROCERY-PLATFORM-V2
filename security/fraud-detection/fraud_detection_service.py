"""
Comprehensive Fraud Detection Service
Main service that orchestrates all fraud detection components
"""
import asyncio
import json
from typing import Dict, List, Optional, Any, Tuple
from datetime import datetime, timedelta
from dataclasses import dataclass
import logging

from config.config import get_config
from ml_models.fraud_detectors import FraudDetectionModelManager
from monitoring.transaction_monitor import TransactionMonitor
from behavioral.behavioral_analyzer import BehavioralAnomalyDetectionSystem
from risk_scoring.risk_engine import RiskAssessmentEngine
from lists.list_manager import ListManager, DynamicListManager
from velocity.velocity_checker import VelocityCheckingSystem
from geolocation.geo_device_analyzer import GeoDeviceAnalysisSystem
from integration.gateway_integration import PaymentGatewayManager, GatewayType
from alerts.alert_system import AutomatedAlertSystem

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@dataclass
class FraudDetectionRequest:
    """Request for fraud detection analysis"""
    transaction_id: str
    user_id: str
    amount: float
    currency: str
    timestamp: datetime
    merchant_id: str
    payment_method_id: str
    billing_address: Dict[str, Any]
    shipping_address: Dict[str, Any]
    location_data: Dict[str, Any]
    device_data: Dict[str, Any]
    ip_address: str
    metadata: Dict[str, Any] = None


@dataclass
class FraudDetectionResponse:
    """Response from fraud detection analysis"""
    transaction_id: str
    user_id: str
    risk_assessment: Dict[str, Any]
    model_predictions: Dict[str, Any]
    anomaly_detections: List[Dict[str, Any]]
    velocity_check: Dict[str, Any]
    geo_device_analysis: Dict[str, Any]
    list_checks: Dict[str, Any]
    gateway_assessment: Dict[str, Any]
    overall_decision: str
    confidence: float
    recommendations: List[str]
    actions: List[str]
    processing_time_ms: float
    timestamp: datetime


class FraudDetectionService:
    """Main fraud detection service"""
    
    def __init__(self):
        self.config = get_config()
        
        # Initialize all components
        self.ml_models = FraudDetectionModelManager()
        self.monitor = TransactionMonitor()
        self.behavioral_analyzer = BehavioralAnomalyDetectionSystem()
        self.risk_engine = RiskAssessmentEngine()
        self.list_manager = ListManager()
        self.dynamic_list_manager = DynamicListManager(self.list_manager)
        self.velocity_system = VelocityCheckingSystem()
        self.geo_device_system = GeoDeviceAnalysisSystem()
        self.gateway_manager = PaymentGatewayManager()
        self.alert_system = AutomatedAlertSystem()
        
        self.is_initialized = False
        
    async def initialize(self) -> None:
        """Initialize all fraud detection components"""
        try:
            logger.info("Initializing Fraud Detection Service...")
            
            # Initialize ML models
            self.ml_models.initialize_models()
            
            # Initialize monitoring (if needed)
            # await self.monitor.initialize_connections()
            
            # Initialize list manager
            # await self.list_manager.initialize()
            
            # Initialize velocity system
            # await self.velocity_system.initialize(redis_client)
            
            # Initialize alert system
            # await self.alert_system.initialize(redis_client, kafka_producer)
            
            self.is_initialized = True
            logger.info("Fraud Detection Service initialized successfully")
            
        except Exception as e:
            logger.error(f"Error initializing fraud detection service: {e}")
            raise
    
    async def analyze_transaction(self, request: FraudDetectionRequest) -> FraudDetectionResponse:
        """Perform comprehensive fraud detection analysis"""
        start_time = datetime.now()
        
        try:
            if not self.is_initialized:
                await self.initialize()
            
            logger.info(f"Analyzing transaction {request.transaction_id} for user {request.user_id}")
            
            # Convert request to transaction data format
            transaction_data = self._convert_to_transaction_data(request)
            
            # Step 1: Check blacklists and whitelists
            list_checks = await self._check_lists(request)
            
            # Step 2: ML model predictions
            model_predictions = await self._get_ml_predictions(transaction_data)
            
            # Step 3: Behavioral analysis
            behavioral_anomalies = await self._analyze_behavior(request)
            
            # Step 4: Velocity checking
            velocity_check = await self._check_velocity(request)
            
            # Step 5: Geolocation and device analysis
            geo_device_analysis = await self._analyze_geo_device(request)
            
            # Step 6: Payment gateway assessment
            gateway_assessment = await self._assess_gateway_risk(request)
            
            # Step 7: Risk scoring
            risk_assessment = await self._calculate_risk_score(
                request, behavioral_anomalies, velocity_check, 
                geo_device_analysis, list_checks, model_predictions
            )
            
            # Step 8: Generate recommendations and actions
            recommendations, actions = self._generate_recommendations_and_actions(
                risk_assessment, list_checks, gateway_assessment
            )
            
            # Step 9: Make final decision
            overall_decision = self._make_decision(
                risk_assessment, list_checks, gateway_assessment
            )
            
            # Step 10: Trigger alerts if needed
            if overall_decision in ["block", "decline"]:
                await self._trigger_alerts(request, risk_assessment, list_checks)
            
            # Calculate processing time
            processing_time = (datetime.now() - start_time).total_seconds() * 1000
            
            # Create response
            response = FraudDetectionResponse(
                transaction_id=request.transaction_id,
                user_id=request.user_id,
                risk_assessment=risk_assessment,
                model_predictions=model_predictions,
                anomaly_detections=behavioral_anomalies,
                velocity_check=velocity_check,
                geo_device_analysis=geo_device_analysis,
                list_checks=list_checks,
                gateway_assessment=gateway_assessment,
                overall_decision=overall_decision,
                confidence=risk_assessment.get('confidence', 0.5),
                recommendations=recommendations,
                actions=actions,
                processing_time_ms=processing_time,
                timestamp=datetime.now()
            )
            
            logger.info(f"Analysis completed for {request.transaction_id}: "
                       f"Decision={overall_decision}, Risk={risk_assessment.get('overall_score', 0):.1f}")
            
            return response
            
        except Exception as e:
            logger.error(f"Error analyzing transaction {request.transaction_id}: {e}")
            
            # Return error response
            return FraudDetectionResponse(
                transaction_id=request.transaction_id,
                user_id=request.user_id,
                risk_assessment={'overall_score': 75, 'error': str(e)},
                model_predictions={},
                anomaly_detections=[],
                velocity_check={'error': str(e)},
                geo_device_analysis={'error': str(e)},
                list_checks={'error': str(e)},
                gateway_assessment={'error': str(e)},
                overall_decision="review",
                confidence=0.1,
                recommendations=["Manual review required due to analysis error"],
                actions=["flag_for_review"],
                processing_time_ms=(datetime.now() - start_time).total_seconds() * 1000,
                timestamp=datetime.now()
            )
    
    def _convert_to_transaction_data(self, request: FraudDetectionRequest) -> Dict[str, Any]:
        """Convert request to standard transaction data format"""
        return {
            'transaction_id': request.transaction_id,
            'user_id': request.user_id,
            'amount': request.amount,
            'currency': request.currency,
            'timestamp': request.timestamp.isoformat(),
            'merchant_id': request.merchant_id,
            'payment_method_id': request.payment_method_id,
            'billing_address': request.billing_address,
            'shipping_address': request.shipping_address,
            'location': [request.location_data.get('latitude', 0), 
                        request.location_data.get('longitude', 0)],
            'device_id': request.device_data.get('device_id', 'unknown'),
            'ip_address': request.ip_address,
            'metadata': request.metadata or {}
        }
    
    async def _check_lists(self, request: FraudDetectionRequest) -> Dict[str, Any]:
        """Check blacklists and whitelists"""
        checks = {
            'ip_address': {'blacklisted': False, 'whitelisted': False},
            'user_id': {'blacklisted': False, 'whitelisted': False},
            'device_id': {'blacklisted': False, 'whitelisted': False},
            'payment_method': {'blacklisted': False, 'whitelisted': False}
        }
        
        # Check IP address
        ip_blacklisted, ip_entry = self.list_manager.is_blacklisted(
            request.ip_address, "ip_address"
        )
        ip_whitelisted, _ = self.list_manager.is_whitelisted(
            request.ip_address, "ip_address"
        )
        checks['ip_address'] = {
            'blacklisted': ip_blacklisted,
            'whitelisted': ip_whitelisted,
            'entry': ip_entry.__dict__ if ip_entry else None
        }
        
        # Check user ID
        user_blacklisted, user_entry = self.list_manager.is_blacklisted(
            request.user_id, "user_id"
        )
        user_whitelisted, _ = self.list_manager.is_whitelisted(
            request.user_id, "user_id"
        )
        checks['user_id'] = {
            'blacklisted': user_blacklisted,
            'whitelisted': user_whitelisted,
            'entry': user_entry.__dict__ if user_entry else None
        }
        
        # Check device ID
        device_blacklisted, device_entry = self.list_manager.is_blacklisted(
            request.device_data.get('device_id', ''), "device_id"
        )
        device_whitelisted, _ = self.list_manager.is_whitelisted(
            request.device_data.get('device_id', ''), "device_id"
        )
        checks['device_id'] = {
            'blacklisted': device_blacklisted,
            'whitelisted': device_whitelisted,
            'entry': device_entry.__dict__ if device_entry else None
        }
        
        # Record hits
        if ip_blacklisted:
            await self.list_manager.record_hit("ip_address", request.ip_address, "blacklist")
        if user_blacklisted:
            await self.list_manager.record_hit("user_id", request.user_id, "blacklist")
        
        return checks
    
    async def _get_ml_predictions(self, transaction_data: Dict[str, Any]) -> Dict[str, Any]:
        """Get ML model predictions"""
        try:
            # Prepare features for ML models
            # This would extract features from transaction_data
            features = self._extract_ml_features(transaction_data)
            
            if len(features) == 0:
                return {'error': 'No features available for ML prediction'}
            
            # Get ensemble predictions
            predictions = self.ml_models.predict_fraud(features.reshape(1, -1), 'ensemble')
            
            return predictions
            
        except Exception as e:
            logger.error(f"Error getting ML predictions: {e}")
            return {'error': str(e)}
    
    def _extract_ml_features(self, transaction_data: Dict[str, Any]) -> List[float]:
        """Extract features for ML models"""
        features = []
        
        # Amount features
        features.append(transaction_data['amount'])
        features.append(transaction_data['amount'] / 1000)  # Scaled amount
        
        # Time features
        timestamp = datetime.fromisoformat(transaction_data['timestamp'])
        features.append(timestamp.hour)
        features.append(timestamp.weekday())
        features.append(timestamp.day)
        
        # Location features (if available)
        location = transaction_data.get('location', [0, 0])
        features.extend(location)
        
        # Device features (if available)
        # These would be encoded features from device analysis
        
        return features
    
    async def _analyze_behavior(self, request: FraudDetectionRequest) -> List[Dict[str, Any]]:
        """Analyze user behavior for anomalies"""
        try:
            transaction_data = self._convert_to_transaction_data(request)
            
            # Analyze behavioral anomalies
            anomalies = self.behavioral_analyzer.analyze_transaction(transaction_data)
            
            return [anomaly.__dict__ for anomaly in anomalies]
            
        except Exception as e:
            logger.error(f"Error in behavioral analysis: {e}")
            return []
    
    async def _check_velocity(self, request: FraudDetectionRequest) -> Dict[str, Any]:
        """Check transaction velocity"""
        try:
            transaction_data = self._convert_to_transaction_data(request)
            
            # Check velocity
            velocity_result = self.velocity_system.check_transaction_velocity(
                request.user_id, transaction_data
            )
            
            return velocity_result
            
        except Exception as e:
            logger.error(f"Error checking velocity: {e}")
            return {'error': str(e)}
    
    async def _analyze_geo_device(self, request: FraudDetectionRequest) -> Dict[str, Any]:
        """Analyze geolocation and device data"""
        try:
            # Analyze geolocation and device
            analysis = self.geo_device_system.analyze_transaction(
                request.transaction_id,
                request.user_id,
                request.location_data,
                request.device_data,
                request.ip_address
            )
            
            return analysis
            
        except Exception as e:
            logger.error(f"Error in geo-device analysis: {e}")
            return {'error': str(e)}
    
    async def _assess_gateway_risk(self, request: FraudDetectionRequest) -> Dict[str, Any]:
        """Assess risk through payment gateway"""
        try:
            # Create gateway transaction
            from integration.gateway_integration import GatewayTransaction, GatewayType
            
            gateway_transaction = GatewayTransaction(
                transaction_id=request.transaction_id,
                gateway_type=GatewayType.STRIPE,  # Or determine based on payment method
                amount=request.amount,
                currency=request.currency,
                customer_id=request.user_id,
                payment_method_id=request.payment_method_id,
                billing_address=request.billing_address,
                shipping_address=request.shipping_address,
                metadata=request.metadata or {}
            )
            
            # Assess fraud risk through gateway
            risk_assessment = await self.gateway_manager.assess_fraud_risk_multi_gateway(
                gateway_transaction, [GatewayType.STRIPE]
            )
            
            return risk_assessment
            
        except Exception as e:
            logger.error(f"Error assessing gateway risk: {e}")
            return {'error': str(e)}
    
    async def _calculate_risk_score(self, request: FraudDetectionRequest,
                                  behavioral_anomalies: List[Dict[str, Any]],
                                  velocity_check: Dict[str, Any],
                                  geo_device_analysis: Dict[str, Any],
                                  list_checks: Dict[str, Any],
                                  model_predictions: Dict[str, Any]) -> Dict[str, Any]:
        """Calculate comprehensive risk score"""
        try:
            transaction_data = self._convert_to_transaction_data(request)
            
            # Combine all risk factors
            risk_assessment = self.risk_engine.assess_transaction_risk(
                transaction_data,
                model_predictions,
                behavioral_anomalies
            )
            
            return {
                'overall_score': risk_assessment.overall_score,
                'risk_level': risk_assessment.risk_level.value,
                'confidence': risk_assessment.confidence,
                'risk_factors': [
                    {
                        'category': factor.category.value,
                        'score': factor.score,
                        'weight': factor.weight,
                        'description': factor.description
                    }
                    for factor in risk_assessment.risk_factors
                ],
                'recommendations': risk_assessment.recommendations,
                'actions': risk_assessment.actions,
                'decision': risk_assessment.decision
            }
            
        except Exception as e:
            logger.error(f"Error calculating risk score: {e}")
            return {
                'overall_score': 75,  # Conservative high risk
                'risk_level': 'high',
                'confidence': 0.1,
                'error': str(e)
            }
    
    def _generate_recommendations_and_actions(self, risk_assessment: Dict[str, Any],
                                            list_checks: Dict[str, Any],
                                            gateway_assessment: Dict[str, Any]) -> Tuple[List[str], List[str]]:
        """Generate recommendations and actions"""
        recommendations = []
        actions = []
        
        # From risk assessment
        recommendations.extend(risk_assessment.get('recommendations', []))
        actions.extend(risk_assessment.get('actions', []))
        
        # From list checks
        if list_checks.get('ip_address', {}).get('blacklisted'):
            recommendations.append("IP address is blacklisted")
            actions.append("block_transaction")
        
        if list_checks.get('user_id', {}).get('blacklisted'):
            recommendations.append("User ID is blacklisted")
            actions.append("block_transaction")
        
        # From gateway assessment
        gateway_risk = gateway_assessment.get('combined_risk', {})
        if gateway_risk.get('level') in ['high', 'critical']:
            recommendations.append("Payment gateway flagged high risk")
            actions.append("require_verification")
        
        # Remove duplicates
        recommendations = list(set(recommendations))
        actions = list(set(actions))
        
        return recommendations, actions
    
    def _make_decision(self, risk_assessment: Dict[str, Any],
                     list_checks: Dict[str, Any],
                     gateway_assessment: Dict[str, Any]) -> str:
        """Make final decision"""
        # Check for immediate blocks
        if list_checks.get('user_id', {}).get('blacklisted'):
            return "block"
        
        if list_checks.get('ip_address', {}).get('blacklisted'):
            return "block"
        
        # Check risk score
        overall_score = risk_assessment.get('overall_score', 0)
        risk_level = risk_assessment.get('risk_level', 'medium')
        
        if overall_score >= 90 or risk_level == 'critical':
            return "block"
        elif overall_score >= 70 or risk_level == 'high':
            return "decline"
        elif overall_score >= 50 or risk_level == 'medium':
            return "review"
        else:
            return "approve"
    
    async def _trigger_alerts(self, request: FraudDetectionRequest,
                            risk_assessment: Dict[str, Any],
                            list_checks: Dict[str, Any]) -> None:
        """Trigger automated alerts"""
        try:
            fraud_data = {
                'transaction_id': request.transaction_id,
                'user_id': request.user_id,
                'amount': request.amount,
                'risk_score': risk_assessment.get('overall_score', 0),
                'risk_factors': [factor['category'] for factor in risk_assessment.get('risk_factors', [])],
                'description': f"Automated fraud detection triggered for transaction {request.transaction_id}",
                'metadata': {
                    'risk_level': risk_assessment.get('risk_level'),
                    'list_hits': {k: v for k, v in list_checks.items() if v.get('blacklisted')}
                }
            }
            
            await self.alert_system.process_fraud_event(fraud_data)
            
        except Exception as e:
            logger.error(f"Error triggering alerts: {e}")
    
    def get_service_status(self) -> Dict[str, Any]:
        """Get service status and statistics"""
        return {
            'service_status': 'initialized' if self.is_initialized else 'not_initialized',
            'components': {
                'ml_models': self.ml_models.get_model_status(),
                'monitoring': self.monitor.get_monitoring_stats() if hasattr(self.monitor, 'get_monitoring_stats') else {},
                'behavioral_analysis': self.behavioral_analyzer.get_anomaly_statistics(),
                'list_management': self.list_manager.get_list_statistics() if hasattr(self.list_manager, 'get_list_statistics') else {},
                'velocity_system': self.velocity_system.velocity_tracker.get_velocity_statistics(),
                'alert_system': self.alert_system.get_alert_statistics() if hasattr(self.alert_system, 'get_alert_statistics') else {}
            },
            'timestamp': datetime.now().isoformat()
        }


# FastAPI integration
from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.responses import JSONResponse
import uvicorn

app = FastAPI(title="Fraud Detection Service", version="1.0.0")
fraud_service = FraudDetectionService()


@app.on_event("startup")
async def startup_event():
    """Initialize service on startup"""
    await fraud_service.initialize()


@app.post("/fraud/analyze", response_model=FraudDetectionResponse)
async def analyze_transaction(request: FraudDetectionRequest):
    """Analyze transaction for fraud"""
    try:
        result = await fraud_service.analyze_transaction(request)
        return result
    except Exception as e:
        logger.error(f"Error in analyze_transaction endpoint: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/health")
async def health_check():
    """Health check endpoint"""
    status = fraud_service.get_service_status()
    return JSONResponse(content=status)


@app.get("/fraud/stats")
async def get_fraud_stats():
    """Get fraud detection statistics"""
    try:
        stats = fraud_service.get_service_status()
        return JSONResponse(content=stats)
    except Exception as e:
        logger.error(f"Error in stats endpoint: {e}")
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    # Run the service
    uvicorn.run(app, host="0.0.0.0", port=8000)