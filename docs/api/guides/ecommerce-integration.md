# E-commerce Platform Integration Guide

## Overview

SOVR provides native integrations for major e-commerce platforms, enabling seamless payment processing, compliance validation, and order management. This guide covers integration for Shopify, WooCommerce, Magento, and BigCommerce.

## Supported Platforms

### Shopify Integration

#### Setup Process
1. **Install App from Shopify App Store**
   - Navigate to Shopify App Store
   - Search for "SOVR Financial Platform"
   - Click "Add app" and authorize

2. **Manual API Integration**
```javascript
const { StorefrontApiClient, RestApiClient } = require('@shopify/shopify-api');

// Initialize SOVR
const sovhr = new SovhrAPI({
  apiKey: process.env.SOVR_API_KEY,
  webhookSecret: process.env.SOVR_WEBHOOK_SECRET
});

// Shopify API setup
const shopify = new RestApiClient({
  apiKey: process.env.SHOPIFY_API_KEY,
  apiSecretKey: process.env.SHOPIFY_API_SECRET,
  accessToken: process.env.SHOPIFY_ACCESS_TOKEN,
  hostName: process.env.SHOPIFY_SHOP_DOMAIN
});

// Create payment through SOVR
async function createPayment(orderData) {
  const payment = await sovhr.payments.create({
    amount: orderData.total_price,
    currency: orderData.currency,
    paymentMethod: {
      type: 'card',
      token: orderData.gateway_token
    },
    metadata: {
      orderId: orderData.id.toString(),
      customerId: orderData.customer.id.toString(),
      shopifyOrder: JSON.stringify(orderData)
    }
  });
  
  return payment;
}
```

#### Webhook Setup
```javascript
const express = require('express');
const crypto = require('crypto');
const app = express();

// Verify Shopify webhook signature
function verifyShopifyWebhook(req, res, next) {
  const hmacHeader = req.get('X-Shopify-Hmac-Sha256');
  const body = JSON.stringify(req.body);
  const calculatedHmac = crypto
    .createHmac('sha256', process.env.SHOPIFY_API_SECRET)
    .update(body, 'utf8')
    .digest('base64');
  
  if (calculatedHmac !== hmacHeader) {
    return res.status(401).send('Unauthorized');
  }
  
  next();
}

app.post('/webhooks/shopify/orders/create', verifyShopifyWebhook, async (req, res) => {
  const order = req.body;
  
  try {
    // Create payment through SOVR
    const payment = await createPayment(order);
    
    // Update Shopify order with payment info
    await shopify.rest.Order.update({
      id: order.id,
      payment_gateway_names: ['SOVR'],
      financial_status: payment.status === 'completed' ? 'paid' : 'pending'
    });
    
    res.status(200).send('OK');
  } catch (error) {
    console.error('Payment processing failed:', error);
    res.status(500).send('Internal Server Error');
  }
});
```

#### Order Management
```javascript
// Handle order fulfillment
async function fulfillOrder(orderId, lineItems) {
  // Validate compliance before fulfillment
  const complianceCheck = await sovhr.compliance.validate({
    entityType: 'order',
    entityData: {
      orderId: orderId.toString(),
      lineItems: lineItems,
      totalAmount: lineItems.reduce((sum, item) => sum + item.price, 0)
    }
  });
  
  if (!complianceCheck.isCompliant) {
    throw new Error('Order violates compliance rules');
  }
  
  // Process fulfillment
  const fulfillment = await shopify.rest.Fulfillment.create({
    order_id: orderId,
    line_items: lineItems,
    tracking_number: generateTrackingNumber()
  });
  
  return fulfillment;
}
```

### WooCommerce Integration

#### Plugin Installation
1. **Download Plugin**
   - Download from WordPress repository
   - Upload to WordPress plugins directory

