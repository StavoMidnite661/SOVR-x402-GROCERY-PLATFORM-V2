# SOVR SDK Documentation

## Overview

SOVR provides official SDKs for multiple programming languages to make integration easier. Each SDK is designed to be lightweight, fast, and provide a native experience for developers.

## Available SDKs

### JavaScript/TypeScript SDK

#### Installation
```bash
npm install @sovhr/sdk
```

#### Basic Usage
```typescript
import { SovhrClient } from '@sovhr/sdk';

// Initialize client
const sovhr = new SovhrClient({
  apiKey: 'your_api_key',
  environment: 'production' // or 'sandbox'
});

// Create a payment
const payment = await sovhr.payments.create({
  amount: 99.99,
  currency: 'USD',
  paymentMethod: {
    type: 'card',
    token: 'pm_1234567890'
  },
  metadata: {
    orderId: 'ord_1234567890'
  }
});

console.log('Payment status:', payment.status);
```

#### Advanced Features

##### Web3 Integration
```typescript
// Crypto payments
const cryptoPayment = await sovhr.web3.payments.create({
  amount: '100000000000000000', // 0.1 ETH in wei
  currency: 'ETH',
  fromAddress: '0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1',
  toAddress: '0x8ba1f109551bD432803012645Hac136c22b82b20',
  blockchain: 'ethereum'
});

// Get wallet balance
const balance = await sovhr.web3.getBalance({
  walletAddress: '0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1',
  blockchain: 'ethereum'
});

console.log('ETH Balance:', balance.balance);
```

##### Compliance Checking
```typescript
// Validate transaction compliance
const compliance = await sovhr.compliance.validate({
  entityType: 'transaction',
  entityData: {
    amount: 1000,
    currency: 'USD',
    recipient: 'acc_1234567890'
  },
  frameworks: ['PCI_DSS', 'AML_BSA']
});

if (!compliance.isCompliant) {
  console.log('Compliance violations:', compliance.violations);
}
```

##### Batch Operations
```typescript
// Batch payment processing
const batchResult = await sovhr.payments.batchCreate([
  {
    amount: 50,
    currency: 'USD',
    paymentMethod: { type: 'card', token: 'pm_1' }
  },
  {
    amount: 75,
    currency: 'USD',
    paymentMethod: { type: 'card', token: 'pm_2' }
  }
]);

console.log('Batch processed:', batchResult.successful, '/', batchResult.total);
```

##### Real-time Webhooks
```typescript
// Webhook event handler
sovhr.webhooks.on('payment.completed', (event) => {
  console.log('Payment completed:', event.data.id);
  
  // Update your system
  updateOrderStatus(event.data.metadata.orderId, 'paid');
});

sovhr.webhooks.on('compliance.violation', (event) => {
  console.log('Compliance violation:', event.data.violations);
  
  // Handle compliance issue
  handleComplianceViolation(event.data);
});

// Start webhook server
await sovhr.webhooks.startServer({
  port: 3000,
  webhookSecret: 'your_webhook_secret'
});
```

### Python SDK

#### Installation
```bash
pip install sovhr-python
```

#### Basic Usage
```python
from sovhr import SovhrClient

# Initialize client
sovhr = SovhrClient(
    api_key='your_api_key',
    environment='production'  # or 'sandbox'
)

# Create payment
payment = sovhr.payments.create({
    'amount': 99.99,
    'currency': 'USD',
    'payment_method': {
        'type': 'card',
        'token': 'pm_1234567890'
    },
    'metadata': {
        'order_id': 'ord_1234567890'
    }
})

print(f"Payment status: {payment.status}")
```

#### Web3 Integration
```python
# Crypto payment
crypto_payment = sovhr.web3.payments.create({
    'amount': '100000000000000000',  # 0.1 ETH in wei
    'currency': 'ETH',
    'from_address': '0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1',
    'to_address': '0x8ba1f109551bD432803012645Hac136c22b82b20',
    'blockchain': 'ethereum'
})

# Get wallet balance
balance = sovhr.web3.get_balance({
    'wallet_address': '0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1',
    'blockchain': 'ethereum'
})

print(f"ETH Balance: {balance.balance}")
```

#### Compliance Checking
```python
# Validate transaction
compliance = sovhr.compliance.validate({
    'entity_type': 'transaction',
    'entity_data': {
        'amount': 1000,
        'currency': 'USD',
        'recipient': 'acc_1234567890'
    },
    'frameworks': ['PCI_DSS', 'AML_BSA']
})

if not compliance.is_compliant:
    print(f"Compliance violations: {compliance.violations}")
```

