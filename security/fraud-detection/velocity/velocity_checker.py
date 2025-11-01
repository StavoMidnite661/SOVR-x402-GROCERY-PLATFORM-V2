"""
Velocity Checking and Transaction Limits System
Monitors transaction velocity and enforces limits
"""
import time
from typing import Dict, List, Tuple, Optional, Any, Set
from datetime import datetime, timedelta
from dataclasses import dataclass, asdict
from enum import Enum
import asyncio
import logging
from collections import defaultdict, deque
import numpy as np

import aioredis

from config.config import get_velocity_config, get_risk_scoring_config

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class LimitType(Enum):
    """Types of velocity limits"""
    TRANSACTIONS_PER_MINUTE = "transactions_per_minute"
    TRANSACTIONS_PER_HOUR = "transactions_per_hour"
    TRANSACTIONS_PER_DAY = "transactions_per_day"
    AMOUNT_PER_HOUR = "amount_per_hour"
    AMOUNT_PER_DAY = "amount_per_day"
    UNIQUE_ACCOUNTS_PER_HOUR = "unique_accounts_per_hour"


class ViolationType(Enum):
    """Types of velocity violations"""
    FREQUENCY = "frequency"
    AMOUNT = "amount"
    UNIQUENESS = "uniqueness"


@dataclass
class VelocityLimit:
    """Velocity limit definition"""
    limit_id: str
    user_id: str
    limit_type: LimitType
    threshold: float
    window_seconds: int
    description: str
    is_active: bool = True
    created_at: datetime = None
    
    def __post_init__(self):
        if self.created_at is None:
            self.created_at = datetime.now()


@dataclass
class VelocityViolation:
    """Velocity violation record"""
    violation_id: str
    user_id: str
    limit_id: str
    limit_type: LimitType
    violation_type: ViolationType
    current_value: float
    threshold: float
    window_start: datetime
    window_end: datetime
    transaction_ids: List[str]
    severity: str
    description: str
    timestamp: datetime


