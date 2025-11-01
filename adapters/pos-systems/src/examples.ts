/**
 * Example configurations for different POS systems
 */

import { PosConfig, HardwareConfig } from './types';

export const EXAMPLE_CONFIGS = {
  // Square POS Example Configuration
  square: {
    systemType: 'square' as const,
    apiKey: process.env.SQUARE_API_KEY || 'your_square_api_key',
    apiSecret: process.env.SQUARE_API_SECRET || 'your_square_api_secret',
    merchantId: process.env.SQUARE_MERCHANT_ID || 'your_merchant_id',
    locationId: process.env.SQUARE_LOCATION_ID || 'your_location_id',
    environment: (process.env.SQUARE_ENVIRONMENT as 'sandbox' | 'production') || 'sandbox',
    webhookUrl: process.env.SQUARE_WEBHOOK_URL || 'https://your-domain.com/webhooks/square',
    hardwareConfig: {
      cardReader: {
        type: 'all' as const,
        protocol: 'EMV' as const,
        deviceId: 'square_terminal_001',
        timeout: 30000
      },
      receiptPrinter: {
        type: 'thermal' as const,
        width: 58,
        devicePath: '/dev/ttyUSB0',
        charactersPerLine: 32
      },
      cashDrawer: {
        devicePath: '/dev/ttyS0',
        triggerOnSale: false
      }
    },
    complianceSettings: {
      enablePCICompliance: true,
      enableFraudDetection: true,
      enableAMLChecks: true,
      enableAVSValidation: true,
      maxTransactionAmount: 10000,
      allowedCardTypes: ['visa', 'mastercard', 'amex', 'discover'],
      restrictedCountries: []
    }
  } as PosConfig,

  // Toast POS Example Configuration
  toast: {
    systemType: 'toast' as const,
    apiKey: process.env.TOAST_API_KEY || 'your_toast_api_key',
    apiSecret: process.env.TOAST_API_SECRET || 'your_toast_api_secret',
    merchantId: process.env.TOAST_RESTAURANT_GUID || 'your_restaurant_guid',
    environment: (process.env.TOAST_ENVIRONMENT as 'sandbox' | 'production') || 'sandbox',
    webhookUrl: process.env.TOAST_WEBHOOK_URL || 'https://your-domain.com/webhooks/toast',
    hardwareConfig: {
      cardReader: {
        type: 'chip' as const,
        protocol: 'EMV' as const,
        deviceId: 'toast_terminal_001',
        timeout: 30000
      }
    },
    complianceSettings: {
      enablePCICompliance: true,
      enableFraudDetection: true,
      enableAMLChecks: true,
      enableAVSValidation: false,
      maxTransactionAmount: 5000,
      allowedCardTypes: ['visa', 'mastercard', 'amex'],
      restrictedCountries: []
    }
  } as PosConfig,

  // Clover POS Example Configuration
  clover: {
    systemType: 'clover' as const,
    apiKey: process.env.CLOVER_ACCESS_TOKEN || 'your_clover_access_token',
    apiSecret: process.env.CLOVER_CLIENT_SECRET || 'your_clover_client_secret',
    merchantId: process.env.CLOVER_MERCHANT_ID || 'your_merchant_id',
    environment: (process.env.CLOVER_ENVIRONMENT as 'sandbox' | 'production') || 'sandbox',
    webhookUrl: process.env.CLOVER_WEBHOOK_URL || 'https://your-domain.com/webhooks/clover',
    hardwareConfig: {
      cardReader: {
        type: 'all' as const,
        protocol: 'EMV' as const,
        deviceId: 'clover_mini_001',
        timeout: 30000
      },
      receiptPrinter: {
        type: 'thermal' as const,
        width: 80,
        devicePath: '/dev/ttyUSB1',
        charactersPerLine: 42
      }
    },
    complianceSettings: {
      enablePCICompliance: true,
      enableFraudDetection: true,
      enableAMLChecks: true,
      enableAVSValidation: true,
      maxTransactionAmount: 15000,
      allowedCardTypes: ['visa', 'mastercard', 'amex', 'discover'],
      restrictedCountries: []
    }
  } as PosConfig,

  // Traditional POS Example Configuration
  verifone: {
    systemType: 'traditional' as const,
    apiKey: process.env.VERIFONE_API_KEY || 'http://192.168.1.100:8080',
    apiSecret: process.env.VERIFONE_API_SECRET || 'verifone_device_key',
    merchantId: 'verifone_merchant_001',
    environment: 'production' as const,
    communicationProtocol: 'tcp' as const,
    deviceConfig: {
      host: '192.168.1.100',
      portNumber: 8080,
      timeout: 30
    },
    protocolVersion: '1.0',
    manufacturer: 'VeriFone',
    model: 'V570',
    hardwareConfig: {
      cardReader: {
        type: 'all' as const,
        protocol: 'EMV' as const,
        deviceId: 'verifone_v570_001',
        timeout: 30000
      },
      receiptPrinter: {
        type: 'thermal' as const,
        width: 58,
        devicePath: '/dev/ttyUSB2',
        charactersPerLine: 32
      }
    },
    complianceSettings: {
      enablePCICompliance: true,
      enableFraudDetection: false,
      enableAMLChecks: false,
      enableAVSValidation: false,
      maxTransactionAmount: 1000,
      allowedCardTypes: ['visa', 'mastercard'],
      restrictedCountries: []
    }
  } as any,

  ingenico: {
    systemType: 'traditional' as const,
    apiKey: process.env.INGENICO_API_KEY || '/dev/ttyUSB3',
    apiSecret: process.env.INGENICO_API_SECRET || 'ingenico_device_key',
    merchantId: 'ingenico_merchant_001',
    environment: 'production' as const,
    communicationProtocol: 'serial' as const,
    deviceConfig: {
      port: '/dev/ttyUSB3',
      baudRate: 115200,
      timeout: 30
    },
    protocolVersion: '2.0',
    manufacturer: 'Ingenico',
    model: 'iWL250',
    hardwareConfig: {
      cardReader: {
        type: 'contactless' as const,
        protocol: 'NFC' as const,
        deviceId: 'ingenico_iwl250_001',
        timeout: 30000
      }
    },
    complianceSettings: {
      enablePCICompliance: true,
      enableFraudDetection: false,
      enableAMLChecks: false,
      enableAVSValidation: false,
      maxTransactionAmount: 500,
      allowedCardTypes: ['visa', 'mastercard'],
      restrictedCountries: []
    }
  } as any,

  // Environment-specific configurations
  development: {
    square: {
      ...EXAMPLE_CONFIGS.square,
      environment: 'sandbox' as const,
      webhookUrl: 'https://localhost:3001/webhooks/square'
    },
    toast: {
      ...EXAMPLE_CONFIGS.toast,
      environment: 'sandbox' as const,
      webhookUrl: 'https://localhost:3001/webhooks/toast'
    },
    clover: {
      ...EXAMPLE_CONFIGS.clover,
      environment: 'sandbox' as const,
      webhookUrl: 'https://localhost:3001/webhooks/clover'
    }
  },

  production: {
    square: {
      ...EXAMPLE_CONFIGS.square,
      environment: 'production' as const,
      complianceSettings: {
        ...EXAMPLE_CONFIGS.square.complianceSettings!,
        enableFraudDetection: true,
        maxTransactionAmount: 25000
      }
    },
    toast: {
      ...EXAMPLE_CONFIGS.toast,
      environment: 'production' as const,
      complianceSettings: {
        ...EXAMPLE_CONFIGS.toast.complianceSettings!,
        enableFraudDetection: true,
        maxTransactionAmount: 10000
      }
    },
    clover: {
      ...EXAMPLE_CONFIGS.clover,
      environment: 'production' as const,
      complianceSettings: {
        ...EXAMPLE_CONFIGS.clover.complianceSettings!,
        enableFraudDetection: true,
        maxTransactionAmount: 50000
      }
    }
  }
};