#### Async Support
```python
import asyncio
from sovhr import AsyncSovhrClient

async def process_payments():
    async with AsyncSovhrClient(api_key='your_api_key') as sovhr:
        # Create multiple payments concurrently
        tasks = [
            sovhr.payments.create({
                'amount': amount,
                'currency': 'USD',
                'payment_method': {'type': 'card', 'token': f'pm_{i}'}
            })
            for i, amount in enumerate([50, 75, 100], 1)
        ]
        
        payments = await asyncio.gather(*tasks)
        return payments

# Run async function
payments = asyncio.run(process_payments())
print(f"Created {len(payments)} payments")
```

### PHP SDK

#### Installation
```bash
composer require sovhr/sovhr-php
```

#### Basic Usage
```php
<?php
require 'vendor/autoload.php';

use Sovhr\SovhrClient;

// Initialize client
$sovhr = new SovhrClient([
    'api_key' => 'your_api_key',
    'environment' => 'production' // or 'sandbox'
]);

// Create payment
$payment = $sovhr->payments()->create([
    'amount' => 99.99,
    'currency' => 'USD',
    'payment_method' => [
        'type' => 'card',
        'token' => 'pm_1234567890'
    ],
    'metadata' => [
        'order_id' => 'ord_1234567890'
    ]
]);

echo "Payment status: " . $payment->status;
```

#### Webhook Handling
```php
<?php
// Webhook endpoint
use Sovhr\SovhrClient;
use Sovhr\WebhookHandler;

$sovhr = new SovhrClient(['api_key' => 'your_api_key']);
$webhookHandler = new WebhookHandler($sovhr);

// Handle webhook events
$webhookHandler->handle('payment.completed', function($event) {
    $payment = $event->data;
    
    // Update order status
    updateOrderStatus($payment->metadata->order_id, 'paid');
    
    echo "Payment {$payment->id} completed";
});

$webhookHandler->handle('compliance.violation', function($event) {
    $violation = $event->data;
    
    // Handle compliance issue
    handleComplianceViolation($violation);
    
    echo "Compliance violation: {$violation->title}";
});

// Process incoming webhook
$webhookHandler->process($_POST, $_SERVER['HTTP_X_SOVR_SIGNATURE']);
```

#### Error Handling
```php
<?php
try {
    $payment = $sovhr->payments()->create([
        'amount' => 99.99,
        'currency' => 'USD',
        'payment_method' => [
            'type' => 'card',
            'token' => 'pm_invalid_token'
        ]
    ]);
} catch (\Sovhr\PaymentDeclinedException $e) {
    echo "Payment declined: " . $e->getMessage();
} catch (\Sovhr\ComplianceViolationException $e) {
    echo "Compliance violation: " . $e->getMessage();
    foreach ($e->getViolations() as $violation) {
        echo "- {$violation->title}: {$violation->description}\n";
    }
} catch (\Sovhr\ValidationException $e) {
    echo "Validation error: " . $e->getMessage();
    foreach ($e->getErrors() as $field => $error) {
        echo "- {$field}: {$error}\n";
    }
} catch (\Sovhr\SovhrException $e) {
    echo "General error: " . $e->getMessage();
}
```

### Ruby SDK

#### Installation
```ruby
gem install sovhr
```

#### Basic Usage
```ruby
require 'sovhr'

# Initialize client
sovhr = Sovhr::Client.new(
  api_key: 'your_api_key',
  environment: 'production' # or 'sandbox'
)

# Create payment
payment = sovhr.payments.create(
  amount: 99.99,
  currency: 'USD',
  payment_method: {
    type: 'card',
    token: 'pm_1234567890'
  },
  metadata: {
    order_id: 'ord_1234567890'
  }
)

puts "Payment status: #{payment.status}"
```

#### Web3 Integration
```ruby
# Crypto payment
crypto_payment = sovhr.web3.payments.create(
  amount: '100000000000000000', # 0.1 ETH in wei
  currency: 'ETH',
  from_address: '0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1',
  to_address: '0x8ba1f109551bD432803012645Hac136c22b82b20',
  blockchain: 'ethereum'
)

# Get wallet balance
balance = sovhr.web3.get_balance(
  wallet_address: '0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1',
  blockchain: 'ethereum'
)

puts "ETH Balance: #{balance.balance}"
```

#### Active Support Integration
```ruby
# Rails integration
class PaymentsController < ApplicationController
  def create
    begin
      @payment = sovhr.payments.create(payment_params)
      
      if @payment.status == 'completed'
        redirect_to @payment, notice: 'Payment successful!'
      else
        render :new, alert: 'Payment failed. Please try again.'
      end
    rescue Sovhr::ComplianceViolation => e
      redirect_to new_payment_path, alert: "Compliance violation: #{e.message}"
    end
  end
  
  private
  
  def payment_params
    params.require(:payment).permit(:amount, :currency, :token)
  end
  
  def sovhr
    @sovhr ||= Sovhr::Client.new(api_key: Rails.application.credentials.sovhr_api_key)
  end
end
```

### Go SDK

