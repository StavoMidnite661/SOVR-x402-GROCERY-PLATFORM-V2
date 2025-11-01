# Webhook Documentation

## Overview

SOVR provides real-time webhook notifications for various events including payments, compliance violations, integrations, and system events. Webhooks enable your application to receive immediate updates without polling the API.

## Webhook Security

### Signature Verification

All webhooks are signed using HMAC-SHA256 to ensure authenticity and prevent tampering.

#### Verification Process
```javascript
const crypto = require('crypto');

function verifyWebhookSignature(payload, signature, secret) {
    const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(payload, 'utf8')
        .digest('hex');
    
    // Constant-time comparison to prevent timing attacks
    const providedSignature = signature.replace('sha256=', '');
    
    return crypto.timingSafeEqual(
        Buffer.from(expectedSignature, 'hex'),
        Buffer.from(providedSignature, 'hex')
    );
}

// Usage in Express.js
app.post('/webhooks/sovhr', express.raw({ type: 'application/json' }), (req, res) => {
    const signature = req.headers['x-sovhr-signature'];
    const secret = process.env.SOVR_WEBHOOK_SECRET;
    
    if (!verifyWebhookSignature(req.body, signature, secret)) {
        return res.status(401).send('Invalid signature');
    }
    
    const event = JSON.parse(req.body);
    handleEvent(event);
    
    res.status(200).send('OK');
});
```

```python
import hmac
import hashlib

def verify_webhook_signature(payload: bytes, signature: str, secret: str) -> bool:
    expected_signature = hmac.new(
        secret.encode('utf-8'),
        payload,
        hashlib.sha256
    ).hexdigest()
    
    provided_signature = signature.replace('sha256=', '')
    
    return hmac.compare_digest(expected_signature, provided_signature)

# Usage in Flask
@app.route('/webhooks/sovhr', methods=['POST'])
def handle_webhook():
    signature = request.headers.get('X-SOVR-Signature')
    payload = request.get_data()
    
    if not verify_webhook_signature(payload, signature, SOVR_WEBHOOK_SECRET):
        return 'Unauthorized', 401
    
    event = json.loads(payload)
    handle_event(event)
    
    return 'OK', 200
```

```php
<?php
function verifyWebhookSignature($payload, $signature, $secret) {
    $expectedSignature = hash_hmac('sha256', $payload, $secret);
    $providedSignature = str_replace('sha256=', '', $signature);
    
    return hash_equals($expectedSignature, $providedSignature);
}

// Usage in PHP
$signature = $_SERVER['HTTP_X_SOVR_SIGNATURE'] ?? '';
$payload = file_get_contents('php://input');

if (!verifyWebhookSignature($payload, $signature, SOVR_WEBHOOK_SECRET)) {
    http_response_code(401);
    exit('Unauthorized');
}

$event = json_decode($payload, true);
handleEvent($event);

http_response_code(200);
exit('OK');
```

```go
package main

import (
    "crypto/hmac"
    "crypto/sha256"
    "encoding/hex"
    "io"
    "net/http"
)

func verifyWebhookSignature(payload []byte, signature string, secret string) bool {
    mac := hmac.New(sha256.New, []byte(secret))
    mac.Write(payload)
    expectedSignature := hex.EncodeToString(mac.Sum(nil))
    
    providedSignature := strings.TrimPrefix(signature, "sha256=")
    
    // Constant time comparison
    return hmac.Equal([]byte(expectedSignature), []byte(providedSignature))
}

func webhookHandler(w http.ResponseWriter, r *http.Request) {
    signature := r.Header.Get("X-SOVR-Signature")
    payload, _ := io.ReadAll(r.Body)
    
    if !verifyWebhookSignature(payload, signature, SOVR_WEBHOOK_SECRET) {
        http.Error(w, "Unauthorized", http.StatusUnauthorized)
        return
    }
    
    event := json.Unmarshal(payload)
    handleEvent(event)
    
    w.WriteHeader(http.StatusOK)
    w.Write([]byte("OK"))
}
```

#### Timestamp Verification

Protect against replay attacks by validating webhook timestamps.

