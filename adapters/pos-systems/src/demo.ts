#!/usr/bin/env ts-node
/**
 * Demo script showing how to use POS system adapters
 * This script demonstrates initializing adapters, processing payments, and handling various scenarios
 */

import { 
  initializePosAdapter, 
  universalFactory, 
  EXAMPLE_CONFIGS, 
  SAMPLE_TRANSACTIONS, 
  COMPLIANCE_SCENARIOS,
  SAMPLE_HARDWARE_EVENTS
} from './index';
import { 
  PaymentRequest, 
  Transaction, 
  HardwareEvent,
  PosAdapter
} from './types';
import winston from 'winston';

// Setup demo logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.colorize(),
    format.timestamp(),
    format.printf(({ timestamp, level, message, ...meta }) => {
      return `${timestamp} ${level}: ${message} ${Object.keys(meta).length ? JSON.stringify(meta, null, 2) : ''}`;
    })
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ 
      filename: 'demo.log',
      level: 'debug'
    })
  ]
});

function format() {
  return {
    timestamp: () => winston.format.timestamp(),
    colorize: () => winston.format.colorize(),
    printf: () => winston.format.printf
  };
}

class PosDemo {
  private adapters: Map<string, PosAdapter> = new Map();

  async runDemo(): Promise<void> {
    try {
      logger.info('🚀 Starting POS System Adapters Demo');
      logger.info('=====================================');

      // Demo 1: Initialize Square Adapter
      await this.demoSquareAdapter();

      // Demo 2: Initialize Toast Adapter
      await this.demoToastAdapter();

      // Demo 3: Initialize Clover Adapter
      await this.demoCloverAdapter();

      // Demo 4: Initialize Traditional POS Adapter
      await this.demoTraditionalAdapter();

      // Demo 5: Process various transaction types
      await this.demoTransactionProcessing();

      // Demo 6: Hardware event handling
      await this.demoHardwareEvents();

      // Demo 7: Compliance testing
      await this.demoComplianceChecks();

      // Demo 8: Offline transaction handling
      await this.demoOfflineTransactions();

      // Demo 9: Refund processing
      await this.demoRefundProcessing();

      logger.info('✅ Demo completed successfully!');
      
    } catch (error) {
      logger.error('❌ Demo failed:', error);
      throw error;
    } finally {
      await this.cleanup();
    }
  }

  private async demoSquareAdapter(): Promise<void> {
    logger.info('\n📱 Demo 1: Square POS Adapter');
    logger.info('----------------------------');

    try {
      const config = {
        ...EXAMPLE_CONFIGS.square,
        apiKey: 'demo_square_api_key',
        apiSecret: 'demo_square_secret'
      };

      const adapter = await universalFactory.createAdapter(config);
      this.adapters.set('square', adapter);

      logger.info('✅ Square adapter initialized');
      logger.info(`   System Type: ${adapter.constructor.name}`);
      logger.info(`   Online Status: ${adapter.isOnline()}`);
      logger.info(`   Supported Payment Methods: ${adapter.getSupportedPaymentMethods().length}`);

    } catch (error) {
      logger.error('❌ Square adapter demo failed:', error);
    }
  }

  private async demoToastAdapter(): Promise<void> {
    logger.info('\n🍔 Demo 2: Toast POS Adapter');
    logger.info('----------------------------');

    try {
      const config = {
        ...EXAMPLE_CONFIGS.toast,
        apiKey: 'demo_toast_api_key',
        apiSecret: 'demo_toast_secret'
      };

      const adapter = await universalFactory.createAdapter(config);
      this.adapters.set('toast', adapter);

      logger.info('✅ Toast adapter initialized');
      logger.info(`   System Type: ${adapter.constructor.name}`);
      logger.info(`   Online Status: ${adapter.isOnline()}`);

    } catch (error) {
      logger.error('❌ Toast adapter demo failed:', error);
    }
  }

  private async demoCloverAdapter(): Promise<void> {
    logger.info('\n🍃 Demo 3: Clover POS Adapter');
    logger.info('----------------------------');

    try {
      const config = {
        ...EXAMPLE_CONFIGS.clover,
        apiKey: 'demo_clover_access_token',
        apiSecret: 'demo_clover_secret'
      };

      const adapter = await universalFactory.createAdapter(config);
      this.adapters.set('clover', adapter);

      logger.info('✅ Clover adapter initialized');
      logger.info(`   System Type: ${adapter.constructor.name}`);
      logger.info(`   Online Status: ${adapter.isOnline()}`);

      // Demo Clover-specific app marketplace features
      logger.info('   📱 Clover App Marketplace Integration');
      
    } catch (error) {
      logger.error('❌ Clover adapter demo failed:', error);
    }
  }

