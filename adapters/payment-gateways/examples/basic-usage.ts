/**
 * Basic Usage Example
 * Demonstrates common payment gateway operations
 */

import {
  UniversalPaymentGatewayManager,
  PaymentStatus,
  BasePaymentRequest,
  RefundRequest
} from '../index';

// Example configuration
const config = {
  // Stripe Configuration
  stripe: {
    secretKey: 'sk_test_your_stripe_secret_key',
    clientId: 'ca_your_stripe_client_id',
    merchantId: 'acct_your_merchant_id',
    webhookSecret: 'whsec_your_webhook_secret',
    environment: 'sandbox',
    redirectUri: 'http://localhost:3000/stripe/callback',
    returnUrl: 'http://localhost:3000/success',
    cancelUrl: 'http://localhost:3000/cancel'
  },
  
  // PayPal Configuration
  paypal: {
    clientId: 'your_paypal_client_id',
    clientSecret: 'your_paypal_client_secret',
    environment: 'sandbox',
    redirectUri: 'http://localhost:3000/paypal/callback',
    webhookId: 'your_webhook_id'
  },
  
  // Square Configuration
  square: {
    accessToken: 'sq0atp-your_square_access_token',
    applicationId: 'sandbox-sq0idb-your_square_app_id',
    clientSecret: 'your_square_client_secret',
    merchantId: 'your_merchant_id',
    webhookSignatureKey: 'your_webhook_signature_key',
    environment: 'sandbox',
    businessName: 'Your Business Name'
  },
  
  // Settlement Engine
  settlementEngine: {
    endpoint: 'http://localhost:8080',
    apiKey: 'your_settlement_api_key',
    timeout: 10000,
    retryAttempts: 3
  }
};