```javascript
function verifyWebhookTimestamp(timestamp, tolerance = 300) {
    const webhookTime = parseInt(timestamp);
    const currentTime = Math.floor(Date.now() / 1000);
    const timeDiff = Math.abs(currentTime - webhookTime);
    
    return timeDiff <= tolerance;
}

// Enhanced verification
function verifyWebhook(payload, signature, timestamp, secret) {
    // Verify signature
    if (!verifyWebhookSignature(payload, signature, secret)) {
        throw new Error('Invalid signature');
    }
    
    // Verify timestamp
    if (!verifyWebhookTimestamp(timestamp)) {
        throw new Error('Webhook timestamp too old');
    }
    
    return true;
}
```

## Event Types

### Payment Events

#### payment.completed
Triggered when a payment is successfully completed.

```json
{
  "id": "wh_1234567890",
  "type": "payment.completed",
  "created": 1640995200,
  "data": {
    "id": "pay_1234567890",
    "amount": 99.99,
    "currency": "USD",
    "status": "completed",
    "paymentMethod": {
      "type": "card",
      "last4": "4242",
      "brand": "visa"
    },
    "description": "Premium subscription",
    "metadata": {
      "orderId": "ord_1234567890",
      "customerId": "cust_1234567890"
    },
    "createdAt": "2024-01-01T12:00:00Z",
    "processedAt": "2024-01-01T12:00:05Z",
    "fee": 2.99
  }
}
```

#### payment.failed
Triggered when a payment fails.

```json
{
  "id": "wh_1234567891",
  "type": "payment.failed",
  "created": 1640995200,
  "data": {
    "id": "pay_1234567891",
    "amount": 99.99,
    "currency": "USD",
    "status": "failed",
    "failureReason": "card_declined",
    "failureCode": "DECLINED",
    "paymentMethod": {
      "type": "card",
      "last4": "4242",
      "brand": "visa"
    },
    "metadata": {
      "orderId": "ord_1234567891",
      "customerId": "cust_1234567891"
    },
    "createdAt": "2024-01-01T12:00:00Z",
    "failedAt": "2024-01-01T12:00:03Z"
  }
}
```

#### payment.refunded
Triggered when a payment is refunded.

```json
{
  "id": "wh_1234567892",
  "type": "payment.refunded",
  "created": 1640995200,
  "data": {
    "id": "pay_1234567892",
    "originalPaymentId": "pay_1234567890",
    "amount": 99.99,
    "currency": "USD",
    "status": "refunded",
    "refundReason": "customer_request",
    "refundedAt": "2024-01-01T12:00:00Z",
    "metadata": {
      "orderId": "ord_1234567890",
      "customerId": "cust_1234567890"
    }
  }
}
```

### Compliance Events

#### compliance.violation
Triggered when a compliance rule is violated.

```json
{
  "id": "wh_1234567893",
  "type": "compliance.violation",
  "created": 1640995200,
  "data": {
    "id": "cv_1234567890",
    "framework": "PCI_DSS",
    "ruleId": "PCI-DSS-3.4",
    "severity": "high",
    "title": "Credit card data not encrypted",
    "description": "Transaction contains unencrypted credit card information",
    "entityType": "transaction",
    "entityId": "pay_1234567890",
    "status": "open",
    "violations": [
      {
        "rule": "PCI-DSS-3.4",
        "description": "Cardholder data must be encrypted",
        "location": "payment.data",
        "suggestedAction": "Implement end-to-end encryption"
      }
    ],
    "createdAt": "2024-01-01T12:00:00Z"
  }
}
```

#### compliance.resolved
Triggered when a compliance violation is resolved.

```json
{
  "id": "wh_1234567894",
  "type": "compliance.resolved",
  "created": 1640995200,
  "data": {
    "id": "cv_1234567890",
    "framework": "PCI_DSS",
    "ruleId": "PCI-DSS-3.4",
    "severity": "high",
    "title": "Credit card data not encrypted",
    "status": "resolved",
    "resolution": "Implemented AES-256 encryption for all cardholder data",
    "resolvedBy": "system",
    "resolvedAt": "2024-01-01T12:05:00Z"
  }
}
```

### Web3 Events

#### crypto.payment.completed
Triggered when a cryptocurrency payment is confirmed.

```json
{
  "id": "wh_1234567895",
  "type": "crypto.payment.completed",
  "created": 1640995200,
  "data": {
    "id": "cpay_1234567890",
    "amount": "100000000000000000",
    "currency": "ETH",
    "blockchain": "ethereum",
    "status": "confirmed",
    "transactionHash": "0x1234567890abcdef...",
    "blockNumber": 12345678,
    "fromAddress": "0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1",
    "toAddress": "0x8ba1f109551bD432803012645Hac136c22b82b20",
    "gasUsed": "21000",
    "gasPrice": "20000000000",
    "createdAt": "2024-01-01T12:00:00Z",
    "confirmedAt": "2024-01-01T12:00:30Z"
  }
}
```

