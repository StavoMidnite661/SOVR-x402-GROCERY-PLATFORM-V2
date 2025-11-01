"""
Automated Alert and Blocking System
Handles automated alerts, notifications, and transaction blocking
"""
import json
import smtplib
import ssl
from typing import Dict, List, Tuple, Optional, Any, Set
from datetime import datetime, timedelta
from dataclasses import dataclass, asdict
from enum import Enum
import asyncio
import logging
from email.mime.text import MimeText
from email.mime.multipart import MimeMultipart
from collections import defaultdict, deque

import aioredis
from kafka import KafkaProducer

from config.config import get_alert_config, get_monitoring_config

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class AlertSeverity(Enum):
    """Alert severity levels"""
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class AlertType(Enum):
    """Alert types"""
    FRAUD_DETECTED = "fraud_detected"
    HIGH_RISK_TRANSACTION = "high_risk_transaction"
    VELOCITY_VIOLATION = "velocity_violation"
    SUSPICIOUS_PATTERN = "suspicious_pattern"
    BLACKLIST_HIT = "blacklist_hit"
    GEOLOCATION_ANOMALY = "geolocation_anomaly"
    DEVICE_ANOMALY = "device_anomaly"
    SYSTEM_ERROR = "system_error"
    COMPLIANCE_VIOLATION = "compliance_violation"


class ActionType(Enum):
    """Action types"""
    BLOCK_TRANSACTION = "block_transaction"
    REQUIRE_VERIFICATION = "require_verification"
    FLAG_FOR_REVIEW = "flag_for_review"
    NOTIFY_CUSTOMER = "notify_customer"
    FREEZE_ACCOUNT = "freeze_account"
    ESCALATE_TO_ANALYST = "escalate_to_analyst"
    ENHANCED_MONITORING = "enhanced_monitoring"


@dataclass
class Alert:
    """Alert data structure"""
    alert_id: str
    alert_type: AlertType
    severity: AlertSeverity
    title: str
    description: str
    transaction_id: str
    user_id: str
    risk_score: float
    risk_factors: List[str]
    timestamp: datetime
    metadata: Dict[str, Any] = None
    resolved: bool = False
    resolved_at: Optional[datetime] = None
    assigned_to: Optional[str] = None
    
    def __post_init__(self):
        if self.metadata is None:
            self.metadata = {}


@dataclass
class AlertRule:
    """Alert rule configuration"""
    rule_id: str
    name: str
    alert_type: AlertType
    severity: AlertSeverity
    conditions: Dict[str, Any]
    actions: List[ActionType]
    is_active: bool = True
    created_at: datetime = None
    updated_at: datetime = None
    
    def __post_init__(self):
        if self.created_at is None:
            self.created_at = datetime.now()
        if self.updated_at is None:
            self.updated_at = datetime.now()


@dataclass
class ActionResult:
    """Result of action execution"""
    action_id: str
    action_type: ActionType
    success: bool
    message: str
    execution_time: datetime
    metadata: Dict[str, Any] = None