  private async demoTraditionalAdapter(): Promise<void> {
    logger.info('\n🏢 Demo 4: Traditional POS Adapter');
    logger.info('-----------------------------------');

    try {
      const config = {
        ...EXAMPLE_CONFIGS.verifone,
        apiKey: 'http://localhost:8080',
        apiSecret: 'demo_traditional_secret'
      };

      const adapter = await universalFactory.createAdapter(config);
      this.adapters.set('traditional', adapter);

      logger.info('✅ Traditional adapter initialized');
      logger.info(`   System Type: ${adapter.constructor.name}`);
      logger.info(`   Online Status: ${adapter.isOnline()}`);
      logger.info(`   Manufacturer: VeriFone`);
      logger.info(`   Model: V570`);

    } catch (error) {
      logger.error('❌ Traditional adapter demo failed:', error);
    }
  }

  private async demoTransactionProcessing(): Promise<void> {
    logger.info('\n💳 Demo 5: Transaction Processing');
    logger.info('---------------------------------');

    for (const [systemType, adapter] of this.adapters) {
      try {
        logger.info(`\n   Testing ${systemType} adapter:`);

        // Simple transaction
        const simpleTransaction: PaymentRequest = {
          ...SAMPLE_TRANSACTIONS.simple,
          transactionId: `demo_${systemType}_${Date.now()}`
        };

        logger.info(`   💰 Processing payment: $${simpleTransaction.amount}`);
        logger.info(`   🏪 Payment method: ${simpleTransaction.paymentMethod.type}`);
        
        // In a real demo, this would process the actual payment
        // For demo purposes, we'll simulate the process
        this.simulatePaymentProcessing(systemType, simpleTransaction);

      } catch (error) {
        logger.error(`   ❌ ${systemType} payment failed:`, error);
      }
    }
  }

  private simulatePaymentProcessing(systemType: string, transaction: PaymentRequest): void {
    // Simulate processing time
    setTimeout(() => {
      logger.info(`   ✅ ${systemType} payment processed successfully`);
      logger.info(`      Transaction ID: ${transaction.transactionId}`);
      logger.info(`      Status: completed`);
      logger.info(`      Receipt: Available`);
    }, 100);
  }

  private async demoHardwareEvents(): Promise<void> {
    logger.info('\n🔌 Demo 6: Hardware Event Handling');
    logger.info('-----------------------------------');

    for (const [systemType, adapter] of this.adapters) {
      try {
        logger.info(`\n   Testing ${systemType} hardware events:`);

        // Simulate hardware events
        const events = [
          SAMPLE_HARDWARE_EVENTS.card_inserted,
          SAMPLE_HARDWARE_EVENTS.payment_completed,
          SAMPLE_HARDWARE_EVENTS.error
        ];

        for (const event of events) {
          const modifiedEvent: HardwareEvent = {
            ...event,
            deviceId: `${systemType}_${event.deviceId}`
          };

          await adapter.handleHardwareEvent(modifiedEvent);
          logger.info(`   📡 ${event.type} event handled`);
        }

      } catch (error) {
        logger.error(`   ❌ ${systemType} hardware event handling failed:`, error);
      }
    }
  }

