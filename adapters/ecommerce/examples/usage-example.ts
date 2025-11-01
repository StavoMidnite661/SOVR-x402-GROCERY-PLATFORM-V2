/**
 * E-commerce Adapters Usage Example
 * Demonstrates how to use all e-commerce platform adapters
 */

import {
  EcommerceAdapterFactory,
  EcommerceAdapterManager,
  ShopifyConfig,
  WooCommerceConfig,
  MagentoConfig,
  BigCommerceConfig,
  WebhookPayload
} from '../index';

// Example configuration
const shopifyConfig: ShopifyConfig = {
  clientId: process.env.SHOPIFY_CLIENT_ID || 'your-shopify-client-id',
  clientSecret: process.env.SHOPIFY_CLIENT_SECRET || 'your-shopify-client-secret',
  shopDomain: process.env.SHOPIFY_SHOP_DOMAIN || 'your-store.myshopify.com',
  redirectUri: 'https://your-app.com/callback',
  scopes: [
    'read_products',
    'write_products',
    'read_orders',
    'write_orders',
    'read_customers',
    'write_customers',
    'read_fulfillments',
    'write_fulfillments',
    'read_checkouts',
    'write_checkouts',
    'read_inventory',
    'write_inventory'
  ],
  authUrl: 'https://your-store.myshopify.com/admin/oauth/authorize',
  tokenUrl: 'https://your-store.myshopify.com/admin/oauth/access_token',
  webhookSecret: process.env.SHOPIFY_WEBHOOK_SECRET || 'your-webhook-secret',
  accessToken: process.env.SHOPIFY_ACCESS_TOKEN || 'your-access-token'
};

const bigCommerceConfig: BigCommerceConfig = {
  clientId: process.env.BIGCOMMERCE_CLIENT_ID || 'your-bigcommerce-client-id',
  clientSecret: process.env.BIGCOMMERCE_CLIENT_SECRET || 'your-bigcommerce-client-secret',
  storeHash: process.env.BIGCOMMERCE_STORE_HASH || 'your-store-hash',
  redirectUri: 'https://your-app.com/callback',
  scopes: [
    'store_v2_products_read',
    'store_v2_products_write',
    'store_v2_orders_read',
    'store_v2_orders_write',
    'store_v2_customers_read',
    'store_v2_customers_write',
    'store_v2_webhooks_read',
    'store_v2_webhooks_write'
  ],
  authUrl: 'https://login.bigcommerce.com/oauth2/authorize',
  tokenUrl: 'https://login.bigcommerce.com/oauth2/token',
  webhookSecret: process.env.BIGCOMMERCE_WEBHOOK_SECRET || 'your-webhook-secret',
  accessToken: process.env.BIGCOMMERCE_ACCESS_TOKEN || 'your-access-token'
};

const wooConfig: WooCommerceConfig = {
  baseUrl: process.env.WOOCOMMERCE_BASE_URL || 'https://your-woo-store.com',
  consumerKey: process.env.WOOCOMMERCE_CONSUMER_KEY || 'ck_your-consumer-key',
  consumerSecret: process.env.WOOCOMMERCE_CONSUMER_SECRET || 'cs_your-consumer-secret',
  webhookSecret: process.env.WOOCOMMERCE_WEBHOOK_SECRET || 'your-webhook-secret',
  version: 'wc/v3',
  sslVerify: true
};

const magentoConfig: MagentoConfig = {
  baseUrl: process.env.MAGENTO_BASE_URL || 'https://your-magento-store.com',
  apiVersion: 'V1',
  username: process.env.MAGENTO_USERNAME || 'admin',
  password: process.env.MAGENTO_PASSWORD || 'admin123',
  adminToken: process.env.MAGENTO_ADMIN_TOKEN || 'your-admin-token',
  webhookSecret: process.env.MAGENTO_WEBHOOK_SECRET || 'your-webhook-secret'
};

/**
 * Example: Single Platform Usage - Shopify
 */