class EmailAlertSender:
    """Handles email alert notifications"""
    
    def __init__(self):
        self.config = get_alert_config()
        self.smtp_server = self.config.EMAIL_SMTP_SERVER
        self.smtp_port = self.config.EMAIL_PORT
        self.username = self.config.EMAIL_USERNAME
        self.password = self.config.EMAIL_PASSWORD
    
    async def send_alert_email(self, alert: Alert, recipients: List[str]) -> bool:
        """Send alert email"""
        try:
            if not self.username or not self.password:
                logger.warning("Email credentials not configured, skipping email alert")
                return False
            
            # Create email content
            subject = f"[{alert.severity.value.upper()}] {alert.title}"
            
            body = f"""
Fraud Detection Alert

Alert ID: {alert.alert_id}
Alert Type: {alert.alert_type.value}
Severity: {alert.severity.value}
Timestamp: {alert.timestamp.isoformat()}

Transaction ID: {alert.transaction_id}
User ID: {alert.user_id}
Risk Score: {alert.risk_score}

Description:
{alert.description}

Risk Factors:
{chr(10).join(f"- {factor}" for factor in alert.risk_factors)}

Metadata:
{json.dumps(alert.metadata, indent=2)}

---
Fraud Detection System
Automated Alert System
            """
            
            # Create message
            msg = MimeMultipart()
            msg['From'] = self.username
            msg['To'] = ', '.join(recipients)
            msg['Subject'] = subject
            msg.attach(MimeText(body, 'plain'))
            
            # Send email
            context = ssl.create_default_context()
            with smtplib.SMTP(self.smtp_server, self.smtp_port) as server:
                server.starttls(context=context)
                server.login(self.username, self.password)
                server.send_message(msg)
            
            logger.info(f"Alert email sent to {len(recipients)} recipients")
            return True
            
        except Exception as e:
            logger.error(f"Error sending alert email: {e}")
            return False


class SlackAlertSender:
    """Handles Slack alert notifications"""
    
    def __init__(self):
        self.config = get_alert_config()
        self.webhook_url = self.config.SLACK_WEBHOOK_URL
    
    async def send_alert_slack(self, alert: Alert, channel: str = None) -> bool:
        """Send alert to Slack"""
        try:
            if not self.webhook_url:
                logger.warning("Slack webhook not configured, skipping Slack alert")
                return False
            
            # Determine color based on severity
            color_map = {
                AlertSeverity.LOW: "#36a64f",      # Green
                AlertSeverity.MEDIUM: "#ff9500",    # Orange
                AlertSeverity.HIGH: "#ff6600",      # Red
                AlertSeverity.CRITICAL: "#cc0000"   # Dark red
            }
            
            color = color_map.get(alert.severity, "#36a64f")
            
            # Create Slack message
            slack_data = {
                "attachments": [{
                    "color": color,
                    "title": f"{alert.alert_type.value.replace('_', ' ').title()} Alert",
                    "text": alert.description,
                    "fields": [
                        {"title": "Alert ID", "value": alert.alert_id, "short": True},
                        {"title": "Severity", "value": alert.severity.value, "short": True},
                        {"title": "Transaction ID", "value": alert.transaction_id, "short": True},
                        {"title": "User ID", "value": alert.user_id, "short": True},
                        {"title": "Risk Score", "value": f"{alert.risk_score:.1f}", "short": True},
                        {"title": "Timestamp", "value": alert.timestamp.isoformat(), "short": True}
                    ],
                    "footer": "Fraud Detection System",
                    "ts": int(alert.timestamp.timestamp())
                }],
                "username": "Fraud Detection Bot"
            }
            
            async with aiohttp.ClientSession() as session:
                async with session.post(self.webhook_url, json=slack_data) as response:
                    if response.status == 200:
                        logger.info("Slack alert sent successfully")
                        return True
                    else:
                        logger.error(f"Slack API error: {response.status}")
                        return False
            
        except Exception as e:
            logger.error(f"Error sending Slack alert: {e}")
            return False


class SMSSender:
    """Handles SMS alert notifications"""
    
    def __init__(self):
        self.config = get_alert_config()
        self.api_key = self.config.SMS_API_KEY
    
    async def send_alert_sms(self, alert: Alert, phone_numbers: List[str]) -> bool:
        """Send alert SMS"""
        try:
            if not self.api_key:
                logger.warning("SMS API key not configured, skipping SMS alert")
                return False
            
            # Create SMS message
            message = f"FRAUD ALERT: {alert.severity.value.upper()} - {alert.title}"
            message += f" | User: {alert.user_id} | TX: {alert.transaction_id}"
            
            # This would integrate with a real SMS service like Twilio
            # For now, we'll simulate the API call
            logger.info(f"SMS alert would be sent to {len(phone_numbers)} numbers")
            logger.info(f"Message: {message}")
            
            # Simulate successful SMS sending
            return True
            
        except Exception as e:
            logger.error(f"Error sending SMS alert: {e}")
            return False


