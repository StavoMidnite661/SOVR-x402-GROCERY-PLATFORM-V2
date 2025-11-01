# E-commerce Platform Adapters

Universal e-commerce platform adapters for plug-and-play integration with major platforms including Shopify, WooCommerce, Magento, and BigCommerce.

## Features

- **Unified API Interface**: Consistent interface across all e-commerce platforms
- **OAuth Authentication**: Secure OAuth2 flow for Shopify and BigCommerce
- **Webhook Management**: Robust webhook handling with signature verification
- **Real-time Data Sync**: Product and order synchronization
- **Payment Processing**: Integrated payment processing with compliance checks
- **Rate Limiting**: Built-in rate limiting with token bucket algorithm
- **Security**: HMAC signature verification, encryption, and secure token management
- **Compliance**: PCI DSS, AML, KYC, sanctions screening, and fraud detection
- **Error Handling**: Comprehensive error handling with retry mechanisms

## Supported Platforms

### Shopify
- OAuth 2.0 authentication
- Webhook handling for orders, products, customers
- Product and order synchronization
- Payment processing integration
- Real-time inventory updates

### WooCommerce
- REST API integration
- Plugin architecture support
- Checkout integration
- Customer and order management
- Payment gateway integration

### Magento
- API v2 integration
- Module development support
- Payment processing
- Customer management
- Order fulfillment integration

### BigCommerce
- OAuth2 authentication
- Comprehensive webhook management
- Catalog synchronization
- Real-time inventory management
- Payment processing

## Installation

```bash
npm install @your-org/ecommerce-adapters
```

## Quick Start

```typescript
import {
  EcommerceAdapterFactory,
  ShopifyConfig,
  WooCommerceConfig,
  MagentoConfig,
  BigCommerceConfig
} from '@your-org/ecommerce-adapters';

// Shopify Configuration
const shopifyConfig: ShopifyConfig = {
  clientId: 'your-shopify-app-id',
  clientSecret: 'your-shopify-app-secret',
  shopDomain: 'your-store.myshopify.com',
  redirectUri: 'https://your-app.com/callback',
  scopes: [
    'read_products',
    'write_products',
    'read_orders',
    'write_orders',
    'read_customers'
  ],
  authUrl: 'https://your-store.myshopify.com/admin/oauth/authorize',
  tokenUrl: 'https://your-store.myshopify.com/admin/oauth/access_token',
  webhookSecret: 'your-webhook-secret'
};

// Create Shopify adapter
const shopifyAdapter = EcommerceAdapterFactory.createShopifyAdapter(shopifyConfig);

// WooCommerce Configuration
const wooConfig: WooCommerceConfig = {
  baseUrl: 'https://your-woo-store.com',
  consumerKey: 'ck_your-consumer-key',
  consumerSecret: 'cs_your-consumer-secret',
  webhookSecret: 'your-webhook-secret'
};

// Create WooCommerce adapter
const wooAdapter = EcommerceAdapterFactory.createWooCommerceAdapter(wooConfig);

// BigCommerce Configuration
const bigCommerceConfig: BigCommerceConfig = {
  clientId: 'your-bigcommerce-client-id',
  clientSecret: 'your-bigcommerce-client-secret',
  storeHash: 'your-store-hash',
  redirectUri: 'https://your-app.com/callback',
  scopes: [
    'store_v2_products_read',
    'store_v2_orders_read',
    'store_v2_customers_read'
  ],
  authUrl: 'https://login.bigcommerce.com/oauth2/authorize',
  tokenUrl: 'https://login.bigcommerce.com/oauth2/token',
  webhookSecret: 'your-webhook-secret'
};

// Create BigCommerce adapter
const bigCommerceAdapter = EcommerceAdapterFactory.createBigCommerceAdapter(bigCommerceConfig);
```

## Authentication

### Shopify OAuth

```typescript
import { ShopifyOAuthHandler } from '@your-org/ecommerce-adapters';

const oauthHandler = new ShopifyOAuthHandler(shopifyConfig);

// Generate authorization URL
const { url, state } = oauthHandler.generateAuthUrl();
console.log('Authorization URL:', url);

// Exchange code for token
const tokenResponse = await oauthHandler.exchangeCodeForToken(code, state);
console.log('Access Token:', tokenResponse.access_token);
```

### BigCommerce OAuth2

```typescript
import { BigCommerceOAuthHandler } from '@your-org/ecommerce-adapters';

const oauthHandler = new BigCommerceOAuthHandler(bigCommerceConfig);

// Generate authorization URL
const { url, state } = oauthHandler.generateAuthUrl(userId);

// Exchange code for token
const tokenResponse = await oauthHandler.exchangeCodeForToken(code, scope, context);
console.log('Store Hash:', tokenResponse.store_id);
```

## Product Synchronization

```typescript
// Sync products from Shopify
const products = await shopifyAdapter.syncProducts({
  limit: 100,
  updatedSince: new Date('2024-01-01'),
  category: 'electronics'
});

console.log(`Synced ${products.length} products`);

// Get specific product
const product = await shopifyAdapter.getProduct('12345');

// Create new product
const newProduct = await shopifyAdapter.createProduct({
  title: 'New Product',
  description: 'Product description',
  price: 99.99,
  inventory: 10,
  sku: 'PROD-001'
});
```

