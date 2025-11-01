"""
Payment Gateway Integration System
Integrates with popular payment gateways for fraud detection
"""
import json
import time
from typing import Dict, List, Tuple, Optional, Any, Union
from datetime import datetime, timedelta
from dataclasses import dataclass, asdict
from enum import Enum
import asyncio
import logging
from abc import ABC, abstractmethod

import httpx
import aiohttp

from config.config import get_integration_config

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class GatewayType(Enum):
    """Supported payment gateway types"""
    STRIPE = "stripe"
    PAYPAL = "paypal"
    SQUARE = "square"
    AUTHORIZE_NET = "authorize_net"
    BRAINTREE = "braintree"


class GatewayResponse(Enum):
    """Gateway response types"""
    SUCCESS = "success"
    DECLINED = "declined"
    ERROR = "error"
    REVIEW = "review"
    FRAUD = "fraud"


@dataclass
class GatewayTransaction:
    """Transaction data for gateway processing"""
    transaction_id: str
    gateway_type: GatewayType
    amount: float
    currency: str
    customer_id: str
    payment_method_id: str
    billing_address: Dict[str, Any]
    shipping_address: Dict[str, Any]
    metadata: Dict[str, Any] = None
    
    def __post_init__(self):
        if self.metadata is None:
            self.metadata = {}


@dataclass
class GatewayRiskAssessment:
    """Risk assessment from gateway"""
    gateway_type: GatewayType
    risk_score: float
    risk_level: str
    fraud_indicators: List[str]
    recommendations: List[str]
    raw_response: Dict[str, Any]
    timestamp: datetime


class PaymentGatewayInterface(ABC):
    """Abstract interface for payment gateway integration"""
    
    def __init__(self, gateway_type: GatewayType):
        self.gateway_type = gateway_type
        self.config = get_integration_config()
    
    @abstractmethod
    async def assess_fraud_risk(self, transaction: GatewayTransaction) -> GatewayRiskAssessment:
        """Assess fraud risk for transaction"""
        pass
    
    @abstractmethod
    async def create_payment_intent(self, transaction: GatewayTransaction) -> Dict[str, Any]:
        """Create payment intent"""
        pass
    
    @abstractmethod
    async def confirm_payment(self, payment_intent_id: str) -> Dict[str, Any]:
        """Confirm payment"""
        pass
    
    @abstractmethod
    async def refund_payment(self, transaction_id: str, amount: Optional[float] = None) -> Dict[str, Any]:
        """Process refund"""
        pass