class ActionExecutor:
    """Executes automated actions based on alerts"""
    
    def __init__(self):
        self.action_history = deque(maxlen=1000)  # Keep last 1000 actions
        
    async def execute_action(self, action_type: ActionType, alert: Alert,
                           context: Dict[str, Any]) -> ActionResult:
        """Execute a specific action"""
        try:
            start_time = datetime.now()
            action_id = f"{action_type.value}_{alert.alert_id}_{int(start_time.timestamp())}"
            
            logger.info(f"Executing action: {action_type.value} for alert {alert.alert_id}")
            
            if action_type == ActionType.BLOCK_TRANSACTION:
                result = await self._block_transaction(alert, context)
            elif action_type == ActionType.REQUIRE_VERIFICATION:
                result = await self._require_verification(alert, context)
            elif action_type == ActionType.FLAG_FOR_REVIEW:
                result = await self._flag_for_review(alert, context)
            elif action_type == ActionType.NOTIFY_CUSTOMER:
                result = await self._notify_customer(alert, context)
            elif action_type == ActionType.FREEZE_ACCOUNT:
                result = await self._freeze_account(alert, context)
            elif action_type == ActionType.ESCALATE_TO_ANALYST:
                result = await self._escalate_to_analyst(alert, context)
            elif action_type == ActionType.ENHANCED_MONITORING:
                result = await self._enhanced_monitoring(alert, context)
            else:
                result = {
                    "success": False,
                    "message": f"Unknown action type: {action_type.value}",
                    "metadata": {}
                }
            
            execution_time = datetime.now()
            action_result = ActionResult(
                action_id=action_id,
                action_type=action_type,
                success=result.get("success", False),
                message=result.get("message", ""),
                execution_time=execution_time,
                metadata=result.get("metadata", {})
            )
            
            self.action_history.append(action_result)
            
            # Log result
            if action_result.success:
                logger.info(f"Action {action_type.value} executed successfully")
            else:
                logger.error(f"Action {action_type.value} failed: {action_result.message}")
            
            return action_result
            
        except Exception as e:
            logger.error(f"Error executing action {action_type.value}: {e}")
            return ActionResult(
                action_id=f"error_{action_type.value}_{alert.alert_id}",
                action_type=action_type,
                success=False,
                message=str(e),
                execution_time=datetime.now(),
                metadata={"error": str(e)}
            )
    
    async def _block_transaction(self, alert: Alert, context: Dict[str, Any]) -> Dict[str, Any]:
        """Block a transaction"""
        try:
            transaction_id = alert.transaction_id
            
            # This would integrate with your transaction processing system
            # For now, we'll simulate the blocking
            
            logger.warning(f"BLOCKING TRANSACTION: {transaction_id}")
            
            return {
                "success": True,
                "message": f"Transaction {transaction_id} has been blocked",
                "metadata": {
                    "transaction_id": transaction_id,
                    "blocked_at": datetime.now().isoformat(),
                    "reason": alert.description
                }
            }
            
        except Exception as e:
            return {
                "success": False,
                "message": f"Error blocking transaction: {e}",
                "metadata": {}
            }
    
    async def _require_verification(self, alert: Alert, context: Dict[str, Any]) -> Dict[str, Any]:
        """Require additional verification"""
        try:
            user_id = alert.user_id
            
            logger.info(f"REQUIRING VERIFICATION for user: {user_id}")
            
            # This would integrate with your verification system
            return {
                "success": True,
                "message": f"Verification required for user {user_id}",
                "metadata": {
                    "user_id": user_id,
                    "verification_requested_at": datetime.now().isoformat(),
                    "verification_type": "additional_authentication"
                }
            }
            
        except Exception as e:
            return {
                "success": False,
                "message": f"Error requiring verification: {e}",
                "metadata": {}
            }
    
    async def _flag_for_review(self, alert: Alert, context: Dict[str, Any]) -> Dict[str, Any]:
        """Flag transaction for manual review"""
        try:
            transaction_id = alert.transaction_id
            
            logger.info(f"FLAGGING FOR REVIEW: {transaction_id}")
            
            return {
                "success": True,
                "message": f"Transaction {transaction_id} flagged for manual review",
                "metadata": {
                    "transaction_id": transaction_id,
                    "flagged_at": datetime.now().isoformat(),
                    "review_queue": "fraud_review_queue"
                }
            }
            
        except Exception as e:
            return {
                "success": False,
                "message": f"Error flagging for review: {e}",
                "metadata": {}
            }
    
    async def _notify_customer(self, alert: Alert, context: Dict[str, Any]) -> Dict[str, Any]:
        """Notify customer about suspicious activity"""
        try:
            user_id = alert.user_id
            
            logger.info(f"NOTIFYING CUSTOMER: {user_id}")
            
            return {
                "success": True,
                "message": f"Customer {user_id} notified about suspicious activity",
                "metadata": {
                    "user_id": user_id,
                    "notification_sent_at": datetime.now().isoformat(),
                    "notification_method": "email"
                }
            }
            
        except Exception as e:
            return {
                "success": False,
                "message": f"Error notifying customer: {e}",
                "metadata": {}
            }
    
    async def _freeze_account(self, alert: Alert, context: Dict[str, Any]) -> Dict[str, Any]:
        """Freeze user account"""
        try:
            user_id = alert.user_id
            
            logger.warning(f"FREEZING ACCOUNT: {user_id}")
            
            return {
                "success": True,
                "message": f"Account for user {user_id} has been frozen",
                "metadata": {
                    "user_id": user_id,
                    "frozen_at": datetime.now().isoformat(),
                    "freeze_reason": alert.description
                }
            }
            
        except Exception as e:
            return {
                "success": False,
                "message": f"Error freezing account: {e}",
                "metadata": {}
            }
    
    async def _escalate_to_analyst(self, alert: Alert, context: Dict[str, Any]) -> Dict[str, Any]:
        """Escalate alert to fraud analyst"""
        try:
            logger.info(f"ESCALATING TO ANALYST: {alert.alert_id}")
            
            return {
                "success": True,
                "message": f"Alert {alert.alert_id} escalated to fraud analyst",
                "metadata": {
                    "alert_id": alert.alert_id,
                    "escalated_at": datetime.now().isoformat(),
                    "escalation_priority": alert.severity.value
                }
            }
            
        except Exception as e:
            return {
                "success": False,
                "message": f"Error escalating to analyst: {e}",
                "metadata": {}
            }
    
    async def _enhanced_monitoring(self, alert: Alert, context: Dict[str, Any]) -> Dict[str, Any]:
        """Enable enhanced monitoring for user"""
        try:
            user_id = alert.user_id
            
            logger.info(f"ENABLING ENHANCED MONITORING for user: {user_id}")
            
            return {
                "success": True,
                "message": f"Enhanced monitoring enabled for user {user_id}",
                "metadata": {
                    "user_id": user_id,
                    "monitoring_enabled_at": datetime.now().isoformat(),
                    "monitoring_duration": "24_hours",
                    "monitoring_level": "enhanced"
                }
            }
            
        except Exception as e:
            return {
                "success": False,
                "message": f"Error enabling enhanced monitoring: {e}",
                "metadata": {}
            }