## Order Management

```typescript
// Sync orders
const orders = await shopifyAdapter.syncOrders({
  limit: 50,
  status: 'processing',
  updatedSince: new Date('2024-01-01')
});

console.log(`Synced ${orders.length} orders`);

// Process payment
const paymentResult = await shopifyAdapter.processPayment({
  orderId: '12345',
  amount: 99.99,
  currency: 'USD',
  paymentMethod: 'credit_card',
  paymentMethodId: 'pm_12345',
  customerId: 'cust_67890',
  billingAddress: {
    firstName: 'John',
    lastName: 'Doe',
    address1: '123 Main St',
    city: 'New York',
    country: 'US',
    zip: '10001'
  },
  shippingAddress: {
    firstName: 'John',
    lastName: 'Doe',
    address1: '123 Main St',
    city: 'New York',
    country: 'US',
    zip: '10001'
  }
});

if (paymentResult.success) {
  console.log('Payment processed:', paymentResult.transactionId);
} else {
  console.error('Payment failed:', paymentResult.error);
}
```

## Webhook Handling

### Shopify Webhooks

```typescript
import { ShopifyWebhookHandler } from '@your-org/ecommerce-adapters';

const webhookHandler = new ShopifyWebhookHandler(webhookSecret);

// Handle webhook request
const result = await webhookHandler.processWebhook(headers, rawBody);

if (result.success) {
  console.log('Webhook processed:', result.message);
} else {
  console.error('Webhook processing failed:', result.error);
}
```

### BigCommerce Webhooks

```typescript
import { BigCommerceWebhookManager } from '@your-org/ecommerce-adapters';

const webhookManager = new BigCommerceWebhookManager(
  webhookSecret,
  storeHash,
  accessToken
);

// Create webhooks
const webhooks = await webhookManager.createWebhooks([
  {
    scope: 'store/order/created',
    destination: 'https://your-app.com/webhooks/order-created'
  },
  {
    scope: 'store/product/updated',
    destination: 'https://your-app.com/webhooks/product-updated'
  }
]);

// Handle webhook
const result = await webhookManager.processWebhook(headers, rawBody);
```

## Compliance and Security

### Real-time Balance Verification

```typescript
// Verify customer balance
const balance = await shopifyAdapter.verifyBalance('customer_12345');

if (balance.verified) {
  console.log('Balance verified:', balance.availableBalance);
} else {
  console.error('Balance verification failed:', balance.error);
}
```

### Compliance Checks

```typescript
// Perform compliance check
const complianceResult = await shopifyAdapter.performComplianceCheck(transaction);

if (complianceResult.passed) {
  console.log('Compliance check passed');
} else {
  console.log('Compliance check failed:', complianceResult.recommendation);
  console.log('Risk score:', complianceResult.riskScore);
  console.log('Violations:', complianceResult.details?.monitoringViolations);
}
```

## Rate Limiting

```typescript
import { EcommerceAdapterFactory } from '@your-org/ecommerce-adapters';

// Create custom rate limiter
const rateLimiter = EcommerceAdapterFactory.createPlatformRateLimiter({
  requestsPerMinute: 60,
  burstLimit: 10
});

// Check rate limit
const limitResult = await rateLimiter.checkApiLimit();
if (!limitResult.allowed) {
  console.log('Rate limit exceeded, retry after:', limitResult.retryAfter);
}
```

## Security Management

```typescript
import { SecurityManager } from '@your-org/ecommerce-adapters';

const securityManager = EcommerceAdapterFactory.createSecurityManager({
  webhookSecret: 'your-webhook-secret',
  oauthStateSecret: 'your-oauth-secret',
  enableEncryption: true,
  enableSignatureVerification: true
});

// Verify webhook signature
const isValid = securityManager.webhook.verifyHMACSignature(
  payload,
  signature,
  secret
);

// Generate OAuth state
const state = securityManager.oauth.generateState('user123', '/dashboard');

// Validate request security
const validation = securityManager.validateRequest({
  payload: rawBody,
  signature: webhookSignature,
  timestamp: webhookTimestamp,
  apiKey: apiKey,
  keyId: 'api_key_1',
  requiredPermission: 'read_orders'
});

if (!validation.valid) {
  console.error('Security validation failed:', validation.errors);
}
```

## Multi-Platform Management

```typescript
import { EcommerceAdapterManager } from '@your-org/ecommerce-adapters';

const manager = new EcommerceAdapterManager();

// Register adapters
manager.registerAdapter('shopify', shopifyAdapter);
manager.registerAdapter('bigcommerce', bigCommerceAdapter);
manager.registerAdapter('woocommerce', wooAdapter);

// Sync from all platforms
const allProducts = await manager.syncAllProducts({ limit: 100 });
const allOrders = await manager.syncAllOrders({ limit: 50 });

for (const [platform, products] of allProducts.entries()) {
  console.log(`${platform}: ${products.length} products`);
}

for (const [platform, orders] of allOrders.entries()) {
  console.log(`${platform}: ${orders.length} orders`);
}

// Check health of all adapters
const health = await manager.checkAllAdaptersHealth();

for (const [platform, status] of health.entries()) {
  console.log(`${platform}: ${status.status} (${status.latency}ms)`);
}
```