async function shopifyExample() {
  console.log('=== Shopify Example ===');

  try {
    // Create adapter
    const shopifyAdapter = EcommerceAdapterFactory.createShopifyAdapter(shopifyConfig);

    // Authenticate
    console.log('Authenticating...');
    const authResult = await shopifyAdapter.authenticate(shopifyConfig);
    if (authResult.success) {
      console.log('✓ Authentication successful');
    } else {
      console.error('✗ Authentication failed:', authResult.error);
      return;
    }

    // Sync products
    console.log('Syncing products...');
    const products = await shopifyAdapter.syncProducts({ limit: 10 });
    console.log(`✓ Synced ${products.length} products`);

    // Sync orders
    console.log('Syncing orders...');
    const orders = await shopifyAdapter.syncOrders({ limit: 5 });
    console.log(`✓ Synced ${orders.length} orders`);

    // Process payment
    console.log('Processing payment...');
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
      console.log('✓ Payment processed:', paymentResult.transactionId);
    } else {
      console.error('✗ Payment failed:', paymentResult.error);
    }

    // Verify balance
    console.log('Verifying balance...');
    const balance = await shopifyAdapter.verifyBalance('customer_12345');
    console.log('✓ Balance verification:', balance.verified ? 'Success' : 'Failed');

    // Health check
    console.log('Running health check...');
    const health = await shopifyAdapter.healthCheck();
    console.log('✓ Health check:', health.status, `(latency: ${health.latency}ms)`);

  } catch (error) {
    console.error('Shopify example error:', error);
  }
}

/**
 * Example: Multi-Platform Management
 */
async function multiPlatformExample() {
  console.log('\n=== Multi-Platform Example ===');

  try {
    // Create adapter manager
    const manager = new EcommerceAdapterManager();

    // Create and register adapters
    const shopifyAdapter = EcommerceAdapterFactory.createShopifyAdapter(shopifyConfig);
    const bigCommerceAdapter = EcommerceAdapterFactory.createBigCommerceAdapter(bigCommerceConfig);
    const wooAdapter = EcommerceAdapterFactory.createWooCommerceAdapter(wooConfig);
    const magentoAdapter = EcommerceAdapterFactory.createMagentoAdapter(magentoConfig);

    manager.registerAdapter('shopify', shopifyAdapter);
    manager.registerAdapter('bigcommerce', bigCommerceAdapter);
    manager.registerAdapter('woocommerce', wooAdapter);
    manager.registerAdapter('magento', magentoAdapter);

    console.log('✓ Registered 4 adapters');

    // Sync products from all platforms
    console.log('Syncing products from all platforms...');
    const allProducts = await manager.syncAllProducts({ limit: 50 });
    
    for (const [platform, products] of allProducts.entries()) {
      console.log(`  ${platform}: ${products.length} products`);
    }

    // Sync orders from all platforms
    console.log('Syncing orders from all platforms...');
    const allOrders = await manager.syncAllOrders({ limit: 25 });
    
    for (const [platform, orders] of allOrders.entries()) {
      console.log(`  ${platform}: ${orders.length} orders`);
    }

    // Check health of all adapters
    console.log('Checking health of all adapters...');
    const healthStatus = await manager.checkAllAdaptersHealth();
    
    for (const [platform, health] of healthStatus.entries()) {
      console.log(`  ${platform}: ${health.status} (${health.latency}ms)`);
    }

  } catch (error) {
    console.error('Multi-platform example error:', error);
  }
}

/**
 * Example: OAuth Flow - BigCommerce
 */