class StripeGateway(PaymentGatewayInterface):
    """Stripe payment gateway integration"""
    
    def __init__(self):
        super().__init__(GatewayType.STRIPE)
        self.api_key = self.config.STRIPE_API_KEY
        self.base_url = "https://api.stripe.com/v1"
        self.headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/x-www-form-urlencoded"
        }
    
    async def assess_fraud_risk(self, transaction: GatewayTransaction) -> GatewayRiskAssessment:
        """Assess fraud risk using Stripe Radar"""
        try:
            # Create a payment intent to assess risk
            payment_intent_data = {
                "amount": int(transaction.amount * 100),  # Convert to cents
                "currency": transaction.currency.lower(),
                "metadata[transaction_id]": transaction.transaction_id,
                "metadata[customer_id]": transaction.customer_id
            }
            
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/payment_intents",
                    headers=self.headers,
                    data=payment_intent_data,
                    timeout=10.0
                )
                
                if response.status_code == 200:
                    payment_intent = response.json()
                    
                    # Analyze Stripe's risk assessment
                    risk_indicators = []
                    recommendations = []
                    
                    # Check for high-risk indicators
                    if payment_intent.get("charges"):
                        for charge in payment_intent["charges"]["data"]:
                            outcome = charge.get("outcome", {})
                            if outcome.get("risk_level") in ["highest", "elevated"]:
                                risk_indicators.append(f"stripe_risk_level_{outcome.get('risk_level')}")
                    
                    # Check for review requirements
                    if payment_intent.get("status") == "requires_review":
                        risk_indicators.append("requires_manual_review")
                        recommendations.append("Manual review required by Stripe")
                    
                    # Calculate risk score based on Stripe indicators
                    risk_score = self._calculate_stripe_risk_score(payment_intent, risk_indicators)
                    
                    return GatewayRiskAssessment(
                        gateway_type=self.gateway_type,
                        risk_score=risk_score,
                        risk_level=self._map_stripe_risk_level(payment_intent),
                        fraud_indicators=risk_indicators,
                        recommendations=recommendations,
                        raw_response=payment_intent,
                        timestamp=datetime.now()
                    )
                else:
                    logger.error(f"Stripe API error: {response.status_code}")
                    return self._create_error_response("Stripe API error")
                    
        except Exception as e:
            logger.error(f"Error assessing Stripe risk: {e}")
            return self._create_error_response(str(e))
    
    async def create_payment_intent(self, transaction: GatewayTransaction) -> Dict[str, Any]:
        """Create Stripe payment intent"""
        try:
            payment_intent_data = {
                "amount": int(transaction.amount * 100),
                "currency": transaction.currency.lower(),
                "payment_method": transaction.payment_method_id,
                "confirmation_method": "manual",
                "confirm": "true" if transaction.amount < 100 else "false",  # Auto-confirm small amounts
                "metadata[transaction_id]": transaction.transaction_id,
                "metadata[customer_id]": transaction.customer_id
            }
            
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/payment_intents",
                    headers=self.headers,
                    data=payment_intent_data,
                    timeout=10.0
                )
                
                if response.status_code == 200:
                    return {
                        "success": True,
                        "payment_intent_id": response.json()["id"],
                        "status": response.json()["status"],
                        "client_secret": response.json().get("client_secret")
                    }
                else:
                    return {
                        "success": False,
                        "error": f"HTTP {response.status_code}: {response.text}"
                    }
                    
        except Exception as e:
            logger.error(f"Error creating Stripe payment intent: {e}")
            return {"success": False, "error": str(e)}
    
    async def confirm_payment(self, payment_intent_id: str) -> Dict[str, Any]:
        """Confirm Stripe payment intent"""
        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/payment_intents/{payment_intent_id}/confirm",
                    headers=self.headers,
                    timeout=10.0
                )
                
                if response.status_code == 200:
                    return {
                        "success": True,
                        "status": response.json()["status"],
                        "charges": response.json().get("charges", {}).get("data", [])
                    }
                else:
                    return {
                        "success": False,
                        "error": f"HTTP {response.status_code}: {response.text}"
                    }
                    
        except Exception as e:
            logger.error(f"Error confirming Stripe payment: {e}")
            return {"success": False, "error": str(e)}
    
    async def refund_payment(self, transaction_id: str, amount: Optional[float] = None) -> Dict[str, Any]:
        """Process Stripe refund"""
        try:
            refund_data = {
                "payment_intent": transaction_id
            }
            
            if amount:
                refund_data["amount"] = int(amount * 100)
            
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/refunds",
                    headers=self.headers,
                    data=refund_data,
                    timeout=10.0
                )
                
                if response.status_code == 200:
                    return {
                        "success": True,
                        "refund_id": response.json()["id"],
                        "amount": response.json()["amount"] / 100,
                        "status": response.json()["status"]
                    }
                else:
                    return {
                        "success": False,
                        "error": f"HTTP {response.status_code}: {response.text}"
                    }
                    
        except Exception as e:
            logger.error(f"Error processing Stripe refund: {e}")
            return {"success": False, "error": str(e)}
    
    def _calculate_stripe_risk_score(self, payment_intent: Dict[str, Any], 
                                   risk_indicators: List[str]) -> float:
        """Calculate risk score based on Stripe response"""
        base_score = 20  # Base score for using Stripe
        
        # Adjust based on risk indicators
        for indicator in risk_indicators:
            if "highest" in indicator:
                base_score += 60
            elif "elevated" in indicator:
                base_score += 40
            elif "review" in indicator:
                base_score += 30
        
        # Adjust based on payment intent status
        status = payment_intent.get("status")
        if status == "requires_action":
            base_score += 20
        elif status == "requires_review":
            base_score += 50
        
        return min(100, base_score)
    
    def _map_stripe_risk_level(self, payment_intent: Dict[str, Any]) -> str:
        """Map Stripe risk level to our risk levels"""
        if payment_intent.get("charges"):
            for charge in payment_intent["charges"]["data"]:
                outcome = charge.get("outcome", {})
                risk_level = outcome.get("risk_level")
                
                if risk_level == "highest":
                    return "critical"
                elif risk_level == "elevated":
                    return "high"
                elif risk_level == "normal":
                    return "medium"
                else:
                    return "low"
        
        return "medium"  # Default
    
    def _create_error_response(self, error_message: str) -> GatewayRiskAssessment:
        """Create error response"""
        return GatewayRiskAssessment(
            gateway_type=self.gateway_type,
            risk_score=75,  # Conservative high risk on error
            risk_level="high",
            fraud_indicators=["gateway_error"],
            recommendations=["Manual review required due to gateway error"],
            raw_response={"error": error_message},
            timestamp=datetime.now()
        )


