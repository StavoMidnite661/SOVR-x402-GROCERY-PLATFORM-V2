# Universal Payment Gateway Adapters

A comprehensive, PCI DSS compliant payment gateway integration system supporting Stripe Connect, PayPal Commerce, and Square APIs for universal checkout.

## Features

- **Multi-Gateway Support**: Stripe Connect, PayPal Commerce, Square APIs
- **PCI DSS Compliance**: Tokenization, encryption, and secure data handling
- **Automatic Failover**: Seamless fallback between gateways
- **Real-time Balance Verification**: Cross-gateway balance consolidation
- **Webhook Processing**: Unified webhook handling with signature validation
- **Settlement Engine Integration**: Automated settlement coordination
- **Multi-Currency Support**: Exchange rates and currency validation
- **Chargeback Management**: Dispute handling and evidence submission
- **Comprehensive Security**: AES-256-GCM encryption, HMAC validation

## Architecture

```
adapters/payment-gateways/
├── types/                 # TypeScript type definitions
├── shared/                # Base interfaces and utilities
├── stripe/               # Stripe Connect adapter
├── paypal/               # PayPal Commerce adapter
├── square/               # Square API adapter
├── utils/                # Security, webhooks, settlement utilities
├── universal-gateway-manager.ts  # Main coordinator
└── index.ts              # Main exports
```

## Quick Start

### 1. Environment Configuration

```bash
# Stripe Connect
STRIPE_SECRET_KEY=sk_test_...
STRIPE_CLIENT_ID=ca_...
STRIPE_MERCHANT_ID=acct_...
STRIPE_WEBHOOK_SECRET=whsec_...

# PayPal Commerce
PAYPAL_CLIENT_ID=your_client_id
PAYPAL_CLIENT_SECRET=your_client_secret
PAYPAL_WEBHOOK_ID=your_webhook_id

# Square API
SQUARE_ACCESS_TOKEN=sq0atp-...
SQUARE_APPLICATION_ID=sandbox-sq0idb-...
SQUARE_MERCHANT_ID=LOCATION_ID
SQUARE_WEBHOOK_SIGNATURE_KEY=your_signature_key

# Settlement Engine
SETTLEMENT_ENGINE_ENDPOINT=http://localhost:8080
SETTLEMENT_ENGINE_API_KEY=your_api_key

# Business Settings
BUSINESS_NAME="Your Business Name"
NODE_ENV=development
```

### 2. Basic Usage

```typescript
import { UniversalPaymentGatewayManager } from './adapters/payment-gateways';

// Initialize the manager
const gatewayManager = new UniversalPaymentGatewayManager();

// Process a payment with automatic failover
const paymentRequest = {
  amount: 2999, // $29.99 in cents
  currency: 'USD',
  orderId: 'order_12345',
  customerId: 'customer_789',
  description: 'Premium Subscription',
  metadata: {
    product: 'subscription',
    plan: 'premium'
  }
};

const paymentResponse = await gatewayManager.processPayment(paymentRequest);

if (paymentResponse.status === PaymentStatus.SUCCEEDED) {
  console.log(`Payment successful: ${paymentResponse.id}`);
} else {
  console.error(`Payment failed: ${paymentResponse.error?.message}`);
}
```

### 3. Get Optimal Gateway

```typescript
// Find the best gateway for a payment
const optimalGateway = await gatewayManager.getOptimalGateway(
  2999,           // amount
  'USD',          // currency
  'card',         // payment method
  'US'            // customer location
);

if (optimalGateway) {
  console.log(`Using ${optimalGateway} for payment`);
}
```

### 4. Handle Refunds

```typescript
const refundRequest = {
  paymentId: 'pi_1234567890',  // Original payment ID
  amount: 1500,                // $15.00 refund
  currency: 'USD',
  reason: 'customer_requested',
  metadata: {
    reason_code: 'duplicate'
  }
};

const refundResponse = await gatewayManager.processRefund(refundRequest);
```

### 5. Webhook Handling

```typescript
// Handle Stripe webhook
const stripeEvents = await gatewayManager.handleWebhook(
  'stripe',
  webhookPayload,
  webhookSignature
);

// Handle PayPal webhook
const paypalEvents = await gatewayManager.handleWebhook(
  'paypal',
  webhookPayload,
  webhookSignature
);

// Process each event
for (const event of stripeEvents) {
  await gatewayManager.getGateway('stripe')?.adapter.processWebhookEvent(event);
}
```

## Gateway-Specific Usage

### Stripe Connect

```typescript
import { StripeConnectAdapter } from './adapters/payment-gateways/stripe/stripe-adapter';

const stripeAdapter = new StripeConnectAdapter(
  {
    secretKey: 'sk_test_...',
    clientId: 'ca_...',
    merchantId: 'acct_...',
    environment: 'sandbox',
    redirectUri: 'https://yourapp.com/stripe/callback'
  },
  settlementEngineConfig,
  webhookConfig
);

// OAuth flow
const oauthUrl = await stripeAdapter.getOAuthUrl([
  'read_write',
  'express'
]);

// Handle OAuth callback
const credentials = await stripeAdapter.handleOAuthCallback(code);

// Create connected account
const accountInfo = await stripeAdapter.getAccountInfo();
```

### PayPal Commerce