2. **Configuration**
```php
<?php
// WooCommerce SOVR Gateway
class WC_Gateway_SOVR extends WC_Payment_Gateway {
    
    public function __construct() {
        $this->id = 'sovhr';
        $this->title = 'SOVR Payment Gateway';
        $this->description = 'Pay with credit/debit card via SOVR';
        $this->enabled = 'yes';
        $this->api_key = $this->get_option('sovhr_api_key');
        $this->sandbox_mode = $this->get_option('sovhr_sandbox_mode') === 'yes';
    }
    
    public function process_payment($order_id) {
        $order = wc_get_order($order_id);
        
        // Initialize SOVR
        $sovhr = new SovrAPI([
            'apiKey' => $this->api_key,
            'sandbox' => $this->sandbox_mode
        ]);
        
        // Process payment
        $payment = $sovhr->payments->create([
            'amount' => $order->get_total(),
            'currency' => $order->get_currency(),
            'paymentMethod' => [
                'type' => 'card',
                'token' => $_POST['sovhr_token']
            ],
            'metadata' => [
                'orderId' => $order_id,
                'customerId' => $order->get_customer_id()
            ]
        ]);
        
        if ($payment->status === 'completed') {
            $order->payment_complete($payment->id);
            WC()->cart->empty_cart();
            return [
                'result' => 'success',
                'redirect' => $this->get_return_url($order)
            ];
        } else {
            wc_add_notice('Payment failed: ' . $payment->failureReason, 'error');
            return ['result' => 'failure'];
        }
    }
}
```

#### REST API Integration
```php
<?php
// WooCommerce REST API integration
add_action('woocommerce_api_sovhr_webhook', 'handle_sovhr_webhook');

function handle_sovhr_webhook() {
    $payload = file_get_contents('php://input');
    $signature = $_SERVER['HTTP_X_SOVR_SIGNATURE'];
    
    // Verify webhook signature
    if (!verify_webhook_signature($payload, $signature)) {
        http_response_code(401);
        exit('Unauthorized');
    }
    
    $event = json_decode($payload, true);
    
    switch ($event['type']) {
        case 'payment.completed':
            $order_id = $event['data']['metadata']['orderId'];
            $order = wc_get_order($order_id);
            
            if ($order) {
                $order->payment_complete($event['data']['id']);
                $order->add_order_note('Payment completed via SOVR: ' . $event['data']['id']);
            }
            break;
            
        case 'compliance.violation':
            $order_id = $event['data']['entityId'];
            $order = wc_get_order($order_id);
            
            if ($order) {
                $order->update_status('on-hold', 'Compliance violation detected');
                $order->add_order_note('Order on hold due to compliance violation');
            }
            break;
    }
    
    http_response_code(200);
    exit('OK');
}
```

### Magento Integration

#### Module Installation
```xml
<?xml version="1.0" encoding="UTF-8"?>
<config xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
    <modules>
        <Sovhr_Payment>
            <version>1.0.0</version>
        </Sovhr_Payment>
    </modules>
</config>
```

#### Payment Method Model
```php
<?php
namespace Sovhr\Payment\Model;

use Magento\Payment\Model\Method\AbstractMethod;

class PaymentMethod extends AbstractMethod
{
    protected $_code = 'sovhr';
    protected $_isOffline = false;
    
    public function authorize(\Magento\Payment\Model\InfoInterface $payment, $amount)
    {
        if ($amount <= 0) {
            throw new \Magento\Framework\Exception\LocalizedException(__('Invalid amount.'));
        }
        
        // Initialize SOVR API
        $sovhr = \Magento\Framework\App\ObjectManager::getInstance()
            ->get(\Sovhr\Payment\Api\SovhrClientInterface::class);
        
        // Process payment
        $paymentData = [
            'amount' => $amount,
            'currency' => $payment->getOrder()->getBaseCurrencyCode(),
            'paymentMethod' => [
                'type' => 'card',
                'token' => $payment->getAdditionalInformation('sovhr_token')
            ],
            'metadata' => [
                'orderId' => $payment->getOrder()->getEntityId(),
                'customerId' => $payment->getOrder()->getCustomerId()
            ]
        ];
        
        $payment = $sovhr->payments()->create($paymentData);
        
        if ($payment['status'] === 'completed') {
            $payment->setTransactionId($payment['id']);
            $payment->setIsTransactionClosed(false);
            return $this;
        }
        
        throw new \Magento\Framework\Exception\LocalizedException(__('Payment failed.'));
    }
}
```