class VelocityTracker:
    """Tracks transaction velocity for users"""
    
    def __init__(self):
        self.config = get_velocity_config()
        self.risk_config = get_risk_scoring_config()
        
        # Velocity data storage
        self.user_transactions = defaultdict(lambda: defaultdict(deque))
        self.user_amounts = defaultdict(lambda: defaultdict(deque))
        self.user_unique_items = defaultdict(lambda: defaultdict(lambda: defaultdict(set)))
        self.violation_history = defaultdict(list)
        
        # Limits storage
        self.velocity_limits = defaultdict(list)
        self.custom_limits = {}
        
        # Redis for persistence
        self.redis_client = None
        
        # Initialize default limits
        self._initialize_default_limits()
    
    async def initialize(self, redis_client: aioredis.Redis) -> None:
        """Initialize with Redis connection"""
        self.redis_client = redis_client
    
    def _initialize_default_limits(self) -> None:
        """Initialize default velocity limits"""
        default_limits = [
            # Frequency limits
            VelocityLimit(
                limit_id="freq_per_min_default",
                user_id="*",  # Global limit
                limit_type=LimitType.TRANSACTIONS_PER_MINUTE,
                threshold=self.config.MAX_TRANSACTIONS_PER_MINUTE,
                window_seconds=60,
                description="Default transactions per minute limit"
            ),
            VelocityLimit(
                limit_id="amount_per_hour_default",
                user_id="*",
                limit_type=LimitType.AMOUNT_PER_HOUR,
                threshold=self.config.MAX_AMOUNT_PER_HOUR,
                window_seconds=3600,
                description="Default amount per hour limit"
            ),
        ]
        
        for limit in default_limits:
            self.velocity_limits[limit.user_id].append(limit)
    
    def _clean_old_data(self, user_id: str, window_seconds: int) -> None:
        """Clean data older than the specified window"""
        cutoff_time = datetime.now() - timedelta(seconds=window_seconds)
        
        # Clean transactions
        transactions = self.user_transactions[user_id]['timestamps']
        while transactions and transactions[0] < cutoff_time:
            transactions.popleft()
    
    def record_transaction(self, user_id: str, transaction_data: Dict[str, Any]) -> List[VelocityViolation]:
        """Record a transaction and check for violations"""
        current_time = datetime.fromisoformat(transaction_data['timestamp'])
        transaction_id = transaction_data['transaction_id']
        amount = transaction_data['amount']
        
        violations = []
        
        # Record transaction data
        self.user_transactions[user_id]['timestamps'].append(current_time)
        self.user_amounts[user_id]['amounts'].append(amount)
        
        # Check all applicable limits
        applicable_limits = self._get_applicable_limits(user_id)
        
        for limit in applicable_limits:
            if not limit.is_active:
                continue
            
            violation = self._check_limit_violation(
                user_id, transaction_id, current_time, amount, limit
            )
            
            if violation:
                violations.append(violation)
                self.violation_history[user_id].append(violation)
        
        return violations
    
    def _get_applicable_limits(self, user_id: str) -> List[VelocityLimit]:
        """Get limits applicable to user"""
        applicable = []
        
        # User-specific limits
        if user_id in self.velocity_limits:
            applicable.extend(self.velocity_limits[user_id])
        
        # Global limits
        if "*" in self.velocity_limits:
            applicable.extend(self.velocity_limits["*"])
        
        # Custom limits
        if user_id in self.custom_limits:
            applicable.extend(self.custom_limits[user_id])
        
        return applicable
    
    def _check_limit_violation(self, user_id: str, transaction_id: str, 
                             current_time: datetime, amount: float,
                             limit: VelocityLimit) -> Optional[VelocityViolation]:
        """Check if a specific limit is violated"""
        window_start = current_time - timedelta(seconds=limit.window_seconds)
        
        if limit.limit_type == LimitType.TRANSACTIONS_PER_MINUTE:
            return self._check_transaction_frequency_violation(
                user_id, transaction_id, current_time, limit, window_start
            )
        elif limit.limit_type == LimitType.AMOUNT_PER_HOUR:
            return self._check_amount_violation(
                user_id, transaction_id, current_time, amount, limit, window_start
            )
        
        return None
    
    def _check_transaction_frequency_violation(self, user_id: str, transaction_id: str,
                                             current_time: datetime, limit: VelocityLimit,
                                             window_start: datetime) -> Optional[VelocityViolation]:
        """Check transaction frequency violations"""
        self._clean_old_data(user_id, limit.window_seconds)
        
        # Count transactions in window
        transactions = self.user_transactions[user_id]['timestamps']
        current_count = len([t for t in transactions if t >= window_start])
        
        if current_count > limit.threshold:
            return VelocityViolation(
                violation_id=f"freq_{user_id}_{current_time.timestamp()}",
                user_id=user_id,
                limit_id=limit.limit_id,
                limit_type=limit.limit_type,
                violation_type=ViolationType.FREQUENCY,
                current_value=current_count,
                threshold=limit.threshold,
                window_start=window_start,
                window_end=current_time,
                transaction_ids=[transaction_id],
                severity="high" if current_count > limit.threshold * 1.5 else "medium",
                description=f"Transaction frequency exceeded: {current_count} > {limit.threshold} in {limit.window_seconds}s"
            )
        
        return None
    
    def _check_amount_violation(self, user_id: str, transaction_id: str,
                              current_time: datetime, current_amount: float,
                              limit: VelocityLimit, window_start: datetime) -> Optional[VelocityViolation]:
        """Check amount violations"""
        self._clean_old_data(user_id, limit.window_seconds)
        
        # Calculate total amount in window
        amounts = self.user_amounts[user_id]['amounts']
        timestamps = self.user_transactions[user_id]['timestamps']
        
        total_amount = current_amount
        
        # Add other amounts in window
        for i, timestamp in enumerate(timestamps):
            if timestamp >= window_start and timestamp < current_time:
                if i < len(amounts):
                    total_amount += amounts[i]
        
        if total_amount > limit.threshold:
            return VelocityViolation(
                violation_id=f"amount_{user_id}_{current_time.timestamp()}",
                user_id=user_id,
                limit_id=limit.limit_id,
                limit_type=limit.limit_type,
                violation_type=ViolationType.AMOUNT,
                current_value=total_amount,
                threshold=limit.threshold,
                window_start=window_start,
                window_end=current_time,
                transaction_ids=[transaction_id],
                severity="high" if total_amount > limit.threshold * 2 else "medium",
                description=f"Amount limit exceeded: ${total_amount:,.2f} > ${limit.threshold:,.2f} in {limit.window_seconds}s"
            )
        
        return None
    
    def add_custom_limit(self, user_id: str, limit: VelocityLimit) -> None:
        """Add custom velocity limit for user"""
        if user_id not in self.custom_limits:
            self.custom_limits[user_id] = []
        
        self.custom_limits[user_id].append(limit)
        logger.info(f"Added custom limit {limit.limit_id} for user {user_id}")
    
    def get_current_velocity(self, user_id: str, limit_type: LimitType) -> Dict[str, Any]:
        """Get current velocity metrics for user"""
        current_time = datetime.now()
        
        metrics = {
            'user_id': user_id,
            'limit_type': limit_type.value,
            'current_time': current_time.isoformat()
        }
        
        # Get all applicable limits
        applicable_limits = self._get_applicable_limits(user_id)
        relevant_limits = [l for l in applicable_limits if l.limit_type == limit_type]
        
        for limit in relevant_limits:
            window_start = current_time - timedelta(seconds=limit.window_seconds)
            
            if limit.limit_type in [LimitType.TRANSACTIONS_PER_MINUTE, 
                                  LimitType.TRANSACTIONS_PER_HOUR]:
                # Transaction frequency metrics
                transactions = self.user_transactions[user_id]['timestamps']
                current_count = len([t for t in transactions if t >= window_start])
                metrics[f'{limit.limit_id}_current_count'] = current_count
                metrics[f'{limit.limit_id}_threshold'] = limit.threshold
                metrics[f'{limit.limit_id}_remaining'] = max(0, limit.threshold - current_count)
            
            elif limit.limit_type == LimitType.AMOUNT_PER_HOUR:
                # Amount metrics
                amounts = self.user_amounts[user_id]['amounts']
                timestamps = self.user_transactions[user_id]['timestamps']
                
                total_amount = sum(
                    amounts[i] for i, timestamp in enumerate(timestamps)
                    if timestamp >= window_start
                )
                
                metrics[f'{limit.limit_id}_current_amount'] = total_amount
                metrics[f'{limit.limit_id}_threshold'] = limit.threshold
                metrics[f'{limit.limit_id}_remaining'] = max(0, limit.threshold - total_amount)
        
        return metrics
    
    def get_violation_history(self, user_id: str, hours_back: int = 24) -> List[VelocityViolation]:
        """Get violation history for user"""
        cutoff_time = datetime.now() - timedelta(hours=hours_back)
        
        violations = [
            v for v in self.violation_history[user_id]
            if v.timestamp >= cutoff_time
        ]
        
        return sorted(violations, key=lambda x: x.timestamp, reverse=True)
    
    def get_velocity_statistics(self) -> Dict[str, Any]:
        """Get velocity tracking statistics"""
        stats = {
            'total_users_tracked': len(self.user_transactions),
            'total_violations': sum(len(violations) for violations in self.violation_history.values()),
            'limits_configured': {
                'global_limits': len(self.velocity_limits.get("*", [])),
                'user_specific_limits': sum(len(limits) for user_id, limits in self.velocity_limits.items() if user_id != "*"),
                'custom_limits': sum(len(limits) for limits in self.custom_limits.values())
            }
        }
        
        return stats