class AlertRuleEngine:
    """Engine for evaluating alert rules"""
    
    def __init__(self):
        self.rules = {}
        self.alert_statistics = defaultdict(int)
        self.cooldown_periods = defaultdict(datetime)  # For preventing alert spam
    
    def add_rule(self, rule: AlertRule) -> None:
        """Add alert rule"""
        self.rules[rule.rule_id] = rule
        logger.info(f"Added alert rule: {rule.name}")
    
    def remove_rule(self, rule_id: str) -> bool:
        """Remove alert rule"""
        if rule_id in self.rules:
            del self.rules[rule_id]
            logger.info(f"Removed alert rule: {rule_id}")
            return True
        return False
    
    def get_active_rules(self) -> List[AlertRule]:
        """Get all active rules"""
        return [rule for rule in self.rules.values() if rule.is_active]
    
    def evaluate_rules(self, alert_data: Dict[str, Any]) -> Tuple[List[AlertRule], List[Alert]]:
        """Evaluate alert rules against data"""
        matched_rules = []
        alerts_to_create = []
        
        for rule in self.get_active_rules():
            if self._rule_matches(rule, alert_data):
                # Check cooldown period
                if self._is_in_cooldown(rule.rule_id):
                    continue
                
                matched_rules.append(rule)
                
                # Create alert
                alert = Alert(
                    alert_id=f"alert_{rule.rule_id}_{int(datetime.now().timestamp())}",
                    alert_type=rule.alert_type,
                    severity=rule.severity,
                    title=rule.name,
                    description=alert_data.get('description', 'No description available'),
                    transaction_id=alert_data.get('transaction_id', 'unknown'),
                    user_id=alert_data.get('user_id', 'unknown'),
                    risk_score=alert_data.get('risk_score', 0),
                    risk_factors=alert_data.get('risk_factors', []),
                    metadata=alert_data.get('metadata', {})
                )
                
                alerts_to_create.append(alert)
                
                # Set cooldown
                self.cooldown_periods[rule.rule_id] = datetime.now() + timedelta(minutes=5)
        
        return matched_rules, alerts_to_create
    
    def _rule_matches(self, rule: AlertRule, alert_data: Dict[str, Any]) -> bool:
        """Check if rule conditions match the data"""
        conditions = rule.conditions
        
        # Risk score condition
        if 'min_risk_score' in conditions:
            if alert_data.get('risk_score', 0) < conditions['min_risk_score']:
                return False
        
        if 'max_risk_score' in conditions:
            if alert_data.get('risk_score', 0) > conditions['max_risk_score']:
                return False
        
        # User ID condition
        if 'user_id_pattern' in conditions:
            import re
            user_id = alert_data.get('user_id', '')
            if not re.match(conditions['user_id_pattern'], user_id):
                return False
        
        # Risk factors condition
        if 'required_risk_factors' in conditions:
            risk_factors = alert_data.get('risk_factors', [])
            required_factors = conditions['required_risk_factors']
            if not all(factor in risk_factors for factor in required_factors):
                return False
        
        # Transaction amount condition
        if 'min_amount' in conditions:
            if alert_data.get('amount', 0) < conditions['min_amount']:
                return False
        
        # Time-based condition
        if 'time_range' in conditions:
            current_time = datetime.now()
            time_range = conditions['time_range']
            if 'start_hour' in time_range and 'end_hour' in time_range:
                current_hour = current_time.hour
                if not (time_range['start_hour'] <= current_hour <= time_range['end_hour']):
                    return False
        
        return True
    
    def _is_in_cooldown(self, rule_id: str) -> bool:
        """Check if rule is in cooldown period"""
        if rule_id in self.cooldown_periods:
            return datetime.now() < self.cooldown_periods[rule_id]
        return False
    
    def get_rule_statistics(self) -> Dict[str, Any]:
        """Get rule statistics"""
        return {
            'total_rules': len(self.rules),
            'active_rules': len(self.get_active_rules()),
            'rule_types': list(set(rule.alert_type.value for rule in self.rules.values())),
            'alert_statistics': dict(self.alert_statistics)
        }