// Sample transaction data for testing
export const SAMPLE_TRANSACTIONS = {
  simple: {
    amount: 25.99,
    currency: 'USD',
    paymentMethod: {
      type: 'card' as const,
      subtype: 'chip' as const,
      card: {
        lastFourDigits: '1234',
        cardType: 'visa' as const,
        expiryMonth: 12,
        expiryYear: 2025
      }
    },
    transactionId: 'txn_simple_001',
    customerInfo: {
      name: 'John Doe',
      email: 'john.doe@example.com'
    },
    items: [
      {
        id: 'item_001',
        name: 'Coffee',
        price: 3.99,
        quantity: 2
      },
      {
        id: 'item_002',
        name: 'Sandwich',
        price: 18.00,
        quantity: 1
      }
    ],
    tipAmount: 3.00,
    taxAmount: 2.01
  },

  complex: {
    amount: 156.78,
    currency: 'USD',
    paymentMethod: {
      type: 'card' as const,
      subtype: 'contactless' as const,
      card: {
        lastFourDigits: '5678',
        cardType: 'mastercard' as const,
        expiryMonth: 6,
        expiryYear: 2026
      }
    },
    transactionId: 'txn_complex_001',
    customerInfo: {
      id: 'cust_001',
      name: 'Jane Smith',
      email: 'jane.smith@example.com',
      phone: '+1-555-0123',
      loyaltyId: 'LOY123456'
    },
    items: [
      {
        id: 'item_001',
        name: 'Burger',
        price: 12.99,
        quantity: 3,
        modifiers: [
          {
            id: 'mod_001',
            name: 'Extra Cheese',
            price: 1.50
          }
        ]
      },
      {
        id: 'item_002',
        name: 'Fries',
        price: 4.99,
        quantity: 2,
        taxRate: 0.08
      },
      {
        id: 'item_003',
        name: 'Soda',
        price: 2.99,
        quantity: 4,
        modifiers: [
          {
            id: 'mod_002',
            name: 'Large Size',
            price: 1.00
          }
        ]
      }
    ],
    tipAmount: 25.00,
    taxAmount: 12.54,
    metadata: {
      orderType: 'dine-in',
      tableNumber: '15',
      serverName: 'Mike Johnson'
    }
  },

  offline: {
    amount: 45.50,
    currency: 'USD',
    paymentMethod: {
      type: 'cash' as const
    },
    transactionId: 'txn_offline_001',
    offlineTransaction: true,
    customerInfo: {
      name: 'Walk-in Customer'
    },
    items: [
      {
        id: 'item_001',
        name: 'Pizza',
        price: 18.00,
        quantity: 2
      },
      {
        id: 'item_002',
        name: 'Salad',
        price: 9.50,
        quantity: 1
      }
    ]
  },

  digital_wallet: {
    amount: 78.25,
    currency: 'USD',
    paymentMethod: {
      type: 'digital_wallet' as const,
      subtype: 'apple_pay' as const,
      digitalWallet: {
        provider: 'apple_pay' as const,
        token: 'apple_pay_token_123',
        expirationMonth: 8,
        expirationYear: 2025
      }
    },
    transactionId: 'txn_wallet_001',
    customerInfo: {
      name: 'Tech User',
      email: 'tech.user@example.com'
    },
    items: [
      {
        id: 'item_001',
        name: 'Tech Gadget',
        price: 78.25,
        quantity: 1
      }
    ]
  }
};