#### Checkout Workflow
```javascript
// Magento 2 JavaScript integration
define([
    'jquery',
    'mage/loader'
], function($) {
    'use strict';
    
    return function(config) {
        // Initialize SOVR Elements
        const sovhr = Sovhr.init({
            apiKey: config.apiKey,
            elements: config.elements
        });
        
        const elements = sovhr.elements({
            appearance: {
                theme: 'stripe'
            }
        });
        
        const cardElement = elements.create('card', {
            style: {
                base: {
                    fontSize: '16px',
                    color: '#424770',
                    '::placeholder': {
                        color: '#aab7c4'
                    }
                }
            }
        });
        
        cardElement.mount('#card-element');
        
        $('#place-order').on('click', async function(event) {
            event.preventDefault();
            
            try {
                // Tokenize payment method
                const {token, error} = await sovhr.createToken();
                
                if (error) {
                    throw new Error(error.message);
                }
                
                // Add token to form
                $('<input>').attr({
                    type: 'hidden',
                    name: 'sovhr_token',
                    value: token.id
                }).appendTo('#checkout-form');
                
                // Submit order
                $('#checkout-form').submit();
            } catch (error) {
                $('#messages').html('<div class="message message-error error">' + error.message + '</div>');
            }
        });
    };
});
```

### BigCommerce Integration

#### App Installation
```javascript
const BigCommerce = require('bigcommerce');
const SovhrAPI = require('@sovhr/sdk');

const bc = new BigCommerce({
    logLevel: 'info',
    clientId: process.env.BIGCOMMERCE_CLIENT_ID,
    secret: process.env.BIGCOMMERCE_CLIENT_SECRET,
    callback: process.env.BIGCOMMERCE_CALLBACK_URL,
    storeHash: process.env.BIGCOMMERCE_STORE_HASH
});

const sovhr = new SovhrAPI({
    apiKey: process.env.SOVR_API_KEY
});

// Handle app install
bc.on('app/install', async (req, res, next) => {
    try {
        // Generate OAuth tokens
        const tokens = await bc.auth.begin({
            code: req.query.code,
            scope: req.query.scope,
            context: req.query.context
        });
        
        // Store tokens securely
        await storeTokens(tokens);
        
        res.redirect('/install/success');
    } catch (error) {
        next(error);
    }
});

// Handle order creation webhook
bc.on('webhooks/order/created', async (req, res) => {
    const order = req.body;
    
    try {
        // Process payment through SOVR
        const payment = await sovhr.payments.create({
            amount: order.total_inc_tax,
            currency: order.currency_code,
            paymentMethod: {
                type: 'card',
                token: order.payment_method_token
            },
            metadata: {
                orderId: order.id.toString(),
                customerId: order.customer_id.toString(),
                bigCommerceOrder: JSON.stringify(order)
            }
        });
        
        // Update BigCommerce order
        await bc.orders.update(order.id, {
            payment_method: 'SOVR',
            payment_method_id: 'sovhr'
        });
        
        res.status(200).send('OK');
    } catch (error) {
        console.error('Payment processing failed:', error);
        res.status(500).send('Internal Server Error');
    }
});
```

#### Order Management
```javascript
// BigCommerce order fulfillment with compliance check
async function fulfillOrderBigCommerce(orderId, lineItems) {
    // Validate compliance
    const compliance = await sovhr.compliance.validate({
        entityType: 'order',
        entityData: {
            orderId: orderId.toString(),
            lineItems: lineItems,
            totalAmount: lineItems.reduce((sum, item) => sum + item.base_price, 0)
        }
    });
    
    if (!compliance.isCompliant) {
        // Put order on hold
        await bc.orders.update(orderId, {
            status_id: 2 // On Hold status
        });
        
        // Create compliance violation record
        await createComplianceViolationRecord(orderId, compliance.violations);
        return;
    }
    
    // Proceed with fulfillment
    await bc.orders.update(orderId, {
        status_id: 10 // Completed status
    });
    
    // Create shipment
    await bc.orders.update(orderId, {
        shipping_addresses: [{
            first_name: 'Fulfillment',
            last_name: 'Department',
            company: 'SOVR',
            street_1: '123 Warehouse St',
            city: 'Fulfillment City',
            state: 'CA',
            zip: '94105',
            country: 'United States'
        }]
    });
}
```

## Common Integration Patterns

