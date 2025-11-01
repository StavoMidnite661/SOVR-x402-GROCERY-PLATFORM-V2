# POS System Integration Adapters

A comprehensive TypeScript/Node.js implementation of universal Point-of-Sale (POS) system integration adapters supporting Square, Toast, Clover, and traditional POS systems.

## 🚀 Features

### Core Functionality
- **Universal POS Integration**: Single interface for multiple POS systems
- **Hardware Abstraction**: Support for various card readers, printers, and peripherals
- **Payment Processing**: Credit cards, digital wallets, cash, gift cards
- **Receipt Generation**: Thermal and digital receipts with customizable templates
- **Offline Transactions**: Queue and sync transactions when connectivity returns
- **Real-time Verification**: Immediate transaction status and verification
- **Compliance Integration**: PCI DSS, fraud detection, AML checks

### Supported POS Systems
- **Square POS**: Complete integration with Square hardware and services
- **Toast POS**: Restaurant-focused POS with order management and webhooks
- **Clover POS**: Advanced POS with app marketplace and reporting
- **Traditional POS**: Generic protocol support for legacy systems

### Hardware Support
- **Card Readers**: EMV, NFC, contactless, magnetic stripe
- **Receipt Printers**: Thermal, impact, digital formats
- **Cash Drawers**: Programmable trigger systems
- **Barcode Scanners**: Various protocols and interfaces

### Security & Compliance
- **PCI DSS Compliance**: Level 1 compliance for card processing
- **Fraud Detection**: Real-time fraud pattern analysis
- **AML Checks**: Anti-money laundering validation
- **AVS Validation**: Address verification for cards
- **Encryption**: End-to-end encryption for sensitive data

## 📋 Requirements

- Node.js 18+ 
- TypeScript 5.0+
- Modern hardware with appropriate drivers

## 🛠️ Installation

```bash
cd adapters/pos-systems
npm install
```

## 🔧 Configuration

### Environment Variables

```bash
# Square Configuration
SQUARE_API_KEY=your_square_api_key
SQUARE_API_SECRET=your_square_api_secret
SQUARE_MERCHANT_ID=your_merchant_id
SQUARE_LOCATION_ID=your_location_id
SQUARE_ENVIRONMENT=sandbox # or production

# Toast Configuration
TOAST_API_KEY=your_toast_api_key
TOAST_API_SECRET=your_toast_api_secret
TOAST_RESTAURANT_GUID=your_restaurant_guid
TOAST_ENVIRONMENT=sandbox # or production

# Clover Configuration
CLOVER_ACCESS_TOKEN=your_clover_access_token
CLOVER_CLIENT_SECRET=your_clover_client_secret
CLOVER_MERCHANT_ID=your_merchant_id
CLOVER_ENVIRONMENT=sandbox # or production
```

### Example Configurations

```typescript
import { EXAMPLE_CONFIGS } from './pos-adapters';

const squareConfig = EXAMPLE_CONFIGS.square;
const toastConfig = EXAMPLE_CONFIGS.toast;
const cloverConfig = EXAMPLE_CONFIGS.clover;
const traditionalConfig = EXAMPLE_CONFIGS.verifone;
```

## 🚀 Usage

### Basic Usage

```typescript
import { initializePosAdapter, universalFactory } from './pos-adapters';

// Initialize Square adapter
const squareAdapter = await initializePosAdapter({
  systemType: 'square',
  apiKey: 'your_api_key',
  apiSecret: 'your_secret',
  merchantId: 'your_merchant_id',
  locationId: 'your_location_id',
  environment: 'sandbox'
});

// Process a payment
const paymentRequest: PaymentRequest = {
  amount: 25.99,
  currency: 'USD',
  paymentMethod: {
    type: 'card',
    subtype: 'chip',
    card: {
      lastFourDigits: '1234',
      cardType: 'visa'
    }
  },
  transactionId: 'txn_123',
  tipAmount: 3.00,
  taxAmount: 2.01
};

const response = await squareAdapter.processPayment(paymentRequest);
console.log('Payment result:', response);
```

### Using the Universal Factory

```typescript
import { universalFactory } from './pos-adapters';

// Create adapter with automatic type detection
const adapter = await universalFactory.createAdapter(config);

// Get supported systems
const supportedSystems = universalFactory.getSupportedSystems();
console.log('Supported systems:', supportedSystems);
```