#### Installation
```bash
go get github.com/sovhr/go-sdk
```

#### Basic Usage
```go
package main

import (
    "fmt"
    "github.com/sovhr/go-sdk/sovhr"
)

func main() {
    // Initialize client
    client := sovhr.NewClient(&sovhr.Config{
        APIKey:      "your_api_key",
        Environment: sovhr.EnvironmentProduction, // or EnvironmentSandbox
    })
    
    // Create payment
    payment, err := client.Payments.Create(&sovhr.PaymentRequest{
        Amount: 99.99,
        Currency: "USD",
        PaymentMethod: &sovhr.PaymentMethod{
            Type: "card",
            Token: "pm_1234567890",
        },
        Metadata: map[string]interface{}{
            "order_id": "ord_1234567890",
        },
    })
    
    if err != nil {
        fmt.Printf("Error creating payment: %v\n", err)
        return
    }
    
    fmt.Printf("Payment status: %s\n", payment.Status)
}
```

#### Web3 Integration
```go
// Crypto payment
cryptoPayment, err := client.Web3.Payments.Create(&sovhr.CryptoPaymentRequest{
    Amount:      "100000000000000000", // 0.1 ETH in wei
    Currency:    "ETH",
    FromAddress: "0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1",
    ToAddress:   "0x8ba1f109551bD432803012645Hac136c22b82b20",
    Blockchain:  "ethereum",
})

if err != nil {
    fmt.Printf("Error creating crypto payment: %v\n", err)
    return
}

fmt.Printf("Crypto payment status: %s\n", cryptoPayment.Status)
```

#### Batch Operations
```go
// Batch payment processing
requests := []*sovhr.PaymentRequest{
    {
        Amount:   50.00,
        Currency: "USD",
        PaymentMethod: &sovhr.PaymentMethod{
            Type:  "card",
            Token: "pm_1",
        },
    },
    {
        Amount:   75.00,
        Currency: "USD",
        PaymentMethod: &sovhr.PaymentMethod{
            Type:  "card",
            Token: "pm_2",
        },
    },
}

batchResult, err := client.Payments.BatchCreate(requests)
if err != nil {
    fmt.Printf("Error creating batch: %v\n", err)
    return
}

fmt.Printf("Batch processed: %d/%d successful\n", 
    batchResult.Successful, batchResult.Total)
```

#### Context Support
```go
import "context"

// With context for cancellation
ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
defer cancel()

payment, err := client.Payments.CreateWithContext(ctx, &sovhr.PaymentRequest{
    Amount:   99.99,
    Currency: "USD",
    // ... other fields
})

if err != nil {
    if ctx.Err() == context.DeadlineExceeded {
        fmt.Println("Payment request timed out")
    } else {
        fmt.Printf("Error: %v\n", err)
    }
}
```

### Java SDK

#### Installation (Maven)
```xml
<dependency>
    <groupId>com.sovhr</groupId>
    <artifactId>java-sdk</artifactId>
    <version>1.0.0</version>
</dependency>
```

#### Installation (Gradle)
```gradle
implementation 'com.sovhr:java-sdk:1.0.0'
```

#### Basic Usage
```java
import com.sovhr.SovhrClient;
import com.sovhr.models.PaymentRequest;
import com.sovhr.models.PaymentMethod;

public class Example {
    public static void main(String[] args) {
        // Initialize client
        SovhrClient client = new SovhrClient.Builder()
            .apiKey("your_api_key")
            .environment(Environment.PRODUCTION) // or Environment.SANDBOX
            .build();
        
        // Create payment
        PaymentRequest request = new PaymentRequest.Builder()
            .amount(99.99)
            .currency("USD")
            .paymentMethod(new PaymentMethod.Builder()
                .type("card")
                .token("pm_1234567890")
                .build())
            .metadata(Map.of("order_id", "ord_1234567890"))
            .build();
        
        try {
            Payment payment = client.payments().create(request);
            System.out.println("Payment status: " + payment.getStatus());
        } catch (SovhrException e) {
            System.err.println("Error creating payment: " + e.getMessage());
        }
    }
}
```

#### Async Support
```java
import java.util.concurrent.CompletableFuture;

// Async payment processing
CompletableFuture<Payment> paymentFuture = client.payments()
    .createAsync(request)
    .thenApply(payment -> {
        System.out.println("Payment created: " + payment.getId());
        return payment;
    })
    .thenAccept(payment -> {
        // Update order status
        updateOrderStatus(payment.getMetadata().get("order_id"), "paid");
    })
    .exceptionally(throwable -> {
        System.err.println("Payment failed: " + throwable.getMessage());
        return null;
    });

// Wait for completion
paymentFuture.join();
```