class VelocityCheckingSystem:
    """Complete velocity checking system"""
    
    def __init__(self):
        self.velocity_tracker = VelocityTracker()
        self.config = get_velocity_config()
    
    async def initialize(self, redis_client: aioredis.Redis) -> None:
        """Initialize the velocity checking system"""
        await self.velocity_tracker.initialize(redis_client)
    
    def check_transaction_velocity(self, user_id: str, 
                                 transaction_data: Dict[str, Any]) -> Dict[str, Any]:
        """Check transaction velocity and limits"""
        # Record transaction and check for violations
        violations = self.velocity_tracker.record_transaction(user_id, transaction_data)
        
        result = {
            'user_id': user_id,
            'transaction_id': transaction_data['transaction_id'],
            'timestamp': transaction_data['timestamp'],
            'violations': [asdict(v) for v in violations],
            'velocity_metrics': self.velocity_tracker.get_current_velocity(user_id, 
                                                                           LimitType.TRANSACTIONS_PER_HOUR),
            'within_limits': len(violations) == 0,
            'action_required': len(violations) > 0
        }
        
        # Add recommendations based on violations
        if violations:
            result['recommendations'] = self._generate_violation_recommendations(violations)
            result['actions'] = self._determine_violation_actions(violations)
        else:
            result['recommendations'] = []
            result['actions'] = ['approve']
        
        return result
    
    def _generate_violation_recommendations(self, violations: List[VelocityViolation]) -> List[str]:
        """Generate recommendations based on violations"""
        recommendations = []
        
        for violation in violations:
            if violation.violation_type == ViolationType.FREQUENCY:
                recommendations.append("Review transaction frequency patterns")
            elif violation.violation_type == ViolationType.AMOUNT:
                recommendations.append("Verify transaction amounts with customer")
        
        return list(set(recommendations))
    
    def _determine_violation_actions(self, violations: List[VelocityViolation]) -> List[str]:
        """Determine actions based on violations"""
        actions = []
        
        high_severity_violations = [v for v in violations if v.severity == "high"]
        
        if high_severity_violations:
            actions = ["block_transaction", "notify_security"]
        elif violations:
            actions = ["flag_for_review"]
        
        return actions if actions else ["approve"]
    
    def get_user_velocity_profile(self, user_id: str) -> Dict[str, Any]:
        """Get comprehensive velocity profile for user"""
        violations = self.velocity_tracker.get_violation_history(user_id)
        
        # Calculate risk indicators
        recent_violations = [v for v in violations if 
                           (datetime.now() - v.timestamp).total_seconds() < 86400]
        
        risk_score = min(100, len(recent_violations) * 20)
        
        return {
            'user_id': user_id,
            'velocity_stats': self.velocity_tracker.get_velocity_statistics(),
            'recent_violations_count': len(recent_violations),
            'violation_history': [asdict(v) for v in violations[:10]],
            'risk_score': risk_score,
            'risk_level': 'high' if risk_score >= 80 else 'medium' if risk_score >= 50 else 'low'
        }
    
    def apply_dynamic_limits(self, user_id: str, risk_score: float) -> List[str]:
        """Apply dynamic limits based on risk score"""
        applied_limits = []
        
        if risk_score >= 90:
            # Very high risk - strict limits
            limit = VelocityLimit(
                limit_id=f"dynamic_strict_{user_id}",
                user_id=user_id,
                limit_type=LimitType.TRANSACTIONS_PER_HOUR,
                threshold=5,
                window_seconds=3600,
                description="Dynamic strict limit due to high risk"
            )
            self.velocity_tracker.add_custom_limit(user_id, limit)
            applied_limits.append("transactions_per_hour_strict")
        
        return applied_limits


# Example usage and testing
if __name__ == "__main__":
    async def test_velocity_checking():
        """Test the velocity checking system"""
        # Initialize system
        velocity_system = VelocityCheckingSystem()
        
        # Sample transaction
        transaction_data = {
            'transaction_id': 'tx_001',
            'user_id': 'user_123',
            'amount': 1500.0,
            'timestamp': datetime.now().isoformat(),
            'merchant_id': 'merchant_001',
            'device_id': 'device_001'
        }
        
        # Check velocity
        result = velocity_system.check_transaction_velocity('user_123', transaction_data)
        
        print("Velocity Check Results:")
        print(f"User: {result['user_id']}")
        print(f"Transaction: {result['transaction_id']}")
        print(f"Violations: {len(result['violations'])}")
        print(f"Within Limits: {result['within_limits']}")
        print(f"Actions: {result['actions']}")
    
    # Run test
    # asyncio.run(test_velocity_checking())