## Error Handling

```typescript
try {
  const products = await shopifyAdapter.syncProducts();
  // Process products
} catch (error) {
  if (error.message.includes('rate limit')) {
    console.log('Rate limit exceeded, retrying...');
    // Implement exponential backoff
  } else if (error.message.includes('authentication')) {
    console.log('Authentication failed, refreshing token...');
    // Refresh access token
  } else {
    console.error('Unexpected error:', error);
  }
}
```

## Configuration

### Environment Variables

```bash
# Shopify
SHOPIFY_CLIENT_ID=your-client-id
SHOPIFY_CLIENT_SECRET=your-client-secret
SHOPIFY_WEBHOOK_SECRET=your-webhook-secret

# WooCommerce
WOOCOMMERCE_CONSUMER_KEY=your-consumer-key
WOOCOMMERCE_CONSUMER_SECRET=your-consumer-secret

# BigCommerce
BIGCOMMERCE_CLIENT_ID=your-client-id
BIGCOMMERCE_CLIENT_SECRET=your-client-secret
BIGCOMMERCE_STORE_HASH=your-store-hash

# Security
OAUTH_STATE_SECRET=your-oauth-secret
ENCRYPTION_KEY=your-encryption-key
```

### Configuration File

```typescript
import { EcommerceAdapterConfiguration } from '@your-org/ecommerce-adapters';

const config: EcommerceAdapterConfiguration = {
  adapters: {
    shopify: shopifyConfig,
    bigcommerce: bigCommerceConfig,
    woocommerce: wooConfig
  },
  rateLimit: {
    requestsPerMinute: 80,
    burstLimit: 20
  },
  security: {
    webhookSecrets: {
      shopify: process.env.SHOPIFY_WEBHOOK_SECRET!,
      bigcommerce: process.env.BIGCOMMERCE_WEBHOOK_SECRET!
    },
    oauthStateSecret: process.env.OAUTH_STATE_SECRET!,
    encryptionKey: process.env.ENCRYPTION_KEY!
  },
  compliance: {
    enablePCICheck: true,
    enableAMLCheck: true,
    enableKYC: true,
    enableSanctionsScreening: true,
    enableFraudDetection: true,
    maxTransactionAmount: 50000,
    dailyTransactionLimit: 100000,
    weeklyTransactionLimit: 500000,
    monthlyTransactionLimit: 2000000,
    highRiskCountries: ['IR', 'KP', 'SY', 'CU']
  }
};
```

## API Reference

### Base Adapter Methods

- `authenticate(credentials)`: Authenticate with the platform
- `syncProducts(query)`: Retrieve products from the platform
- `syncOrders(query)`: Retrieve orders from the platform
- `processPayment(paymentData)`: Process a payment
- `handleWebhook(payload, signature)`: Handle webhook events
- `verifyBalance(accountId)`: Verify customer balance
- `performComplianceCheck(transaction)`: Perform compliance check

### Platform-Specific Methods

#### Shopify
- `refreshToken(refreshToken)`: Refresh OAuth token
- `registerWebhook(endpoint, events)`: Register webhooks
- `unregisterWebhook(webhookId)`: Unregister webhooks
- `listWebhooks()`: List registered webhooks

#### WooCommerce
- `installPlugin(pluginSlug)`: Install WooCommerce plugin
- `configurePlugin(pluginSlug, settings)`: Configure plugin
- `getInstalledPlugins()`: Get installed plugins
- `getCheckoutConfig()`: Get checkout configuration

#### Magento
- `createCustomer(customerData)`: Create customer account
- `installModule(moduleName)`: Install Magento module
- `configureModule(moduleName, settings)`: Configure module
- `getInstalledModules()`: Get installed modules

#### BigCommerce
- `refreshToken(refreshToken)`: Refresh OAuth token
- `registerWebhook(endpoint, events)`: Register webhooks
- `unregisterWebhook(webhookId)`: Unregister webhooks
- `syncCatalog()`: Sync catalog data
- `updateInventory(productId, variantId, quantity)`: Update inventory

## Best Practices

1. **Rate Limiting**: Always implement rate limiting to avoid API limits
2. **Error Handling**: Handle errors gracefully with proper retry mechanisms
3. **Security**: Verify webhook signatures and use secure token storage
4. **Compliance**: Perform compliance checks before processing payments
5. **Monitoring**: Monitor API health and implement health checks
6. **Logging**: Log all API calls and webhook events for debugging
7. **Testing**: Test webhook endpoints thoroughly before production
8. **Documentation**: Keep API documentation updated for your integration

## License

MIT License

## Support

For support and questions, please open an issue on our GitHub repository.