class AutomatedAlertSystem:
    """Complete automated alert and blocking system"""
    
    def __init__(self):
        self.config = get_alert_config()
        self.monitoring_config = get_monitoring_config()
        
        # Initialize components
        self.email_sender = EmailAlertSender()
        self.slack_sender = SlackAlertSender()
        self.sms_sender = SMSSender()
        self.action_executor = ActionExecutor()
        self.rule_engine = AlertRuleEngine()
        
        # Redis for persistence
        self.redis_client = None
        self.kafka_producer = None
        
        # Active alerts tracking
        self.active_alerts = {}
        self.alert_history = deque(maxlen=10000)  # Keep last 10,000 alerts
        
        # Initialize default rules
        self._initialize_default_rules()
    
    async def initialize(self, redis_client: aioredis.Redis, 
                        kafka_producer: KafkaProducer = None) -> None:
        """Initialize the alert system"""
        self.redis_client = redis_client
        self.kafka_producer = kafka_producer
        
        # Load existing alerts from Redis
        await self._load_active_alerts()
        
        logger.info("Automated Alert System initialized")
    
    def _initialize_default_rules(self) -> None:
        """Initialize default alert rules"""
        
        # High risk transaction rule
        high_risk_rule = AlertRule(
            rule_id="high_risk_transaction",
            name="High Risk Transaction",
            alert_type=AlertType.HIGH_RISK_TRANSACTION,
            severity=AlertSeverity.HIGH,
            conditions={
                "min_risk_score": 80,
                "cooldown_minutes": 5
            },
            actions=[
                ActionType.BLOCK_TRANSACTION,
                ActionType.ESCALATE_TO_ANALYST,
                ActionType.ENHANCED_MONITORING
            ]
        )
        self.rule_engine.add_rule(high_risk_rule)
        
        # Velocity violation rule
        velocity_rule = AlertRule(
            rule_id="velocity_violation",
            name="Velocity Violation",
            alert_type=AlertType.VELOCITY_VIOLATION,
            severity=AlertSeverity.MEDIUM,
            conditions={
                "required_risk_factors": ["velocity_exceeded"],
                "cooldown_minutes": 10
            },
            actions=[
                ActionType.REQUIRE_VERIFICATION,
                ActionType.FLAG_FOR_REVIEW
            ]
        )
        self.rule_engine.add_rule(velocity_rule)
        
        # Blacklist hit rule
        blacklist_rule = AlertRule(
            rule_id="blacklist_hit",
            name="Blacklist Hit",
            alert_type=AlertType.BLACKLIST_HIT,
            severity=AlertSeverity.CRITICAL,
            conditions={
                "required_risk_factors": ["blacklisted_entity"],
                "cooldown_minutes": 1
            },
            actions=[
                ActionType.BLOCK_TRANSACTION,
                ActionType.FREEZE_ACCOUNT,
                ActionType.ESCALATE_TO_ANALYST
            ]
        )
        self.rule_engine.add_rule(blacklist_rule)
        
        logger.info("Default alert rules initialized")
    
    async def process_fraud_event(self, fraud_data: Dict[str, Any]) -> Dict[str, Any]:
        """Process a fraud detection event"""
        try:
            # Evaluate rules
            matched_rules, alerts_to_create = self.rule_engine.evaluate_rules(fraud_data)
            
            if not alerts_to_create:
                return {
                    "success": True,
                    "message": "No alerts triggered",
                    "alerts_created": 0,
                    "actions_executed": 0
                }
            
            alerts_created = []
            actions_executed = []
            
            # Create and process alerts
            for alert in alerts_to_create:
                # Store alert
                await self._store_alert(alert)
                alerts_created.append(alert)
                
                # Send notifications
                await self._send_notifications(alert)
                
                # Execute actions
                for rule in matched_rules:
                    for action_type in rule.actions:
                        action_result = await self.action_executor.execute_action(
                            action_type, alert, fraud_data
                        )
                        actions_executed.append(action_result)
                
                # Update statistics
                self.rule_engine.alert_statistics[alert.alert_type.value] += 1
            
            # Publish events
            await self._publish_alert_events(alerts_created)
            
            logger.info(f"Processed fraud event: {len(alerts_created)} alerts, "
                       f"{len(actions_executed)} actions")
            
            return {
                "success": True,
                "alerts_created": len(alerts_created),
                "actions_executed": len(actions_executed),
                "alert_ids": [alert.alert_id for alert in alerts_created],
                "action_results": [
                    {
                        "action_type": result.action_type.value,
                        "success": result.success,
                        "message": result.message
                    }
                    for result in actions_executed
                ]
            }
            
        except Exception as e:
            logger.error(f"Error processing fraud event: {e}")
            return {
                "success": False,
                "error": str(e)
            }
    
    async def _store_alert(self, alert: Alert) -> None:
        """Store alert in Redis and memory"""
        # Store in memory
        self.active_alerts[alert.alert_id] = alert
        self.alert_history.append(alert)
        
        # Store in Redis with expiration
        if self.redis_client:
            alert_data = json.dumps(asdict(alert), default=str)
            await self.redis_client.setex(
                f"alert:{alert.alert_id}",
                86400,  # 24 hours
                alert_data
            )
    
    async def _load_active_alerts(self) -> None:
        """Load active alerts from Redis"""
        if not self.redis_client:
            return
        
        try:
            # Get all alert keys
            alert_keys = await self.redis_client.keys("alert:*")
            
            for key in alert_keys:
                alert_data = await self.redis_client.get(key)
                if alert_data:
                    alert_dict = json.loads(alert_data)
                    alert = Alert(**alert_dict)
                    
                    # Convert timestamp strings back to datetime objects
                    alert.timestamp = datetime.fromisoformat(alert.timestamp)
                    if alert.resolved_at:
                        alert.resolved_at = datetime.fromisoformat(alert.resolved_at)
                    
                    self.active_alerts[alert.alert_id] = alert
                    self.alert_history.append(alert)
            
            logger.info(f"Loaded {len(self.active_alerts)} active alerts from Redis")
            
        except Exception as e:
            logger.error(f"Error loading active alerts: {e}")
    
    async def _send_notifications(self, alert: Alert) -> None:
        """Send notifications for alert"""
        # Email notifications
        if "email" in self.config.ALERT_CHANNELS:
            recipients = ["fraud-team@company.com"]  # Configure recipients
            await self.email_sender.send_alert_email(alert, recipients)
        
        # Slack notifications
        if "slack" in self.config.ALERT_CHANNELS:
            await self.slack_sender.send_alert_slack(alert)
        
        # SMS notifications for critical alerts
        if alert.severity == AlertSeverity.CRITICAL and "sms" in self.config.ALERT_CHANNELS:
            phone_numbers = ["+1234567890"]  # Configure phone numbers
            await self.sms_sender.send_alert_sms(alert, phone_numbers)
    
    async def _publish_alert_events(self, alerts: List[Alert]) -> None:
        """Publish alert events to Kafka"""
        if not self.kafka_producer:
            return
        
        try:
            for alert in alerts:
                event_data = {
                    "event_type": "fraud_alert",
                    "alert_id": alert.alert_id,
                    "alert_type": alert.alert_type.value,
                    "severity": alert.severity.value,
                    "transaction_id": alert.transaction_id,
                    "user_id": alert.user_id,
                    "risk_score": alert.risk_score,
                    "timestamp": alert.timestamp.isoformat()
                }
                
                self.kafka_producer.send('fraud-alerts', event_data)
                self.kafka_producer.flush()
            
        except Exception as e:
            logger.error(f"Error publishing alert events: {e}")
    
    async def resolve_alert(self, alert_id: str, resolution_notes: str = "") -> bool:
        """Resolve an alert"""
        try:
            if alert_id in self.active_alerts:
                alert = self.active_alerts[alert_id]
                alert.resolved = True
                alert.resolved_at = datetime.now()
                
                # Update in Redis
                if self.redis_client:
                    alert_data = json.dumps(asdict(alert), default=str)
                    await self.redis_client.setex(
                        f"alert:{alert_id}",
                        86400,  # Keep for 24 hours after resolution
                        alert_data
                    )
                
                logger.info(f"Alert {alert_id} resolved")
                return True
            else:
                logger.warning(f"Alert {alert_id} not found")
                return False
            
        except Exception as e:
            logger.error(f"Error resolving alert {alert_id}: {e}")
            return False
    
    def get_alert_statistics(self) -> Dict[str, Any]:
        """Get alert system statistics"""
        now = datetime.now()
        last_24h = now - timedelta(hours=24)
        last_7d = now - timedelta(days=7)
        
        # Calculate statistics
        recent_alerts = [a for a in self.alert_history if a.timestamp > last_24h]
        weekly_alerts = [a for a in self.alert_history if a.timestamp > last_7d]
        
        resolved_recent = [a for a in recent_alerts if a.resolved]
        
        severity_counts = {}
        type_counts = {}
        
        for alert in weekly_alerts:
            # Severity counts
            severity_counts[alert.severity.value] = severity_counts.get(alert.severity.value, 0) + 1
            
            # Type counts
            type_counts[alert.alert_type.value] = type_counts.get(alert.alert_type.value, 0) + 1
        
        return {
            "active_alerts": len(self.active_alerts),
            "total_alerts": len(self.alert_history),
            "recent_activity": {
                "last_24h_count": len(recent_alerts),
                "last_24h_resolved": len(resolved_recent),
                "last_7d_count": len(weekly_alerts),
                "resolution_rate": len(resolved_recent) / len(recent_alerts) if recent_alerts else 0
            },
            "severity_breakdown": severity_counts,
            "type_breakdown": type_counts,
            "rule_statistics": self.rule_engine.get_rule_statistics(),
            "action_statistics": {
                "total_actions": len(self.action_executor.action_history),
                "successful_actions": len([a for a in self.action_executor.action_history if a.success]),
                "failed_actions": len([a for a in self.action_executor.action_history if not a.success])
            }
        }
    
    def get_active_alerts(self, limit: int = 100) -> List[Dict[str, Any]]:
        """Get active alerts"""
        alerts = sorted(
            self.active_alerts.values(),
            key=lambda a: a.timestamp,
            reverse=True
        )[:limit]
        
        return [asdict(alert) for alert in alerts]


# Example usage and testing
if __name__ == "__main__":
    async def test_automated_alerts():
        """Test the automated alert system"""
        alert_system = AutomatedAlertSystem()
        
        # Sample fraud event
        fraud_event = {
            "transaction_id": "tx_001",
            "user_id": "user_123",
            "risk_score": 85,
            "risk_factors": ["high_amount", "velocity_exceeded"],
            "amount": 5000,
            "description": "High-risk transaction with velocity violation",
            "metadata": {
                "location": "suspicious",
                "device": "unknown"
            }
        }
        
        # Process fraud event
        result = await alert_system.process_fraud_event(fraud_event)
        
        print("Alert System Results:")
        print(f"Success: {result['success']}")
        print(f"Alerts Created: {result['alerts_created']}")
        print(f"Actions Executed: {result['actions_executed']}")
        print(f"Alert IDs: {result['alert_ids']}")
        
        # Get statistics
        stats = alert_system.get_alert_statistics()
        print(f"\nAlert Statistics:")
        print(f"Active Alerts: {stats['active_alerts']}")
        print(f"Recent Activity (24h): {stats['recent_activity']['last_24h_count']}")
    
    # Run test
    # asyncio.run(test_automated_alerts())