### Processing Different Transaction Types

```typescript
// Credit Card Payment
const cardPayment: PaymentRequest = {
  amount: 45.50,
  currency: 'USD',
  paymentMethod: {
    type: 'card',
    subtype: 'contactless',
    card: {
      lastFourDigits: '5678',
      cardType: 'mastercard',
      expiryMonth: 12,
      expiryYear: 2025
    }
  },
  transactionId: 'txn_card_001'
};

// Digital Wallet Payment
const walletPayment: PaymentRequest = {
  amount: 78.25,
  currency: 'USD',
  paymentMethod: {
    type: 'digital_wallet',
    subtype: 'apple_pay',
    digitalWallet: {
      provider: 'apple_pay',
      token: 'apple_pay_token'
    }
  },
  transactionId: 'txn_wallet_001'
};

// Cash Payment
const cashPayment: PaymentRequest = {
  amount: 30.00,
  currency: 'USD',
  paymentMethod: {
    type: 'cash'
  },
  transactionId: 'txn_cash_001'
};
```

### Hardware Event Handling

```typescript
// Register hardware event handlers
adapter.addEventHandler('card_inserted', (event) => {
  console.log('Card inserted:', event);
});

adapter.addEventHandler('payment_completed', (event) => {
  console.log('Payment completed:', event);
});

adapter.addEventHandler('error', (event) => {
  console.error('Hardware error:', event);
});

// Send hardware events
await adapter.handleHardwareEvent({
  type: 'card_inserted',
  deviceId: 'card_reader_001',
  timestamp: new Date(),
  data: { cardType: 'chip' }
});
```

### Offline Transaction Handling

```typescript
// Process offline transaction
const offlinePayment: PaymentRequest = {
  amount: 25.99,
  currency: 'USD',
  paymentMethod: {
    type: 'cash'
  },
  transactionId: 'txn_offline_001',
  offlineTransaction: true
};

const response = await adapter.processPayment(offlinePayment);
// Response will indicate transaction is queued for later processing
console.log('Offline payment queued:', response);
```

### Refund Processing

```typescript
// Process a refund
const refundResponse = await adapter.refundTransaction(
  'original_transaction_id',
  15.99
);

console.log('Refund status:', refundResponse.status);
```

### Transaction Status Lookup

```typescript
// Check transaction status
const status = await adapter.getTransactionStatus('transaction_id');
console.log('Transaction status:', status.status);
console.log('Amount:', status.amount);
console.log('Currency:', status.currency);
```

## 🏗️ Architecture

### Base Adapter Pattern

```typescript
abstract class BasePosAdapter implements PosAdapter {
  // Common functionality for all POS systems
  protected config: PosConfig;
  protected logger: winston.Logger;
  protected offlineQueue: any[] = [];
  protected supportedPaymentMethods: PaymentMethod[];
  
  abstract processPayment(paymentRequest: PaymentRequest): Promise<PaymentResponse>;
  abstract refundTransaction(transactionId: string, amount: number): Promise<RefundResponse>;
  abstract getTransactionStatus(transactionId: string): Promise<TransactionStatus>;
  abstract validateCompliance(transaction: Transaction): ComplianceResult;
}
```

### Adapter Implementations

- **SquarePosAdapter**: Square-specific API integration
- **ToastPosAdapter**: Restaurant-focused POS with order management
- **CloverPosAdapter**: Advanced POS with app marketplace
- **TraditionalPosAdapter**: Generic protocol support for legacy systems

### Factory Pattern

```typescript
interface AdapterFactory {
  createAdapter(config: PosConfig): Promise<BasePosAdapter>;
  validateConfig(config: PosConfig): Promise<boolean>;
  getSupportedSystems(): string[];
}
```

## 🔐 Security

### PCI DSS Compliance
- All card data handled according to PCI DSS standards
- No storage of sensitive card information
- Encrypted transmission of payment data
- Regular security audits and compliance checks

### Fraud Detection
- Real-time fraud pattern analysis
- Velocity checks for transaction frequency
- Geographic and behavioral analysis
- Customizable risk thresholds

### Data Encryption
- End-to-end encryption for sensitive data
- Secure key management
- Encrypted storage for necessary data
- Secure communication protocols

## 📊 Monitoring & Logging

### Structured Logging
```typescript
import winston from 'winston';

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'pos-adapter.log' })
  ]
});
```