#### crypto.payment.failed
Triggered when a cryptocurrency transaction fails.

```json
{
  "id": "wh_1234567896",
  "type": "crypto.payment.failed",
  "created": 1640995200,
  "data": {
    "id": "cpay_1234567891",
    "amount": "100000000000000000",
    "currency": "ETH",
    "blockchain": "ethereum",
    "status": "failed",
    "failureReason": "insufficient_funds",
    "transactionHash": "0xabcdef1234567890...",
    "fromAddress": "0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1",
    "toAddress": "0x8ba1f109551bD432803012645Hac136c22b82b20",
    "createdAt": "2024-01-01T12:00:00Z",
    "failedAt": "2024-01-01T12:00:05Z"
  }
}
```

### Integration Events

#### integration.connected
Triggered when a third-party integration is successfully connected.

```json
{
  "id": "wh_1234567897",
  "type": "integration.connected",
  "created": 1640995200,
  "data": {
    "id": "int_1234567890",
    "platform": "shopify",
    "provider": "shopify",
    "storeUrl": "https://mystore.myshopify.com",
    "status": "active",
    "capabilities": [
      "payment_processing",
      "webhooks",
      "inventory_sync"
    ],
    "createdAt": "2024-01-01T12:00:00Z"
  }
}
```

#### integration.disconnected
Triggered when an integration is disconnected.

```json
{
  "id": "wh_1234567898",
  "type": "integration.disconnected",
  "created": 1640995200,
  "data": {
    "id": "int_1234567890",
    "platform": "shopify",
    "reason": "api_key_revoked",
    "status": "disconnected",
    "disconnectedAt": "2024-01-01T12:00:00Z"
  }
}
```

### User Events

#### user.created
Triggered when a new user is created.

```json
{
  "id": "wh_1234567899",
  "type": "user.created",
  "created": 1640995200,
  "data": {
    "id": "usr_1234567890",
    "email": "user@example.com",
    "name": "John Doe",
    "role": "merchant",
    "verified": false,
    "createdAt": "2024-01-01T12:00:00Z"
  }
}
```

#### user.verified
Triggered when a user completes email/identity verification.

```json
{
  "id": "wh_1234567900",
  "type": "user.verified",
  "created": 1640995200,
  "data": {
    "id": "usr_1234567890",
    "email": "user@example.com",
    "verificationType": "email",
    "verifiedAt": "2024-01-01T12:00:00Z"
  }
}
```

## Webhook Implementation

### Basic Webhook Handler
```javascript
const express = require('express');
const app = express();

// Use raw body parser for webhook verification
app.use('/webhooks/sovhr', express.raw({ type: 'application/json' }));

app.post('/webhooks/sovhr', async (req, res) => {
    try {
        const signature = req.headers['x-sovhr-signature'];
        const timestamp = req.headers['x-sovhr-timestamp'];
        const payload = req.body;
        
        // Verify webhook
        if (!verifyWebhook(payload, signature, timestamp, process.env.SOVR_WEBHOOK_SECRET)) {
            return res.status(401).send('Unauthorized');
        }
        
        const event = JSON.parse(payload);
        
        // Process event based on type
        await handleWebhookEvent(event);
        
        res.status(200).send('OK');
    } catch (error) {
        console.error('Webhook processing failed:', error);
        res.status(500).send('Internal Server Error');
    }
});

async function handleWebhookEvent(event) {
    console.log(`Processing ${event.type} event:`, event.id);
    
    switch (event.type) {
        case 'payment.completed':
            await handlePaymentCompleted(event.data);
            break;
            
        case 'payment.failed':
            await handlePaymentFailed(event.data);
            break;
            
        case 'compliance.violation':
            await handleComplianceViolation(event.data);
            break;
            
        case 'crypto.payment.completed':
            await handleCryptoPaymentCompleted(event.data);
            break;
            
        case 'integration.connected':
            await handleIntegrationConnected(event.data);
            break;
            
        case 'user.created':
            await handleUserCreated(event.data);
            break;
            
        default:
            console.log(`Unhandled event type: ${event.type}`);
    }
}

// Event handlers
async function handlePaymentCompleted(payment) {
    // Update order status
    await updateOrderStatus(payment.metadata.orderId, 'paid');
    
    // Send confirmation email
    await sendOrderConfirmationEmail(payment.metadata.customerId, payment);
    
    // Log successful payment
    await logPaymentEvent('payment_completed', payment.id, payment);
}

async function handlePaymentFailed(payment) {
    // Update order status
    await updateOrderStatus(payment.metadata.orderId, 'payment_failed');
    
    // Send failure notification
    await sendPaymentFailureEmail(payment.metadata.customerId, payment);
    
    // Log failed payment
    await logPaymentEvent('payment_failed', payment.id, payment);
    
    // Attempt recovery (retry payment)
    if (payment.failureReason === 'network_error') {
        await retryPayment(payment.metadata.orderId);
    }
}

async function handleComplianceViolation(violation) {
    // Put related entity on hold
    if (violation.entityType === 'transaction') {
        await updateTransactionStatus(violation.entityId, 'on_hold');
    }
    
    // Send alert to compliance team
    await sendComplianceAlert(violation);
    
    // Auto-resolve if possible
    if (violation.severity === 'low') {
        await attemptAutoResolution(violation);
    }
}
```