class PayPalGateway(PaymentGatewayInterface):
    """PayPal payment gateway integration"""
    
    def __init__(self):
        super().__init__(GatewayType.PAYPAL)
        self.client_id = self.config.PAYPAL_CLIENT_ID
        self.client_secret = self.config.PAYPAL_CLIENT_SECRET
        self.base_url = "https://api-m.sandbox.paypal.com"  # Use sandbox for testing
        self.access_token = None
        self.token_expiry = None
    
    async def _get_access_token(self) -> str:
        """Get PayPal access token"""
        if self.access_token and self.token_expiry and datetime.now() < self.token_expiry:
            return self.access_token
        
        try:
            auth = httpx.BasicAuth(self.client_id, self.client_secret)
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/v1/oauth2/token",
                    auth=auth,
                    data={"grant_type": "client_credentials"},
                    timeout=10.0
                )
                
                if response.status_code == 200:
                    token_data = response.json()
                    self.access_token = token_data["access_token"]
                    self.token_expiry = datetime.now() + timedelta(seconds=token_data.get("expires_in", 3600))
                    return self.access_token
                else:
                    raise Exception(f"Failed to get PayPal token: {response.status_code}")
                    
        except Exception as e:
            logger.error(f"Error getting PayPal access token: {e}")
            raise
    
    async def assess_fraud_risk(self, transaction: GatewayTransaction) -> GatewayRiskAssessment:
        """Assess fraud risk using PayPal Fraud Protection"""
        try:
            access_token = await self._get_access_token()
            headers = {
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json"
            }
            
            # Create order for risk assessment
            order_data = {
                "intent": "CAPTURE",
                "purchase_units": [{
                    "amount": {
                        "currency_code": transaction.currency,
                        "value": str(transaction.amount)
                    },
                    "reference_id": transaction.transaction_id
                }],
                "payment_source": {
                    "paypal": {
                        "experience_context": {
                            "return_url": "https://example.com/success",
                            "cancel_url": "https://example.com/cancel"
                        }
                    }
                }
            }
            
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/v2/checkout/orders",
                    headers=headers,
                    json=order_data,
                    timeout=10.0
                )
                
                if response.status_code == 201:
                    order = response.json()
                    
                    # Analyze PayPal's fraud indicators
                    risk_indicators = []
                    recommendations = []
                    
                    # PayPal has built-in fraud protection, so we assume moderate risk
                    risk_indicators.append("paypal_protection_enabled")
                    
                    risk_score = self._calculate_paypal_risk_score(order)
                    
                    return GatewayRiskAssessment(
                        gateway_type=self.gateway_type,
                        risk_score=risk_score,
                        risk_level="medium",  # PayPal typically provides good protection
                        fraud_indicators=risk_indicators,
                        recommendations=recommendations,
                        raw_response=order,
                        timestamp=datetime.now()
                    )
                else:
                    logger.error(f"PayPal API error: {response.status_code}")
                    return self._create_error_response("PayPal API error")
                    
        except Exception as e:
            logger.error(f"Error assessing PayPal risk: {e}")
            return self._create_error_response(str(e))
    
    async def create_payment_intent(self, transaction: GatewayTransaction) -> Dict[str, Any]:
        """Create PayPal order"""
        try:
            access_token = await self._get_access_token()
            headers = {
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json"
            }
            
            order_data = {
                "intent": "CAPTURE",
                "purchase_units": [{
                    "amount": {
                        "currency_code": transaction.currency,
                        "value": str(transaction.amount)
                    },
                    "reference_id": transaction.transaction_id,
                    "payee": {
                        "merchant_id": "merchant_id_example"  # Replace with actual merchant ID
                    }
                }],
                "application_context": {
                    "return_url": "https://example.com/success",
                    "cancel_url": "https://example.com/cancel"
                }
            }
            
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/v2/checkout/orders",
                    headers=headers,
                    json=order_data,
                    timeout=10.0
                )
                
                if response.status_code == 201:
                    order = response.json()
                    return {
                        "success": True,
                        "order_id": order["id"],
                        "status": order["status"],
                        "approval_url": next(
                            (link["href"] for link in order["links"] if link["rel"] == "approve"),
                            None
                        )
                    }
                else:
                    return {
                        "success": False,
                        "error": f"HTTP {response.status_code}: {response.text}"
                    }
                    
        except Exception as e:
            logger.error(f"Error creating PayPal order: {e}")
            return {"success": False, "error": str(e)}
    
    async def confirm_payment(self, order_id: str) -> Dict[str, Any]:
        """Capture PayPal order"""
        try:
            access_token = await self._get_access_token()
            headers = {
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json"
            }
            
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/v2/checkout/orders/{order_id}/capture",
                    headers=headers,
                    timeout=10.0
                )
                
                if response.status_code == 201:
                    capture = response.json()
                    return {
                        "success": True,
                        "status": capture["status"],
                        "capture_id": capture["purchase_units"][0]["payments"]["captures"][0]["id"]
                    }
                else:
                    return {
                        "success": False,
                        "error": f"HTTP {response.status_code}: {response.text}"
                    }
                    
        except Exception as e:
            logger.error(f"Error capturing PayPal payment: {e}")
            return {"success": False, "error": str(e)}
    
    async def refund_payment(self, transaction_id: str, amount: Optional[float] = None) -> Dict[str, Any]:
        """Process PayPal refund"""
        try:
            access_token = await self._get_access_token()
            headers = {
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json"
            }
            
            refund_data = {}
            if amount:
                refund_data["amount"] = {
                    "value": str(amount),
                    "currency_code": "USD"  # Should be transaction currency
                }
            
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/v2/payments/captures/{transaction_id}/refund",
                    headers=headers,
                    json=refund_data,
                    timeout=10.0
                )
                
                if response.status_code == 201:
                    refund = response.json()
                    return {
                        "success": True,
                        "refund_id": refund["id"],
                        "status": refund["status"]
                    }
                else:
                    return {
                        "success": False,
                        "error": f"HTTP {response.status_code}: {response.text}"
                    }
                    
        except Exception as e:
            logger.error(f"Error processing PayPal refund: {e}")
            return {"success": False, "error": str(e)}
    
    def _calculate_paypal_risk_score(self, order: Dict[str, Any]) -> float:
        """Calculate risk score based on PayPal response"""
        # PayPal has built-in fraud protection, so we assign moderate risk
        base_score = 25
        
        # Adjust based on order characteristics
        if order.get("status") == "CREATED":
            base_score += 10
        
        return min(100, base_score)
    
    def _create_error_response(self, error_message: str) -> GatewayRiskAssessment:
        """Create error response"""
        return GatewayRiskAssessment(
            gateway_type=self.gateway_type,
            risk_score=75,
            risk_level="high",
            fraud_indicators=["gateway_error"],
            recommendations=["Manual review required due to gateway error"],
            raw_response={"error": error_message},
            timestamp=datetime.now()
        )