```typescript
import { PayPalCommerceAdapter } from './adapters/payment-gateways/paypal/paypal-adapter';

const paypalAdapter = new PayPalCommerceAdapter(
  {
    clientId: 'your_client_id',
    clientSecret: 'your_client_secret',
    environment: 'sandbox',
    brandName: 'Your Business'
  },
  settlementEngineConfig,
  webhookConfig
);

// OAuth flow
const oauthUrl = await paypalAdapter.getOAuthUrl();

// Handle payment with PayPal
const payment = await paypalAdapter.processPayment({
  amount: 2999,
  currency: 'USD',
  orderId: 'order_123',
  description: 'Product Purchase'
});

// Handle disputes
const chargebacks = await paypalAdapter.getChargebacks({
  startTime: '2024-01-01',
  endTime: '2024-12-31'
});
```

### Square API

```typescript
import { SquareAPIAdapter } from './adapters/payment-gateways/square/square-adapter';

const squareAdapter = new SquareAPIAdapter(
  {
    accessToken: 'sq0atp-...',
    applicationId: 'sandbox-sq0idb-...',
    environment: 'sandbox',
    businessName: 'Your Business'
  },
  settlementEngineConfig,
  webhookConfig
);

// OAuth flow
const oauthUrl = await squareAdapter.getOAuthUrl();

// Process payment
const payment = await squareAdapter.processPayment({
  amount: 2999,
  currency: 'USD',
  orderId: 'order_123',
  description: 'POS Sale',
  metadata: {
    sourceId: 'cnon:card-nonce-ok'  // From Square Web Payments SDK
  }
});

// Handle settlements
const settlements = await squareAdapter.getSettlements({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-12-31')
});
```

## Security Features

### PCI DSS Compliance

All adapters implement PCI DSS Level 1 compliance:

- **Tokenization**: Sensitive data is tokenized before storage
- **Encryption**: AES-256-GCM encryption for sensitive data
- **Audit Logging**: Comprehensive audit trails for all operations
- **Access Controls**: Strict access control mechanisms

```typescript
// Tokenize sensitive data
const token = await adapter.tokenizeSensitiveData({
  cardNumber: '4111111111111111',
  cvv: '123'
});

// Validate compliance
const compliance = await adapter.validateCompliance();
console.log('PCI Compliant:', compliance.compliant);
```

### Webhook Security

Webhook signatures are validated using HMAC-SHA256:

```typescript
// Validate webhook signature
const isValid = adapter.validateWebhookSignature(
  JSON.stringify(payload),
  signature
);

if (!isValid) {
  throw new Error('Invalid webhook signature');
}
```

## Multi-Currency Support

```typescript
// Get supported currencies
const currencies = await adapter.getSupportedCurrencies();

// Get exchange rates
const rates = await adapter.getExchangeRates('USD');

// Convert amount
const eurAmount = await adapter.convertAmount(
  2999,  // $29.99
  'USD',
  'EUR'
);
```

## Settlement Integration

```typescript
// Get consolidated settlements
const settlements = await gatewayManager.getConsolidatedSettlements({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-12-31')
});

// Request manual settlement
const settlement = await adapter.requestManualSettlement(
  50000,  // $500.00
  'USD'
);
```

## Chargeback Management

```typescript
// Get all chargebacks
const chargebacks = await gatewayManager.getConsolidatedChargebacks({
  status: 'OPEN',
  startDate: new Date('2024-01-01')
});

// Respond to chargeback
await adapter.respondToChargeback(
  'dispute_123',
  'Transaction was authorized and delivered as promised.'
);
```

## Health Monitoring

```typescript
// Perform health check
const healthStatus = await gatewayManager.performHealthCheck();
console.log('Gateway Health:', healthStatus);

// Get consolidated metrics
const metrics = await gatewayManager.getConsolidatedMetrics();
console.log('Total Success Rate:', metrics.overall.successRate);
```

## Error Handling

```typescript
try {
  const payment = await gatewayManager.processPayment(request);
  
  if (payment.status === PaymentStatus.FAILED) {
    console.error('Payment failed:', payment.error?.message);
    
    // Check if all gateways failed
    if (payment.error?.code === 'all_gateways_failed') {
      console.error('All gateways unavailable');
    }
  }
} catch (error) {
  console.error('Payment processing error:', error);
}
```

## Testing

```bash
# Run tests
npm test

# Run specific gateway tests
npm test -- --testPathPattern=stripe

# Watch mode
npm run test:watch
```

## Production Deployment

1. **Environment Variables**: Ensure all production keys are set
2. **Webhook Endpoints**: Configure webhook endpoints in each gateway dashboard
3. **SSL/TLS**: Use HTTPS for all webhook endpoints
4. **Monitoring**: Set up monitoring and alerting for gateway health
5. **Backup**: Implement backup strategies for critical payment data

## API Reference

See individual adapter documentation for detailed API reference:

- [Stripe Connect Adapter](./stripe/README.md)
- [PayPal Commerce Adapter](./paypal/README.md)
- [Square API Adapter](./square/README.md)

## Contributing

1. Fork the repository
2. Create a feature branch
3. Implement changes with tests
4. Ensure PCI compliance requirements are met
5. Submit a pull request

## License

MIT License - see LICENSE file for details.

## Support

For support and questions:
- Create an issue on GitHub
- Email: support@universalcheckout.com
- Documentation: https://docs.universalcheckout.com