### Advanced Webhook Handler with Idempotency
```javascript
class WebhookHandler {
    constructor() {
        this.processedEvents = new Set();
        this.pendingEvents = new Map();
    }
    
    async processEvent(event) {
        // Check idempotency
        if (this.processedEvents.has(event.id)) {
            console.log(`Event ${event.id} already processed`);
            return;
        }
        
        // Mark as processing
        this.processedEvents.add(event.id);
        this.pendingEvents.set(event.id, event);
        
        try {
            await this.handleWebhookEvent(event);
            
            // Remove from pending
            this.pendingEvents.delete(event.id);
            
            // Store processed event for persistence
            await this.storeProcessedEvent(event);
            
            console.log(`Successfully processed event ${event.id}`);
        } catch (error) {
            // Allow retry
            this.processedEvents.delete(event.id);
            this.pendingEvents.delete(event.id);
            
            console.error(`Failed to process event ${event.id}:`, error);
            throw error;
        }
    }
    
    async storeProcessedEvent(event) {
        // Store in database for persistence
        // This ensures idempotency even across restarts
    }
}

// Usage
const webhookHandler = new WebhookHandler();

app.post('/webhooks/sovhr', async (req, res) => {
    try {
        const event = JSON.parse(req.body);
        
        // Verify signature
        if (!verifyWebhookSignature(req.body, req.headers['x-sovhr-signature'], process.env.SOVR_WEBHOOK_SECRET)) {
            return res.status(401).send('Unauthorized');
        }
        
        // Process event asynchronously
        webhookHandler.processEvent(event)
            .then(() => res.status(200).send('OK'))
            .catch(error => {
                console.error('Event processing failed:', error);
                res.status(500).send('Internal Server Error');
            });
        
        // Return immediately
        res.status(200).send('OK');
    } catch (error) {
        res.status(400).send('Bad Request');
    }
});
```

### Retry Logic
```javascript
class WebhookRetryHandler {
    constructor(maxRetries = 3, baseDelay = 1000) {
        this.maxRetries = maxRetries;
        this.baseDelay = baseDelay;
        this.retryQueue = [];
    }
    
    async processWithRetry(event, handler) {
        let lastError;
        
        for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
            try {
                await handler(event);
                return; // Success
            } catch (error) {
                lastError = error;
                
                // Don't retry on client errors (4xx)
                if (error.status >= 400 && error.status < 500) {
                    throw error;
                }
                
                if (attempt < this.maxRetries) {
                    const delay = this.baseDelay * Math.pow(2, attempt - 1);
                    console.log(`Retrying event ${event.id} in ${delay}ms (attempt ${attempt})`);
                    
                    await this.scheduleRetry(event, handler, delay);
                    break; // Let the retry queue handle it
                }
            }
        }
        
        throw lastError;
    }
    
    async scheduleRetry(event, handler, delay) {
        setTimeout(async () => {
            try {
                await this.processWithRetry(event, handler);
            } catch (error) {
                console.error(`Retry failed for event ${event.id}:`, error);
                // Send to dead letter queue
                await this.sendToDeadLetterQueue(event, error);
            }
        }, delay);
    }
}

// Usage
const retryHandler = new WebhookRetryHandler();

async function handleEventWithRetry(event) {
    const handler = async (evt) => {
        switch (evt.type) {
            case 'payment.completed':
                await handlePaymentCompleted(evt.data);
                break;
            case 'compliance.violation':
                await handleComplianceViolation(evt.data);
                break;
            default:
                console.log(`Unhandled event: ${evt.type}`);
        }
    };
    
    await retryHandler.processWithRetry(event, handler);
}
```