### Payment Processing Flow
```javascript
async function processEcommercePayment(orderData) {
    // 1. Validate order data
    const validation = validateOrderData(orderData);
    if (!validation.isValid) {
        throw new Error('Invalid order data: ' + validation.errors.join(', '));
    }
    
    // 2. Check compliance before payment
    const compliance = await sovhr.compliance.validate({
        entityType: 'order',
        entityData: orderData
    });
    
    if (!compliance.isCompliant) {
        // Handle compliance violation
        await handleComplianceViolation(orderData.id, compliance.violations);
        return { status: 'on_hold', reason: 'compliance_violation' };
    }
    
    // 3. Process payment
    const payment = await sovhr.payments.create({
        amount: orderData.total_amount,
        currency: orderData.currency,
        paymentMethod: orderData.payment_token,
        metadata: {
            orderId: orderData.id,
            platform: orderData.platform,
            customerId: orderData.customer_id
        }
    });
    
    // 4. Update order status based on payment result
    if (payment.status === 'completed') {
        await updateOrderStatus(orderData.id, 'paid');
        return { status: 'success', paymentId: payment.id };
    } else {
        await updateOrderStatus(orderData.id, 'payment_failed');
        return { status: 'failed', reason: payment.failureReason };
    }
}
```

### Multi-Platform Order Sync
```javascript
class OrderSync {
    constructor() {
        this.platforms = {
            shopify: new ShopifyClient(),
            woocommerce: new WooCommerceClient(),
            magento: new MagentoClient(),
            bigcommerce: new BigCommerceClient()
        };
    }
    
    async syncOrderAcrossPlatforms(orderId, sourcePlatform, orderData) {
        const syncPromises = [];
        
        for (const [platformName, client] of Object.entries(this.platforms)) {
            if (platformName !== sourcePlatform) {
                syncPromises.push(
                    this.syncOrderToPlatform(platformName, client, orderData)
                );
            }
        }
        
        await Promise.all(syncPromises);
    }
    
    async syncOrderToPlatform(platformName, client, orderData) {
        try {
            await client.createOrder(orderData);
            console.log(`Order synced to ${platformName}`);
        } catch (error) {
            console.error(`Failed to sync to ${platformName}:`, error);
        }
    }
}
```

## Testing

### Test Scenarios
```javascript
// Test different payment scenarios
const testScenarios = {
    successfulPayment: {
        amount: 100,
        currency: 'USD',
        paymentMethod: { type: 'card', token: 'pm_test_success' }
    },
    declinedPayment: {
        amount: 100,
        currency: 'USD',
        paymentMethod: { type: 'card', token: 'pm_test_decline' }
    },
    complianceViolation: {
        amount: 10000,
        currency: 'USD',
        paymentMethod: { type: 'card', token: 'pm_test_success' }
    },
    internationalPayment: {
        amount: 100,
        currency: 'EUR',
        paymentMethod: { type: 'card', token: 'pm_test_success' }
    }
};

async function runTestScenarios() {
    for (const [name, scenario] of Object.entries(testScenarios)) {
        console.log(`Running test: ${name}`);
        
        try {
            const result = await sovhr.payments.create(scenario);
            console.log(`✅ ${name}: ${result.status}`);
        } catch (error) {
            console.log(`❌ ${name}: ${error.message}`);
        }
    }
}
```

## Best Practices

### Security
1. **Never store card data** - Use tokenization
2. **Validate all webhooks** with signature verification
3. **Use HTTPS** for all API calls
4. **Implement rate limiting** to prevent abuse

### Error Handling
1. **Retry failed payments** with exponential backoff
2. **Log all errors** for debugging
3. **Provide user-friendly error messages**
4. **Monitor payment failure rates**

### Performance
1. **Use webhooks** for asynchronous processing
2. **Cache frequently accessed data**
3. **Implement pagination** for large datasets
4. **Use batch operations** when possible

### Compliance
1. **Validate compliance** before payment processing
2. **Handle compliance violations** appropriately
3. **Maintain audit logs** for all transactions
4. **Regular compliance audits** of integration

## Support

For e-commerce integration support:
- **Email**: ecommerce-support@sovhr.financial
- **Documentation**: https://docs.sovhr.financial/ecommerce
- **Slack Channel**: #ecommerce-integrations
- **GitHub**: https://github.com/sovhr/ecommerce-integrations