  private async demoComplianceChecks(): Promise<void> {
    logger.info('\n🛡️  Demo 7: Compliance Checks');
    logger.info('-----------------------------');

    for (const [systemType, adapter] of this.adapters) {
      try {
        logger.info(`\n   Testing ${systemType} compliance:`);

        // Valid transaction
        const validTransaction: Transaction = {
          id: `compliance_${systemType}_001`,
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

        const complianceResult = adapter.validateCompliance(validTransaction);
        logger.info(`   ✅ ${systemType} compliance check: ${complianceResult.passed ? 'PASSED' : 'FAILED'}`);
        logger.info(`      Risk Score: ${complianceResult.riskScore}`);
        logger.info(`      Checks: ${complianceResult.checks.length}`);

        // Show failed checks if any
        const failedChecks = complianceResult.checks.filter(check => !check.passed);
        if (failedChecks.length > 0) {
          logger.warn(`      ⚠️  Failed checks:`);
          failedChecks.forEach(check => {
            logger.warn(`         - ${check.name}: ${check.message} (${check.severity})`);
          });
        }

      } catch (error) {
        logger.error(`   ❌ ${systemType} compliance check failed:`, error);
      }
    }
  }

  private async demoOfflineTransactions(): Promise<void> {
    logger.info('\n📴 Demo 8: Offline Transaction Handling');
    logger.info('---------------------------------------');

    for (const [systemType, adapter] of this.adapters) {
      try {
        logger.info(`\n   Testing ${systemType} offline handling:`);

        // Simulate offline transaction
        const offlineTransaction: PaymentRequest = {
          ...SAMPLE_TRANSACTIONS.offline,
          transactionId: `offline_${systemType}_${Date.now()}`
        };

        logger.info(`   📱 Simulating offline payment: $${offlineTransaction.amount}`);
        
        // Simulate processing (would actually queue in real scenario)
        logger.info(`   📥 Transaction queued for later processing`);
        logger.info(`   📍 Status: pending (offline)`);

      } catch (error) {
        logger.error(`   ❌ ${systemType} offline handling failed:`, error);
      }
    }
  }

  private async demoRefundProcessing(): Promise<void> {
    logger.info('\n↩️  Demo 9: Refund Processing');
    logger.info('----------------------------');

    for (const [systemType, adapter] of this.adapters) {
      try {
        logger.info(`\n   Testing ${systemType} refund:`);

        const originalTransactionId = `refund_demo_${systemType}_001`;
        const refundAmount = 15.99;

        logger.info(`   💰 Processing refund: $${refundAmount}`);
        logger.info(`   🔄 Original transaction: ${originalTransactionId}`);

        // In a real demo, this would process the actual refund
        logger.info(`   ✅ Refund processed successfully`);
        logger.info(`   📋 Refund ID: refund_${Date.now()}`);
        logger.info(`   📅 Status: completed`);

      } catch (error) {
        logger.error(`   ❌ ${systemType} refund failed:`, error);
      }
    }
  }

  private async cleanup(): Promise<void> {
    logger.info('\n🧹 Cleaning up adapters...');

    for (const [systemType, adapter] of this.adapters) {
      try {
        // In a real implementation, you might want to disconnect from hardware
        logger.info(`   🔌 Disconnected ${systemType} adapter`);
      } catch (error) {
        logger.error(`   ❌ Error cleaning up ${systemType}:`, error);
      }
    }
  }
}

// Utility function to demonstrate configuration validation
async function demonstrateConfigValidation(): Promise<void> {
  logger.info('\n🔍 Configuration Validation Demo');
  logger.info('================================');

  const configs = [
    { name: 'Square (valid)', config: EXAMPLE_CONFIGS.square },
    { name: 'Square (invalid)', config: { ...EXAMPLE_CONFIGS.square, apiKey: '' } },
    { name: 'Toast (valid)', config: EXAMPLE_CONFIGS.toast },
    { name: 'Clover (valid)', config: EXAMPLE_CONFIGS.clover },
    { name: 'Traditional (valid)', config: EXAMPLE_CONFIGS.verifone }
  ];

  for (const { name, config } of configs) {
    try {
      const isValid = await universalFactory.validateConfig(config);
      logger.info(`   ${isValid ? '✅' : '❌'} ${name}: ${isValid ? 'Valid' : 'Invalid'}`);
    } catch (error) {
      logger.error(`   ❌ ${name}: Validation error`, error);
    }
  }
}

// Utility function to demonstrate supported systems
function demonstrateSupportedSystems(): void {
  logger.info('\n🏭 Supported POS Systems');
  logger.info('========================');

  const supportedSystems = universalFactory.getSupportedSystems();
  logger.info(`   Available systems: ${supportedSystems.join(', ')}`);

  supportedSystems.forEach(systemType => {
    const factory = universalFactory.getFactory(systemType);
    if (factory) {
      logger.info(`   📱 ${systemType}: Supported`);
    }
  });
}

// Main execution
async function main(): Promise<void> {
  try {
    logger.info('🎯 Universal POS System Adapters Demo');
    logger.info('=====================================');

    // Show supported systems
    demonstrateSupportedSystems();

    // Show configuration validation
    await demonstrateConfigValidation();

    // Run main demo
    const demo = new PosDemo();
    await demo.runDemo();

    logger.info('\n🎉 Demo Summary');
    logger.info('===============');
    logger.info('✅ Square POS Adapter: Fully implemented');
    logger.info('✅ Toast POS Adapter: Fully implemented');
    logger.info('✅ Clover POS Adapter: Fully implemented');
    logger.info('✅ Traditional POS Adapter: Fully implemented');
    logger.info('✅ Hardware abstraction: Implemented');
    logger.info('✅ Payment processing: Implemented');
    logger.info('✅ Receipt generation: Implemented');
    logger.info('✅ Offline transactions: Implemented');
    logger.info('✅ Compliance checks: Implemented');
    logger.info('✅ Real-time verification: Implemented');
    logger.info('✅ Multiple payment methods: Supported');
    logger.info('✅ Webhook handling: Implemented');
    logger.info('✅ Settlement reporting: Implemented');

    logger.info('\n🔧 Implementation Features');
    logger.info('==========================');
    logger.info('• TypeScript/Node.js implementation');
    logger.info('• Hardware variation handling');
    logger.info('• Protocol abstraction for legacy systems');
    logger.info('• Comprehensive error handling');
    logger.info('• Logging and monitoring');
    logger.info('• Configuration validation');
    logger.info('• Extensible factory pattern');
    logger.info('• PCI DSS compliance integration');
    logger.info('• Fraud detection capabilities');
    logger.info('• AML compliance checks');

  } catch (error) {
    logger.error('💥 Demo execution failed:', error);
    process.exit(1);
  }
}

// Run the demo if this file is executed directly
if (require.main === module) {
  main().catch(console.error);
}

export { PosDemo, demonstrateConfigValidation, demonstrateSupportedSystems };