class SquareGateway(PaymentGatewayInterface):
    """Square payment gateway integration"""
    
    def __init__(self):
        super().__init__(GatewayType.SQUARE)
        self.application_id = self.config.SQUARE_APPLICATION_ID
        self.access_token = self.config.SQUARE_ACCESS_TOKEN
        self.base_url = "https://connect.squareup.com/v2"
        self.headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
            "Square-Version": "2023-10-18"
        }
    
    async def assess_fraud_risk(self, transaction: GatewayTransaction) -> GatewayRiskAssessment:
        """Assess fraud risk using Square"""
        try:
            # Create payment for risk assessment
            payment_data = {
                "source_id": transaction.payment_method_id,
                "amount_money": {
                    "amount": int(transaction.amount * 100),
                    "currency": transaction.currency
                },
                "idempotency_key": transaction.transaction_id,
                "autocomplete": False,  # Don't complete immediately for risk assessment
                "location_id": "LOCATION_ID",  # Replace with actual location ID
                "reference_id": transaction.transaction_id,
                "note": f"Risk assessment for {transaction.transaction_id}"
            }
            
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/payments",
                    headers=self.headers,
                    json=payment_data,
                    timeout=10.0
                )
                
                if response.status_code == 200:
                    payment = response.json()
                    
                    # Analyze Square's fraud detection
                    risk_indicators = []
                    recommendations = []
                    
                    status = payment.get("payment", {}).get("status")
                    if status == "APPROVED":
                        risk_score = 30  # Low risk for approved payments
                        risk_level = "low"
                    elif status == "PENDING":
                        risk_score = 60  # Medium risk for pending payments
                        risk_level = "medium"
                        risk_indicators.append("payment_pending_review")
                        recommendations.append("Wait for payment completion")
                    else:
                        risk_score = 80  # Higher risk for other statuses
                        risk_level = "high"
                        risk_indicators.append(f"payment_status_{status}")
                        recommendations.append("Manual review required")
                    
                    return GatewayRiskAssessment(
                        gateway_type=self.gateway_type,
                        risk_score=risk_score,
                        risk_level=risk_level,
                        fraud_indicators=risk_indicators,
                        recommendations=recommendations,
                        raw_response=payment,
                        timestamp=datetime.now()
                    )
                else:
                    logger.error(f"Square API error: {response.status_code}")
                    return self._create_error_response("Square API error")
                    
        except Exception as e:
            logger.error(f"Error assessing Square risk: {e}")
            return self._create_error_response(str(e))
    
    async def create_payment_intent(self, transaction: GatewayTransaction) -> Dict[str, Any]:
        """Create Square payment"""
        try:
            payment_data = {
                "source_id": transaction.payment_method_id,
                "amount_money": {
                    "amount": int(transaction.amount * 100),
                    "currency": transaction.currency
                },
                "idempotency_key": transaction.transaction_id,
                "autocomplete": True,
                "location_id": "LOCATION_ID",  # Replace with actual location ID
                "reference_id": transaction.transaction_id,
                "note": f"Payment for {transaction.transaction_id}"
            }
            
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/payments",
                    headers=self.headers,
                    json=payment_data,
                    timeout=10.0
                )
                
                if response.status_code == 200:
                    payment = response.json()
                    return {
                        "success": True,
                        "payment_id": payment["payment"]["id"],
                        "status": payment["payment"]["status"],
                        "receipt_url": payment["payment"].get("receipt_url")
                    }
                else:
                    return {
                        "success": False,
                        "error": f"HTTP {response.status_code}: {response.text}"
                    }
                    
        except Exception as e:
            logger.error(f"Error creating Square payment: {e}")
            return {"success": False, "error": str(e)}
    
    async def confirm_payment(self, payment_id: str) -> Dict[str, Any]:
        """Square payments are auto-completed, so this is a no-op"""
        return {
            "success": True,
            "status": "COMPLETED",
            "message": "Square payments are automatically completed"
        }
    
    async def refund_payment(self, transaction_id: str, amount: Optional[float] = None) -> Dict[str, Any]:
        """Process Square refund"""
        try:
            refund_data = {
                "idempotency_key": f"refund_{transaction_id}_{int(time.time())}",
                "payment_id": transaction_id,
                "reason": "Customer requested refund"
            }
            
            if amount:
                refund_data["amount_money"] = {
                    "amount": int(amount * 100),
                    "currency": "USD"  # Should be transaction currency
                }
            
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/refunds",
                    headers=self.headers,
                    json=refund_data,
                    timeout=10.0
                )
                
                if response.status_code == 200:
                    refund = response.json()
                    return {
                        "success": True,
                        "refund_id": refund["refund"]["id"],
                        "status": refund["refund"]["status"],
                        "amount": refund["refund"]["amount_money"]["amount"] / 100
                    }
                else:
                    return {
                        "success": False,
                        "error": f"HTTP {response.status_code}: {response.text}"
                    }
                    
        except Exception as e:
            logger.error(f"Error processing Square refund: {e}")
            return {"success": False, "error": str(e)}
    
    def _create_error_response(self, error_message: str) -> GatewayRiskAssessment:
        """Create error response"""
        return GatewayRiskAssessment(
            gateway_type=self.gateway_type,
            risk_score=75,
            risk_level="high",
            fraud_indicators=["gateway_error"],
            recommendations=["Manual review required due to gateway error"],
            raw_response={"error": error_message},
            timestamp=datetime.now()
        )