// Compliance test scenarios
export const COMPLIANCE_SCENARIOS = {
  pci_violation: {
    description: 'PCI DSS violation scenario',
    transaction: {
      amount: 150.00,
      currency: 'USD',
      paymentMethod: {
        type: 'card' as const,
        card: {
          lastFourDigits: '1234',
          cardType: 'visa' as const
        }
      },
      transactionId: 'txn_pci_violation',
      metadata: {
        // Simulate potential PCI violation
        fullCardNumber: '4111111111111111',
        cvv: '123'
      }
    }
  },

  fraud_risk: {
    description: 'High fraud risk scenario',
    transaction: {
      amount: 5000.00,
      currency: 'USD',
      paymentMethod: {
        type: 'card' as const,
        card: {
          lastFourDigits: '9999',
          cardType: 'visa' as const
        }
      },
      transactionId: 'txn_fraud_risk',
      customerInfo: {
        email: 'suspicious@example.com'
      }
    }
  },

  aml_risk: {
    description: 'AML risk scenario',
    transaction: {
      amount: 9999.99,
      currency: 'USD',
      paymentMethod: {
        type: 'cash' as const
      },
      transactionId: 'txn_aml_risk',
      customerInfo: {
        name: 'Unknown Customer'
      }
    }
  }
};

// Hardware event examples
export const SAMPLE_HARDWARE_EVENTS = {
  card_inserted: {
    type: 'card_inserted' as const,
    deviceId: 'card_reader_001',
    timestamp: new Date(),
    data: {
      cardType: 'chip',
      protocol: 'EMV'
    }
  },

  payment_completed: {
    type: 'payment_completed' as const,
    deviceId: 'card_reader_001',
    timestamp: new Date(),
    data: {
      amount: 25.99,
      transactionId: 'txn_sample_001'
    }
  },

  error: {
    type: 'error' as const,
    deviceId: 'card_reader_001',
    timestamp: new Date(),
    data: {
      errorCode: 'CARD_READ_ERROR',
      errorMessage: 'Failed to read card data'
    }
  },

  offline_mode: {
    type: 'offline_mode' as const,
    deviceId: 'network_adapter',
    timestamp: new Date(),
    data: {
      reason: 'Network connection lost'
    }
  }
};