## Webhook Testing

### Testing Utilities
```javascript
const crypto = require('crypto');

class WebhookTestHelper {
    constructor(secret) {
        this.secret = secret;
    }
    
    // Generate test webhook payload
    generateTestPayload(eventType, data = {}) {
        const event = {
            id: `wh_test_${Date.now()}`,
            type: eventType,
            created: Math.floor(Date.now() / 1000),
            data: data
        };
        
        return this.signPayload(JSON.stringify(event));
    }
    
    // Sign payload for testing
    signPayload(payload) {
        const signature = crypto
            .createHmac('sha256', this.secret)
            .update(payload)
            .digest('hex');
        
        return {
            payload,
            signature: `sha256=${signature}`
        };
    }
    
    // Send test webhook
    async sendTestWebhook(endpoint, eventType, data) {
        const { payload, signature } = this.generateTestPayload(eventType, data);
        
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-SOVR-Signature': signature,
                'X-SOVR-Timestamp': Math.floor(Date.now() / 1000).toString()
            },
            body: payload
        });
        
        return response;
    }
}

// Test example
const testHelper = new WebhookTestHelper(process.env.SOVR_WEBHOOK_SECRET);

// Test payment completed event
await testHelper.sendTestWebhook(
    'https://yourapp.com/webhooks/sovhr',
    'payment.completed',
    {
        id: 'pay_test_123',
        amount: 99.99,
        currency: 'USD',
        status: 'completed',
        metadata: {
            orderId: 'ord_test_123',
            customerId: 'cust_test_123'
        }
    }
);
```

### Webhook Testing with Postman
```javascript
// Postman Pre-request Script
const crypto = require('crypto');

const secret = pm.environment.get('SOVR_WEBHOOK_SECRET');
const payload = JSON.stringify(pm.request.body.raw);

const signature = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

pm.request.headers.add({
    key: 'X-SOVR-Signature',
    value: `sha256=${signature}`
});

pm.request.headers.add({
    key: 'X-SOVR-Timestamp',
    value: Math.floor(Date.now() / 1000).toString()
});
```

## Best Practices

### Security
1. **Always verify signatures** before processing webhooks
2. **Validate timestamps** to prevent replay attacks
3. **Use HTTPS** for webhook endpoints
4. **Implement rate limiting** to prevent abuse
5. **Log all webhook events** for auditing

### Reliability
1. **Implement idempotency** to handle duplicate events
2. **Use retry logic** for failed processing
3. **Process asynchronously** to avoid timeouts
4. **Monitor webhook delivery** success rates
5. **Set up dead letter queues** for failed events

### Performance
1. **Process events quickly** and respond immediately
2. **Use background jobs** for heavy processing
3. **Batch process** multiple events when possible
4. **Cache frequently accessed data**
5. **Monitor processing times** and optimize

### Monitoring
1. **Track webhook metrics** (delivery rate, success rate, processing time)
2. **Set up alerts** for webhook failures
3. **Monitor signature verification** failures
4. **Log all events** for debugging
5. **Regular testing** of webhook endpoints

## Debugging

### Common Issues

#### Signature Verification Failures
- Check if secret key matches between webhook and your endpoint
- Ensure raw body is used for signature calculation
- Verify timestamp is within acceptable range

#### Webhook Timeouts
- Process events asynchronously
- Return 200 immediately after verification
- Use background jobs for heavy processing

#### Duplicate Event Processing
- Implement idempotency keys
- Check processed events before handling
- Use database transactions for consistency

#### Event Ordering
- Events may arrive out of order
- Use event timestamps for chronological processing
- Implement state reconciliation logic

### Debug Headers
SOVR sends helpful headers for debugging:

```
X-SOVR-Event-ID: wh_1234567890
X-SOVR-Signature: sha256=abc123...
X-SOVR-Timestamp: 1640995200
X-SOVR-Version: 1.0
X-SOVR-Retries: 0
```

## Support

For webhook support:
- **Email**: webhook-support@sovhr.financial
- **Documentation**: https://docs.sovhr.financial/webhooks
- **Slack**: #webhooks
- **Status Page**: https://status.sovhr.financial/webhooks