### Metrics Tracking
- Transaction processing times
- Success/failure rates
- Hardware event counts
- Compliance check results
- Offline transaction queue status

## 🧪 Testing

### Unit Tests
```bash
npm run test
```

### Integration Tests
```bash
npm run test:integration
```

### Demo Script
```bash
npm run demo
```

## 📚 API Reference

### Core Interfaces

#### PosAdapter
```typescript
interface PosAdapter {
  initialize(config: PosConfig): Promise<void>;
  processPayment(paymentRequest: PaymentRequest): Promise<PaymentResponse>;
  refundTransaction(transactionId: string, amount: number): Promise<RefundResponse>;
  getTransactionStatus(transactionId: string): Promise<TransactionStatus>;
  handleHardwareEvent(event: HardwareEvent): Promise<void>;
  isOnline(): boolean;
  getSupportedPaymentMethods(): PaymentMethod[];
  validateCompliance(transaction: Transaction): ComplianceResult;
}
```

#### PaymentRequest
```typescript
interface PaymentRequest {
  amount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  transactionId: string;
  customerInfo?: CustomerInfo;
  metadata?: Record<string, any>;
  tipAmount?: number;
  taxAmount?: number;
  items?: OrderItem[];
  offlineTransaction?: boolean;
}
```

#### PaymentResponse
```typescript
interface PaymentResponse {
  success: boolean;
  transactionId: string;
  paymentId: string;
  status: TransactionStatus;
  amount: number;
  fees: number;
  netAmount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  timestamp: Date;
  receipt?: Receipt;
  error?: PaymentError;
  verificationCode?: string;
}
```

## 🛠️ Custom Adapters

### Creating a Custom Adapter

```typescript
import { BasePosAdapter } from './base-adapter';

export class CustomPosAdapter extends BasePosAdapter {
  protected getSystemType(): string {
    return 'custom';
  }

  async processPayment(paymentRequest: PaymentRequest): Promise<PaymentResponse> {
    // Implement custom payment processing
    return {
      success: true,
      transactionId: paymentRequest.transactionId,
      paymentId: 'custom_payment_id',
      status: 'completed',
      amount: paymentRequest.amount,
      fees: 0,
      netAmount: paymentRequest.amount,
      currency: paymentRequest.currency,
      paymentMethod: paymentRequest.paymentMethod,
      timestamp: new Date()
    };
  }

  // Implement other required methods...
}
```

### Registering Custom Adapter

```typescript
import { universalFactory } from './pos-adapters';
import { CustomAdapterFactory } from './custom-adapter';

// Register custom factory
universalFactory.registerFactory('custom', new CustomAdapterFactory());
```

## 📈 Performance Considerations

### Optimization Tips
- Use connection pooling for API calls
- Implement caching for configuration data
- Batch hardware events when possible
- Use async/await for better concurrency
- Monitor memory usage for offline queues

### Scaling
- Load balance across multiple adapters
- Use clustering for high availability
- Implement circuit breakers for fault tolerance
- Monitor and alert on performance metrics

## 🔧 Troubleshooting

### Common Issues

#### Connection Problems
```typescript
// Check online status
console.log('Is online:', adapter.isOnline());

// Monitor connection events
adapter.addEventHandler('offline_mode', (event) => {
  console.log('Switched to offline mode');
});
```

#### Hardware Errors
```typescript
adapter.addEventHandler('error', (event) => {
  console.error('Hardware error:', event.data);
  
  // Implement recovery logic
  setTimeout(() => {
    adapter.handleHardwareEvent({
      type: 'payment_completed',
      deviceId: event.deviceId,
      timestamp: new Date()
    });
  }, 5000);
});
```

#### Compliance Failures
```typescript
const complianceResult = adapter.validateCompliance(transaction);
if (!complianceResult.passed) {
  console.warn('Compliance check failed:', complianceResult.recommendations);
  
  // Handle compliance issues
  complianceResult.checks.forEach(check => {
    if (!check.passed) {
      console.error(`${check.name}: ${check.message}`);
    }
  });
}
```

## 📝 License

MIT License - see LICENSE file for details.

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Add tests for new functionality
4. Ensure all tests pass
5. Submit a pull request

## 📞 Support

For support and questions:
- Create an issue on GitHub
- Check the documentation
- Review the demo examples

---

**Built with ❤️ for universal POS integration**