class PaymentGatewayManager:
    """Manages multiple payment gateway integrations"""
    
    def __init__(self):
        self.gateways = {
            GatewayType.STRIPE: StripeGateway(),
            GatewayType.PAYPAL: PayPalGateway(),
            GatewayType.SQUARE: SquareGateway(),
            # Add more gateways as needed
        }
    
    def get_gateway(self, gateway_type: GatewayType) -> Optional[PaymentGatewayInterface]:
        """Get gateway instance by type"""
        return self.gateways.get(gateway_type)
    
    async def assess_fraud_risk_multi_gateway(self, transaction: GatewayTransaction,
                                            gateway_types: List[GatewayType]) -> Dict[str, Any]:
        """Assess fraud risk using multiple gateways"""
        risk_assessments = []
        
        for gateway_type in gateway_types:
            gateway = self.get_gateway(gateway_type)
            if gateway:
                try:
                    assessment = await gateway.assess_fraud_risk(transaction)
                    risk_assessments.append(asdict(assessment))
                except Exception as e:
                    logger.error(f"Error assessing risk with {gateway_type.value}: {e}")
                    risk_assessments.append({
                        "gateway_type": gateway_type.value,
                        "error": str(e)
                    })
        
        # Combine assessments
        combined_score = self._combine_risk_scores(risk_assessments)
        combined_level = self._map_combined_risk_level(combined_score)
        
        # Collect all recommendations
        all_recommendations = []
        for assessment in risk_assessments:
            if "recommendations" in assessment:
                all_recommendations.extend(assessment["recommendations"])
        
        # Remove duplicates
        unique_recommendations = list(set(all_recommendations))
        
        return {
            "transaction_id": transaction.transaction_id,
            "gateway_assessments": risk_assessments,
            "combined_risk": {
                "score": combined_score,
                "level": combined_level
            },
            "recommendations": unique_recommendations,
            "timestamp": datetime.now().isoformat()
        }
    
    async def process_payment(self, transaction: GatewayTransaction,
                            gateway_type: GatewayType) -> Dict[str, Any]:
        """Process payment through specified gateway"""
        gateway = self.get_gateway(gateway_type)
        if not gateway:
            return {"success": False, "error": f"Gateway {gateway_type.value} not supported"}
        
        try:
            # Create payment intent
            intent_result = await gateway.create_payment_intent(transaction)
            
            if not intent_result.get("success"):
                return intent_result
            
            # If auto-confirmation is enabled, confirm payment
            if transaction.amount < 100:  # Auto-confirm small amounts
                payment_intent_id = intent_result.get("payment_intent_id") or intent_result.get("order_id")
                confirm_result = await gateway.confirm_payment(payment_intent_id)
                
                return {
                    "success": confirm_result.get("success", False),
                    "payment_intent_id": payment_intent_id,
                    "confirmation": confirm_result,
                    "intent": intent_result
                }
            
            return {
                "success": True,
                "payment_intent_id": intent_result.get("payment_intent_id"),
                "status": intent_result.get("status"),
                "requires_action": "client_secret" in intent_result,
                "intent": intent_result
            }
            
        except Exception as e:
            logger.error(f"Error processing payment: {e}")
            return {"success": False, "error": str(e)}
    
    async def refund_payment(self, transaction_id: str, gateway_type: GatewayType,
                           amount: Optional[float] = None) -> Dict[str, Any]:
        """Process refund through specified gateway"""
        gateway = self.get_gateway(gateway_type)
        if not gateway:
            return {"success": False, "error": f"Gateway {gateway_type.value} not supported"}
        
        try:
            return await gateway.refund_payment(transaction_id, amount)
        except Exception as e:
            logger.error(f"Error processing refund: {e}")
            return {"success": False, "error": str(e)}
    
    def _combine_risk_scores(self, assessments: List[Dict[str, Any]]) -> float:
        """Combine risk scores from multiple gateways"""
        valid_scores = []
        
        for assessment in assessments:
            if "risk_score" in assessment and assessment["risk_score"] is not None:
                valid_scores.append(assessment["risk_score"])
        
        if not valid_scores:
            return 75  # Conservative high risk if no valid scores
        
        # Use maximum score (most conservative)
        return max(valid_scores)
    
    def _map_combined_risk_level(self, score: float) -> str:
        """Map combined risk score to risk level"""
        if score >= 80:
            return "critical"
        elif score >= 60:
            return "high"
        elif score >= 40:
            return "medium"
        else:
            return "low"
    
    def get_supported_gateways(self) -> List[GatewayType]:
        """Get list of supported gateway types"""
        return list(self.gateways.keys())