async function basicUsageExample() {
  console.log('=== Universal Payment Gateway - Basic Usage Example ===\n');

  try {
    // 1. Initialize the gateway manager
    console.log('1. Initializing Payment Gateway Manager...');
    const gatewayManager = new UniversalPaymentGatewayManager();
    console.log('✓ Gateway Manager initialized\n');

    // 2. Create a payment request
    console.log('2. Creating payment request...');
    const paymentRequest: BasePaymentRequest = {
      amount: 2999, // $29.99 in cents
      currency: 'USD',
      orderId: `order_${Date.now()}`,
      customerId: 'customer_12345',
      description: 'Premium Subscription - Monthly Plan',
      metadata: {
        product: 'subscription',
        plan: 'premium',
        billing_cycle: 'monthly',
        customer_email: 'customer@example.com'
      },
      idempotencyKey: `payment_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    };
    console.log('✓ Payment request created:', JSON.stringify(paymentRequest, null, 2));

    // 3. Process the payment with automatic failover
    console.log('\n3. Processing payment with automatic failover...');
    const paymentResponse = await gatewayManager.processPayment(paymentRequest);
    
    console.log('Payment Response:');
    console.log(`  ID: ${paymentResponse.id}`);
    console.log(`  Status: ${paymentResponse.status}`);
    console.log(`  Amount: $${(paymentResponse.amount / 100).toFixed(2)} ${paymentResponse.currency}`);
    console.log(`  Net Amount: $${(paymentResponse.netAmount / 100).toFixed(2)} ${paymentResponse.currency}`);
    
    if (paymentResponse.error) {
      console.log(`  Error: ${paymentResponse.error.message}`);
      console.log(`  Error Code: ${paymentResponse.error.code}`);
    }

    // 4. If payment was successful, demonstrate other operations
    if (paymentResponse.status === PaymentStatus.SUCCEEDED) {
      console.log('\n4. Payment successful! Demonstrating additional operations...\n');

      // 4a. Get optimal gateway for a payment
      console.log('4a. Finding optimal gateway for different scenarios...');
      
      const scenarios = [
        { amount: 1000, currency: 'USD', method: 'card', location: 'US' },
        { amount: 1500, currency: 'EUR', method: 'paypal', location: 'EU' },
        { amount: 500, currency: 'USD', method: 'apple_pay', location: 'US' }
      ];

      for (const scenario of scenarios) {
        const optimal = await gatewayManager.getOptimalGateway(
          scenario.amount,
          scenario.currency,
          scenario.method,
          scenario.location
        );
        console.log(`  ${scenario.currency} ${scenario.method} → ${optimal || 'No suitable gateway'}`);
      }

      // 4b. Get account balance
      console.log('\n4b. Getting consolidated account balance...');
      const balances = await gatewayManager.getConsolidatedBalance();
      
      console.log('Available Balances:');
      for (const balance of balances) {
        console.log(`  ${balance.currency}: $${(balance.available / 100).toFixed(2)} available`);
      }

      // 4c. Process a refund (demonstration)
      console.log('\n4c. Processing refund...');
      const refundRequest: RefundRequest = {
        paymentId: paymentResponse.id,
        amount: 1500, // Partial refund of $15.00
        currency: paymentResponse.currency,
        reason: 'customer_requested',
        metadata: {
          reason_code: 'service_issue',
          refund_type: 'partial'
        }
      };

      const refundResponse = await gatewayManager.processRefund(refundRequest);
      console.log(`Refund Response: ${refundResponse.status} - ID: ${refundResponse.id}`);

    } else {
      console.log('\n❌ Payment failed - skipping additional operations\n');
    }

    // 5. Get consolidated metrics
    console.log('5. Getting consolidated metrics...');
    const metrics = await gatewayManager.getConsolidatedMetrics();
    
    console.log('Overall Metrics:');
    console.log(`  Total Gateways: ${metrics.totalGateways}`);
    console.log(`  Gateway Details:`, metrics.gateways);

    // 6. Perform health check
    console.log('\n6. Performing health check...');
    const healthStatus = await gatewayManager.performHealthCheck();
    
    console.log('Gateway Health Status:');
    for (const [gatewayName, health] of Object.entries(healthStatus)) {
      console.log(`  ${gatewayName}: ${health.status}${health.latency ? ` (${health.latency}ms)` : ''}`);
    }

    // 7. Webhook handling example
    console.log('\n7. Webhook handling example...');
    const sampleWebhookPayload = {
      id: 'evt_sample_webhook',
      type: 'payment.succeeded',
      data: {
        paymentId: paymentResponse.id,
        amount: paymentResponse.amount,
        currency: paymentResponse.currency
      },
      created: Math.floor(Date.now() / 1000)
    };

    const sampleSignature = 'sha256=sample_signature_hash';
    
    try {
      // Note: In real usage, you'd need to specify which gateway the webhook is from
      console.log('  Sample webhook prepared (actual handling requires gateway specification)');
      console.log(`  Payload: ${JSON.stringify(sampleWebhookPayload)}`);
    } catch (error) {
      console.log(`  Webhook error: ${error.message}`);
    }

    console.log('\n=== Example Complete ===');

    // Cleanup
    gatewayManager.destroy();
    
  } catch (error) {
    console.error('Example failed:', error);
  }
}

// Advanced usage example with specific gateway operations
async function advancedUsageExample() {
  console.log('\n=== Advanced Usage Example ===\n');

  try {
    const gatewayManager = new UniversalPaymentGatewayManager();
    
    // Work with individual gateways
    const stripeGateway = gatewayManager.getGateway('stripe');
    const paypalGateway = gatewayManager.getGateway('paypal');
    const squareGateway = gatewayManager.getGateway('square');

    console.log('Available Gateways:');
    const enabledGateways = gatewayManager.getEnabledGateways();
    enabledGateways.forEach(gateway => {
      console.log(`  - ${gateway.name} (Priority: ${gateway.priority}, Enabled: ${gateway.enabled})`);
    });

    // Multi-currency operations
    if (stripeGateway) {
      console.log('\n1. Multi-currency demonstration...');
      
      const currencies = await stripeGateway.adapter.getSupportedCurrencies();
      console.log(`  Supported currencies: ${currencies.join(', ')}`);
      
      const rates = await stripeGateway.adapter.getExchangeRates('USD');
      console.log('  Exchange rates (sample):');
      Object.entries(rates.rates).slice(0, 5).forEach(([currency, rate]) => {
        console.log(`    ${currency}: ${rate}`);
      });

      // Currency conversion example
      const convertedAmount = await stripeGateway.adapter.convertAmount(
        2999, // $29.99
        'USD',
        'EUR'
      );
      console.log(`  $29.99 USD = €${(convertedAmount / 100).toFixed(2)} EUR`);
    }

    // Settlement operations
    console.log('\n2. Settlement operations...');
    
    const settlements = await gatewayManager.getConsolidatedSettlements({
      startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
      endDate: new Date()
    });
    
    console.log(`  Found ${settlements.length} settlements in the last 30 days`);
    const totalVolume = settlements.reduce((sum, s) => sum + s.amount, 0);
    console.log(`  Total volume: $${(totalVolume / 100).toFixed(2)}`);

    // Chargeback management
    console.log('\n3. Chargeback management...');
    
    const chargebacks = await gatewayManager.getConsolidatedChargebacks({
      status: 'OPEN'
    });
    
    console.log(`  Open chargebacks: ${chargebacks.length}`);
    
    if (chargebacks.length > 0 && stripeGateway) {
      // Example of responding to a chargeback
      const firstChargeback = chargebacks[0];
      console.log(`  Example chargeback: ${firstChargeback.id} - ${firstChargeback.reason}`);
      
      // In real implementation, you'd gather evidence and submit response
      console.log('  (In real usage: gather evidence and submit dispute response)');
    }

    // Settlement engine integration
    if (stripeGateway && stripeGateway.enabled) {
      console.log('\n4. Settlement engine integration...');
      
      try {
        // Request manual settlement
        const manualSettlement = await stripeGateway.adapter.requestManualSettlement(
          10000, // $100.00
          'USD'
        );
        
        console.log(`  Manual settlement requested: ${manualSettlement.id}`);
        console.log(`  Status: ${manualSettlement.status}`);
        
        // Integrate with settlement engine
        await stripeGateway.adapter.integrateWithSettlementEngine(manualSettlement);
        console.log('  ✓ Settlement data sent to settlement engine');
        
      } catch (error) {
        console.log(`  Settlement request failed: ${error.message}`);
      }
    }

    // Compliance validation
    console.log('\n5. Compliance validation...');
    
    for (const gateway of enabledGateways) {
      try {
        const compliance = await gateway.adapter.getPCIComplianceData();
        const validation = await gateway.adapter.validateCompliance();
        
        console.log(`  ${gateway.name}:`);
        console.log(`    PCI Level: ${compliance.compliantLevel}`);
        console.log(`    Compliant: ${validation.compliant ? 'Yes' : 'No'}`);
        if (validation.issues.length > 0) {
          console.log(`    Issues: ${validation.issues.join(', ')}`);
        }
      } catch (error) {
        console.log(`  ${gateway.name}: Compliance check failed - ${error.message}`);
      }
    }

    // Error handling and retry logic
    console.log('\n6. Error handling demonstration...');
    
    const invalidPaymentRequest: BasePaymentRequest = {
      amount: -100, // Invalid amount
      currency: 'INVALID',
      orderId: 'test_invalid'
    };
    
    try {
      const response = await gatewayManager.processPayment(invalidPaymentRequest);
      console.log(`  Invalid payment result: ${response.status}`);
    } catch (error) {
      console.log(`  Caught error: ${error.message}`);
    }

    gatewayManager.destroy();
    console.log('\n=== Advanced Example Complete ===');

  } catch (error) {
    console.error('Advanced example failed:', error);
  }
}

// Run examples if this file is executed directly
if (require.main === module) {
  basicUsageExample()
    .then(() => advancedUsageExample())
    .then(() => {
      console.log('\n✅ All examples completed successfully!');
    })
    .catch(error => {
      console.error('\n❌ Examples failed:', error);
      process.exit(1);
    });
}

export {
  basicUsageExample,
  advancedUsageExample
};