async function bigCommerceOAuthExample() {
  console.log('\n=== BigCommerce OAuth Example ===');

  try {
    const oauthHandler = EcommerceAdapterFactory.createBigCommerceOAuthHandler(bigCommerceConfig);

    // Generate authorization URL
    console.log('Generating authorization URL...');
    const { url, state, scope } = oauthHandler.generateAuthUrl('user123');
    console.log('✓ Authorization URL generated');
    console.log('  URL:', url);
    console.log('  State:', state);
    console.log('  Scope:', scope);

    // In a real application, you would redirect the user to this URL
    // and handle the callback. Here's a mock token exchange:
    /*
    const code = 'auth_code_from_callback';
    const context = 'stores/store_hash';
    const tokenResponse = await oauthHandler.exchangeCodeForToken(code, scope, context);
    console.log('✓ Token exchange successful');
    console.log('  Access Token:', tokenResponse.access_token);
    console.log('  Store ID:', tokenResponse.store_id);
    console.log('  User:', tokenResponse.user.email);
    */

  } catch (error) {
    console.error('BigCommerce OAuth example error:', error);
  }
}

/**
 * Example: Webhook Handling
 */
async function webhookHandlingExample() {
  console.log('\n=== Webhook Handling Example ===');

  try {
    // Shopify webhook handler
    const shopifyWebhookHandler = EcommerceAdapterFactory.createShopifyWebhookHandler(
      shopifyConfig.webhookSecret
    );

    // BigCommerce webhook manager
    const bigCommerceWebhookManager = EcommerceAdapterFactory.createBigCommerceWebhookManager(
      bigCommerceConfig.webhookSecret,
      bigCommerceConfig.storeHash,
      bigCommerceConfig.accessToken!
    );

    // Mock Shopify webhook payload
    const shopifyWebhookPayload: WebhookPayload = {
      id: 'webhook_123',
      type: 'order.created',
      platform: 'shopify',
      data: {
        id: 12345,
        order_number: '1001',
        email: 'customer@example.com',
        total_price: '99.99',
        currency: 'USD'
      },
      createdAt: new Date(),
      merchantId: shopifyConfig.shopDomain
    };

    // Mock signature (in production, this comes from the webhook request)
    const mockSignature = 'sha256=mock_signature_hash';

    // Handle Shopify webhook
    console.log('Handling Shopify webhook...');
    const shopifyResult = await shopifyWebhookHandler.processWebhook(
      {
        'X-Shopify-Topic': 'orders/create',
        'X-Shopify-Shop-Domain': shopifyConfig.shopDomain,
        'X-Shopify-Webhook-Id': shopifyWebhookPayload.id,
        'X-Shopify-Webhook-Signature': mockSignature,
        'X-Shopify-Webhook-Timestamp': Math.floor(Date.now() / 1000).toString(),
        'X-Shopify-Api-Version': '2023-10'
      },
      JSON.stringify(shopifyWebhookPayload.data)
    );

    if (shopifyResult.success) {
      console.log('✓ Shopify webhook processed:', shopifyResult.message);
    } else {
      console.error('✗ Shopify webhook failed:', shopifyResult.error);
    }

    // Handle BigCommerce webhook
    console.log('Handling BigCommerce webhook...');
    const bigCommerceResult = await bigCommerceWebhookManager.processWebhook(
      {
        'X-Bc-Signature': 'mock_signature',
        'X-Bc-Timestamp': Math.floor(Date.now() / 1000).toString(),
        'Content-Type': 'application/json'
      },
      JSON.stringify({
        scope: 'store/order/created',
        store_id: '12345',
        data: { type: 'order', id: 67890 }
      })
    );

    if (bigCommerceResult.success) {
      console.log('✓ BigCommerce webhook processed:', bigCommerceResult.message);
    } else {
      console.error('✗ BigCommerce webhook failed:', bigCommerceResult.error);
    }

  } catch (error) {
    console.error('Webhook handling example error:', error);
  }
}

/**
 * Example: Security and Compliance
 */