# Example usage and testing
if __name__ == "__main__":
    async def test_payment_gateway_integration():
        """Test payment gateway integration"""
        manager = PaymentGatewayManager()
        
        # Create sample transaction
        transaction = GatewayTransaction(
            transaction_id="tx_001",
            gateway_type=GatewayType.STRIPE,
            amount=99.99,
            currency="USD",
            customer_id="cus_123",
            payment_method_id="pm_123",
            billing_address={
                "line1": "123 Main St",
                "city": "San Francisco",
                "state": "CA",
                "postal_code": "94102",
                "country": "US"
            },
            shipping_address={
                "line1": "456 Oak Ave",
                "city": "San Francisco",
                "state": "CA",
                "postal_code": "94102",
                "country": "US"
            },
            metadata={"source": "web"}
        )
        
        # Test fraud risk assessment
        print("Testing fraud risk assessment...")
        risk_assessment = await manager.assess_fraud_risk_multi_gateway(
            transaction, [GatewayType.STRIPE]
        )
        
        print(f"Combined Risk Score: {risk_assessment['combined_risk']['score']}")
        print(f"Risk Level: {risk_assessment['combined_risk']['level']}")
        print(f"Recommendations: {risk_assessment['recommendations']}")
        
        # Test payment processing (commented out to avoid actual charges)
        # print("\nTesting payment processing...")
        # payment_result = await manager.process_payment(transaction, GatewayType.STRIPE)
        # print(f"Payment Success: {payment_result['success']}")
    
    # Run test
    # asyncio.run(test_payment_gateway_integration())