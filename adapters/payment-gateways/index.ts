/**
 * Payment Gateway Adapters - Main Export
 * Universal payment gateway integration for Checkout System
 */

export * from './types/index';
export * from './shared/base.interface';

// Gateway Adapters
export { StripeConnectAdapter } from './stripe/stripe-adapter';
export { PayPalCommerceAdapter } from './paypal/paypal-adapter';
export { SquareAPIAdapter } from './square/square-adapter';

// Universal Manager
export { UniversalPaymentGatewayManager } from './universal-gateway-manager';

// Utility Classes
export { SecurityUtils } from './utils/security';
export { WebhookValidator, WebhookEventBuilder, WebhookProcessor } from './utils/webhooks';
export { SettlementEngineClient, SettlementCoordinator } from './utils/settlement';

// Gateway Instance Type
export type { GatewayInstance } from './universal-gateway-manager';