async function securityComplianceExample() {
  console.log('\n=== Security and Compliance Example ===');

  try {
    // Create security manager
    const securityManager = EcommerceAdapterFactory.createSecurityManager({
      webhookSecret: 'your-webhook-secret',
      oauthStateSecret: 'your-oauth-state-secret',
      enableEncryption: true,
      enableSignatureVerification: true
    });

    // Create compliance checker
    const complianceChecker = EcommerceAdapterFactory.createComplianceChecker({
      maxTransactionAmount: 10000,
      dailyTransactionLimit: 50000,
      enablePCICheck: true,
      enableAMLCheck: true,
      enableFraudDetection: true
    });

    // Mock transaction
    const transaction = {
      id: 'txn_12345',
      orderId: 'order_67890',
      amount: 99.99,
      currency: 'USD',
      paymentMethod: 'credit_card',
      customerId: 'cust_abcdef',
      merchantId: 'store_123',
      timestamp: new Date(),
      metadata: {
        country: 'US',
        ipAddress: '192.168.1.1'
      }
    };

    // Perform compliance check
    console.log('Performing compliance check...');
    const complianceResult = await complianceChecker.performComplianceCheck(transaction);

    console.log('✓ Compliance check completed');
    console.log('  Passed:', complianceResult.passed);
    console.log('  Risk Score:', complianceResult.riskScore);
    console.log('  Recommendation:', complianceResult.recommendation);
    console.log('  Violations:', complianceResult.details?.monitoringViolations || 'None');

    // Verify OAuth state
    const oauthState = securityManager.oauth.generateState('user123', '/dashboard');
    console.log('✓ OAuth state generated');

    const stateValidation = securityManager.oauth.validateState(oauthState);
    if (stateValidation.valid) {
      console.log('✓ OAuth state validation passed');
    } else {
      console.error('✗ OAuth state validation failed:', stateValidation);
    }

    // Test webhook signature verification
    const testPayload = JSON.stringify({ id: 123, event: 'order.created' });
    const testSignature = securityManager.webhook.verifyHMACSignature(
      testPayload,
      'invalid_signature',
      'wrong_secret'
    );

    if (!testSignature) {
      console.log('✓ Webhook signature verification working (correctly rejected invalid signature)');
    } else {
      console.error('✗ Webhook signature verification failed');
    }

  } catch (error) {
    console.error('Security and compliance example error:', error);
  }
}

/**
 * Example: Rate Limiting
 */
async function rateLimitingExample() {
  console.log('\n=== Rate Limiting Example ===');

  try {
    // Create rate limiter
    const rateLimiter = EcommerceAdapterFactory.createPlatformRateLimiter({
      requestsPerMinute: 60,
      burstLimit: 10
    });

    // Test rate limiting
    console.log('Testing rate limiting...');

    for (let i = 0; i < 15; i++) {
      const result = await rateLimiter.checkApiLimit();
      
      if (result.allowed) {
        console.log(`✓ Request ${i + 1}: Allowed (${result.remaining} tokens remaining)`);
      } else {
        console.log(`✗ Request ${i + 1}: Rate limited (reset at ${new Date(result.resetTime)})`);
        
        // Wait for rate limit to reset
        await rateLimiter.waitForApiSlot();
        console.log('✓ Rate limit reset, continuing...');
      }
    }

    // Get rate limit status
    const status = rateLimiter.getStatus();
    console.log('✓ Rate limit status:');
    console.log('  Tokens:', status.tokens);
    console.log('  Requests:', status.requests);
    console.log('  Reset Time:', new Date(status.resetTime));

  } catch (error) {
    console.error('Rate limiting example error:', error);
  }
}

/**
 * Main execution
 */
async function main() {
  console.log('E-commerce Adapters Usage Examples\n');
  console.log('This example demonstrates how to use all the e-commerce platform adapters.');
  console.log('Make sure to set the appropriate environment variables before running.\n');

  try {
    await shopifyExample();
    await multiPlatformExample();
    await bigCommerceOAuthExample();
    await webhookHandlingExample();
    await securityComplianceExample();
    await rateLimitingExample();

    console.log('\n=== All Examples Completed ===');
  } catch (error) {
    console.error('Main execution error:', error);
  }
}

// Run examples if this file is executed directly
if (require.main === module) {
  main().catch(console.error);
}

export {
  shopifyExample,
  multiPlatformExample,
  bigCommerceOAuthExample,
  webhookHandlingExample,
  securityComplianceExample,
  rateLimitingExample,
  main
};