#### Spring Boot Integration
```java
import org.springframework.stereotype.Service;
import com.sovhr.SovhrClient;
import com.sovhr.models.PaymentRequest;

@Service
public class PaymentService {
    private final SovhrClient sovhrClient;
    
    public PaymentService() {
        this.sovhrClient = new SovhrClient.Builder()
            .apiKey(System.getenv("SOVR_API_KEY"))
            .environment(Environment.PRODUCTION)
            .build();
    }
    
    public Payment processPayment(PaymentRequest request) {
        try {
            return sovhrClient.payments().create(request);
        } catch (SovhrException e) {
            throw new PaymentProcessingException("Failed to process payment", e);
        }
    }
    
    public CompletableFuture<Payment> processPaymentAsync(PaymentRequest request) {
        return sovhrClient.payments().createAsync(request);
    }
}

@RestController
public class PaymentController {
    @Autowired
    private PaymentService paymentService;
    
    @PostMapping("/payments")
    public ResponseEntity<Payment> createPayment(@RequestBody PaymentRequest request) {
        try {
            Payment payment = paymentService.processPayment(request);
            return ResponseEntity.ok(payment);
        } catch (PaymentProcessingException e) {
            return ResponseEntity.badRequest().build();
        }
    }
}
```

## SDK Features Comparison

| Feature | JavaScript | Python | PHP | Ruby | Go | Java |
|---------|------------|---------|-----|------|----|-----|
| **Basic Payments** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Web3 Integration** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Compliance** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Batch Operations** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Async Support** | ✅ | ✅ | ✅ | ✅ | N/A | ✅ |
| **Webhook Handling** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Error Handling** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Type Safety** | TypeScript | No | No | No | Strong | Strong |
| **Framework Integration** | Express, Next.js | Django, Flask | Laravel, Symfony | Rails | Gin, Echo | Spring Boot |

## Common Patterns

### Authentication
```typescript
// All SDKs follow similar authentication patterns
const client = new SovhrClient({
  apiKey: process.env.SOVR_API_KEY,
  environment: process.env.NODE_ENV === 'production' ? 'production' : 'sandbox'
});
```

### Error Handling
```typescript
try {
  const payment = await client.payments.create(request);
} catch (error) {
  if (error instanceof Sovhr.PaymentDeclinedError) {
    // Handle declined payment
  } else if (error instanceof Sovhr.ComplianceViolationError) {
    // Handle compliance violation
  } else if (error instanceof Sovhr.ValidationError) {
    // Handle validation errors
  } else {
    // Handle general errors
  }
}
```

### Webhook Verification
```typescript
// All SDKs provide webhook verification
import { verifyWebhook } from '@sovhr/sdk';

app.post('/webhooks/sovhr', express.raw({ type: 'application/json' }), (req, res) => {
  const signature = req.headers['x-sovhr-signature'] as string;
  
  if (!verifyWebhook(req.body, signature, process.env.SOVR_WEBHOOK_SECRET)) {
    return res.status(401).send('Invalid signature');
  }
  
  const event = JSON.parse(req.body);
  handleEvent(event);
  
  res.status(200).send('OK');
});
```

## Migration Guide

### From Stripe
```typescript
// Stripe
const stripe = require('stripe')(process.env.STRIPE_KEY);
const charge = await stripe.charges.create({
  amount: 9999,
  currency: 'usd',
  source: token
});

// SOVR
const sovhr = new SovhrClient({ apiKey: process.env.SOVR_API_KEY });
const payment = await sovhr.payments.create({
  amount: 99.99,
  currency: 'USD',
  paymentMethod: { type: 'card', token: token }
});
```

### From PayPal
```typescript
// PayPal
const paypal = require('@paypal/checkout-server-sdk');
const request = new paypal.orders.OrdersCreateRequest();
request.requestBody({
  intent: 'CAPTURE',
  purchase_units: [{ amount: { currency_code: 'USD', value: '99.99' } }]
});

// SOVR
const payment = await sovhr.payments.create({
  amount: 99.99,
  currency: 'USD',
  paymentMethod: { type: 'paypal', token: paypalOrderId }
});
```

## Best Practices

### Performance
1. **Use batch operations** for multiple payments
2. **Enable async/await** for better concurrency
3. **Cache frequently accessed data** locally
4. **Use connection pooling** for database-backed applications

### Security
1. **Never expose API keys** in client-side code
2. **Validate all webhooks** with signatures
3. **Use environment variables** for configuration
4. **Implement proper error handling** for security

### Monitoring
1. **Log all API calls** for debugging
2. **Monitor API usage** to avoid rate limits
3. **Track error rates** and types
4. **Set up alerts** for critical failures

## Support

For SDK support:
- **Email**: sdk-support@sovhr.financial
- **Documentation**: https://docs.sovhr.financial/sdks
- **GitHub Issues**: https://github.com/sovhr/sdk-issues
- **Stack Overflow**: Use tag `sovhr-sdk`