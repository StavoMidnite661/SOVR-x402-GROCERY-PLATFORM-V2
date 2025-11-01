/**
 * Basic tests for POS system adapters
 */

import { 
  SquarePosAdapter, 
  ToastPosAdapter, 
  CloverPosAdapter, 
  TraditionalPosAdapter,
  universalFactory,
  EXAMPLE_CONFIGS,
  SAMPLE_TRANSACTIONS
} from '../src/index';
import { PaymentRequest } from '../src/types';

// Mock axios for API responses
const mockAxios = require('axios');
const mockResponse = {
  data: {
    payment: {
      id: 'payment_123',
      amount_money: { amount: 2599, currency: 'USD' },
      status: 'COMPLETED',
      created_at: new Date().toISOString(),
      card_details: {
        status: 'COMPLETED',
        card: {
          card_brand: 'VISA',
          last_4: '1234'
        }
      },
      receipt_url: 'https://receipt.example.com/payment_123'
    }
  }
};

describe('POS Adapters', () => {
  describe('Square Adapter', () => {
    let adapter: SquarePosAdapter;

    beforeEach(() => {
      mockAxios.mockImplementation = () => Promise.resolve(mockResponse);
    });

    test('should initialize Square adapter', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      adapter = new SquarePosAdapter(config);
      expect(adapter).toBeDefined();
      expect(adapter.isOnline()).toBe(true);
    });

    test('should process payment successfully', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      adapter = new SquarePosAdapter(config);
      await adapter.initialize(config);

      const paymentRequest: PaymentRequest = {
        ...SAMPLE_TRANSACTIONS.simple,
        transactionId: 'test_txn_001'
      };

      const response = await adapter.processPayment(paymentRequest);
      
      expect(response.success).toBe(true);
      expect(response.status).toBe('completed');
      expect(response.amount).toBe(25.99);
      expect(response.currency).toBe('USD');
    });

    test('should handle offline transactions', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      adapter = new SquarePosAdapter(config);
      
      const offlinePayment: PaymentRequest = {
        ...SAMPLE_TRANSACTIONS.simple,
        transactionId: 'test_offline_001',
        offlineTransaction: true
      };

      const response = await adapter.processPayment(offlinePayment);
      
      expect(response.success).toBe(true);
      expect(response.status).toBe('pending');
      expect(response.error?.code).toBe('OFFLINE_TRANSACTION');
    });

    test('should validate compliance', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      adapter = new SquarePosAdapter(config);

      const transaction = {
        id: 'test_txn_001',
        amount: 25.99,
        currency: 'USD',
        paymentMethod: {
          type: 'card',
          card: {
            lastFourDigits: '1234',
            cardType: 'visa'
          }
        },
        timestamp: new Date()
      };

      const complianceResult = adapter.validateCompliance(transaction);
      
      expect(complianceResult).toBeDefined();
      expect(complianceResult.checks).toBeDefined();
      expect(Array.isArray(complianceResult.checks)).toBe(true);
    });
  });

  describe('Toast Adapter', () => {
    let adapter: ToastPosAdapter;

    beforeEach(() => {
      mockAxios.mockImplementation = () => Promise.resolve({
        data: {
          guid: 'order_123',
          entityType: 'ORDER',
          payments: [],
          createdDate: new Date().toISOString()
        }
      });
    });

    test('should initialize Toast adapter', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.toast,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      adapter = new ToastPosAdapter(config);
      expect(adapter).toBeDefined();
    });

    test('should process payment with order management', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.toast,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      adapter = new ToastPosAdapter(config);
      await adapter.initialize(config);

      const paymentRequest: PaymentRequest = {
        ...SAMPLE_TRANSACTIONS.simple,
        transactionId: 'test_toast_001',
        items: [
          {
            id: 'item_001',
            name: 'Coffee',
            price: 3.99,
            quantity: 2
          }
        ]
      };

      const response = await adapter.processPayment(paymentRequest);
      
      expect(response.success).toBe(true);
      expect(response.amount).toBe(25.99);
    });

    test('should handle refunds', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.toast,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      adapter = new ToastPosAdapter(config);
      await adapter.initialize(config);

      const refundResponse = await adapter.refundTransaction('test_txn_001', 15.99);
      
      expect(refundResponse).toBeDefined();
      expect(refundResponse.refundAmount).toBe(15.99);
    });
  });

  describe('Clover Adapter', () => {
    let adapter: CloverPosAdapter;

    beforeEach(() => {
      mockAxios.mockImplementation = () => Promise.resolve({
        data: {
          id: 'payment_123',
          amount: 2599,
          tipAmount: 300,
          taxAmount: 201,
          totalAmount: 3100,
          currency: 'USD',
          order: {
            id: 'order_123',
            state: 'paid'
          },
          cardTransaction: {
            type: 'CAPTURE',
            status: 'SUCCESS',
            first6: '411111',
            last4: '1234',
            cvvPass: true,
            avsZipPass: true,
            avsAddressPass: true,
            entryType: 'CONTACT',
            ref: 'ref_123'
          },
          createdTime: Date.now()
        }
      });
    });

    test('should initialize Clover adapter', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.clover,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      adapter = new CloverPosAdapter(config);
      expect(adapter).toBeDefined();
    });

    test('should get transaction status', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.clover,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      adapter = new CloverPosAdapter(config);
      await adapter.initialize(config);

      const status = await adapter.getTransactionStatus('test_txn_001');
      
      expect(status).toBeDefined();
      expect(status.transactionId).toBe('test_txn_001');
    });

    test('should get settlement reports', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.clover,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      adapter = new CloverPosAdapter(config);
      await adapter.initialize(config);

      const startDate = new Date('2023-01-01');
      const endDate = new Date('2023-01-31');

      const settlements = await adapter.getSettlementReport(startDate, endDate);
      
      expect(settlements).toBeDefined();
      expect(Array.isArray(settlements)).toBe(true);
    });
  });

  describe('Traditional Adapter', () => {
    let adapter: TraditionalPosAdapter;

    test('should initialize Traditional adapter with VeriFone', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.verifone,
        apiKey: 'http://localhost:8080',
        apiSecret: 'test_secret'
      };

      adapter = new TraditionalPosAdapter(config);
      expect(adapter).toBeDefined();
      expect(adapter.getSystemType()).toBe('traditional');
    });

    test('should initialize Traditional adapter with Ingenico', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.ingenico,
        apiKey: '/dev/ttyUSB3',
        apiSecret: 'test_secret'
      };

      adapter = new TraditionalPosAdapter(config);
      expect(adapter).toBeDefined();
    });

    test('should handle different communication protocols', async () => {
      const serialConfig = {
        ...EXAMPLE_CONFIGS.verifone,
        communicationProtocol: 'serial' as const,
        deviceConfig: {
          port: '/dev/ttyUSB0',
          baudRate: 9600
        }
      };

      const tcpConfig = {
        ...EXAMPLE_CONFIGS.verifone,
        communicationProtocol: 'tcp' as const,
        deviceConfig: {
          host: '192.168.1.100',
          portNumber: 8080
        }
      };

      const serialAdapter = new TraditionalPosAdapter(serialConfig as any);
      const tcpAdapter = new TraditionalPosAdapter(tcpConfig as any);

      expect(serialAdapter).toBeDefined();
      expect(tcpAdapter).toBeDefined();
    });
  });

  describe('Universal Factory', () => {
    test('should create Square adapter', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      const adapter = await universalFactory.createAdapter(config);
      
      expect(adapter).toBeDefined();
      expect(adapter.constructor.name).toContain('Square');
    });

    test('should validate Square configuration', async () => {
      const validConfig = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      const invalidConfig = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: '', // Invalid: empty apiKey
        apiSecret: 'test_secret'
      };

      const validResult = await universalFactory.validateConfig(validConfig);
      const invalidResult = await universalFactory.validateConfig(invalidConfig);

      expect(validResult).toBe(true);
      expect(invalidResult).toBe(false);
    });

    test('should get supported systems', () => {
      const supportedSystems = universalFactory.getSupportedSystems();
      
      expect(supportedSystems).toContain('square');
      expect(supportedSystems).toContain('toast');
      expect(supportedSystems).toContain('clover');
      expect(supportedSystems).toContain('traditional');
    });

    test('should get factory for supported system', () => {
      const squareFactory = universalFactory.getFactory('square');
      
      expect(squareFactory).toBeDefined();
    });

    test('should return undefined for unsupported system', () => {
      const unsupportedFactory = universalFactory.getFactory('unsupported');
      
      expect(unsupportedFactory).toBeUndefined();
    });
  });

  describe('Payment Methods', () => {
    test('should support card payments', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      const adapter = new SquarePosAdapter(config);
      const supportedMethods = adapter.getSupportedPaymentMethods();

      const cardMethod = supportedMethods.find(method => method.type === 'card');
      expect(cardMethod).toBeDefined();
    });

    test('should support digital wallet payments', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.clover,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      const adapter = new CloverPosAdapter(config);
      const supportedMethods = adapter.getSupportedPaymentMethods();

      const walletMethod = supportedMethods.find(method => method.type === 'digital_wallet');
      expect(walletMethod).toBeDefined();
    });

    test('should support cash payments', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.toast,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      const adapter = new ToastPosAdapter(config);
      const supportedMethods = adapter.getSupportedPaymentMethods();

      const cashMethod = supportedMethods.find(method => method.type === 'cash');
      expect(cashMethod).toBeDefined();
    });
  });

  describe('Error Handling', () => {
    test('should handle network errors gracefully', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: 'test_key',
        apiSecret: 'test_secret'
      };

      const adapter = new SquarePosAdapter(config);
      await adapter.initialize(config);

      // Mock network error
      mockAxios.mockImplementation = () => Promise.reject(new Error('Network error'));

      const paymentRequest: PaymentRequest = {
        ...SAMPLE_TRANSACTIONS.simple,
        transactionId: 'test_network_error'
      };

      await expect(adapter.processPayment(paymentRequest)).rejects.toThrow();
    });

    test('should handle invalid configurations', async () => {
      const invalidConfig = {
        systemType: 'square' as const,
        apiKey: '', // Invalid: empty API key
        apiSecret: 'test_secret',
        merchantId: '',
        environment: 'sandbox' as const
      };

      await expect(universalFactory.createAdapter(invalidConfig)).rejects.toThrow();
    });

    test('should handle unknown POS system types', async () => {
      const unknownConfig = {
        systemType: 'unknown' as any,
        apiKey: 'test_key',
        apiSecret: 'test_secret',
        merchantId: 'test_merchant',
        environment: 'sandbox' as const
      };

      await expect(universalFactory.createAdapter(unknownConfig)).rejects.toThrow();
    });
  });

  describe('Compliance Validation', () => {
    test('should validate PCI compliance', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: 'test_key',
        apiSecret: 'test_secret',
        complianceSettings: {
          enablePCICompliance: true,
          enableFraudDetection: true,
          enableAMLChecks: true,
          enableAVSValidation: true,
          maxTransactionAmount: 10000
        }
      };

      const adapter = new SquarePosAdapter(config);

      const transaction = {
        id: 'test_txn_001',
        amount: 50.00,
        currency: 'USD',
        paymentMethod: {
          type: 'card',
          card: {
            lastFourDigits: '1234',
            cardType: 'visa'
          }
        },
        timestamp: new Date()
      };

      const complianceResult = adapter.validateCompliance(transaction);
      
      expect(complianceResult.checks).toBeDefined();
      expect(complianceResult.checks.length).toBeGreaterThan(0);
    });

    test('should detect compliance failures', async () => {
      const config = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: 'test_key',
        apiSecret: 'test_secret',
        complianceSettings: {
          enablePCICompliance: false,
          enableFraudDetection: false,
          enableAMLChecks: false,
          enableAVSValidation: false,
          maxTransactionAmount: 10 // Very low limit
        }
      };

      const adapter = new SquarePosAdapter(config);

      const transaction = {
        id: 'test_txn_001',
        amount: 50.00, // Exceeds max amount
        currency: 'USD',
        paymentMethod: {
          type: 'card',
          card: {
            lastFourDigits: '1234',
            cardType: 'visa'
          }
        },
        timestamp: new Date()
      };

      const complianceResult = adapter.validateCompliance(transaction);
      
      expect(complianceResult.passed).toBe(false);
      expect(complianceResult.riskScore).toBeGreaterThan(0);
    });
  });
});