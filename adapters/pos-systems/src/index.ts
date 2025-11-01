/**
 * Main entry point for POS system adapters
 * Exports all adapters and provides factory functions
 */

export * from './types';
export * from './base-adapter';
export * from './square-adapter';
export * from './toast-adapter';
export * from './clover-adapter';
export * from './traditional-adapter';

// Adapters
import { SquarePosAdapter } from './square-adapter';
import { ToastPosAdapter } from './toast-adapter';
import { CloverPosAdapter } from './clover-adapter';
import { TraditionalPosAdapter } from './traditional-adapter';
import { BasePosAdapter } from './base-adapter';
import { PosConfig } from './types';
import winston from 'winston';

// Adapter factory interface
export interface AdapterFactory {
  createAdapter(config: PosConfig): Promise<BasePosAdapter>;
  validateConfig(config: PosConfig): Promise<boolean>;
  getSupportedSystems(): string[];
}

// Square adapter factory
export class SquareAdapterFactory implements AdapterFactory {
  async createAdapter(config: PosConfig): Promise<BasePosAdapter> {
    const logger = this.createLogger('square');
    const adapter = new SquarePosAdapter(config);
    await adapter.initialize(config);
    return adapter;
  }

  async validateConfig(config: PosConfig): Promise<boolean> {
    return config.systemType === 'square' && 
           !!config.apiKey && 
           !!config.merchantId && 
           !!config.locationId;
  }

  getSupportedSystems(): string[] {
    return ['square'];
  }

  private createLogger(systemType: string): winston.Logger {
    return winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json(),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          return `${timestamp} [${systemType.toUpperCase()}] ${level}: ${message} ${JSON.stringify(meta)}`;
        })
      ),
      transports: [
        new winston.transports.Console(),
        new winston.transports.File({ 
          filename: `logs/${systemType}_adapter.log`,
          level: 'debug'
        })
      ]
    });
  }
}

// Toast adapter factory
export class ToastAdapterFactory implements AdapterFactory {
  async createAdapter(config: PosConfig): Promise<BasePosAdapter> {
    const logger = this.createLogger('toast');
    const adapter = new ToastPosAdapter(config);
    await adapter.initialize(config);
    return adapter;
  }

  async validateConfig(config: PosConfig): Promise<boolean> {
    return config.systemType === 'toast' && 
           !!config.apiKey && 
           !!config.merchantId;
  }

  getSupportedSystems(): string[] {
    return ['toast'];
  }

  private createLogger(systemType: string): winston.Logger {
    return winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json(),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          return `${timestamp} [${systemType.toUpperCase()}] ${level}: ${message} ${JSON.stringify(meta)}`;
        })
      ),
      transports: [
        new winston.transports.Console(),
        new winston.transports.File({ 
          filename: `logs/${systemType}_adapter.log`,
          level: 'debug'
        })
      ]
    });
  }
}

// Clover adapter factory
export class CloverAdapterFactory implements AdapterFactory {
  async createAdapter(config: PosConfig): Promise<BasePosAdapter> {
    const logger = this.createLogger('clover');
    const adapter = new CloverPosAdapter(config);
    await adapter.initialize(config);
    return adapter;
  }

  async validateConfig(config: PosConfig): Promise<boolean> {
    return config.systemType === 'clover' && 
           !!config.apiKey && 
           !!config.merchantId;
  }

  getSupportedSystems(): string[] {
    return ['clover'];
  }

  private createLogger(systemType: string): winston.Logger {
    return winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json(),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          return `${timestamp} [${systemType.toUpperCase()}] ${level}: ${message} ${JSON.stringify(meta)}`;
        })
      ),
      transports: [
        new winston.transports.Console(),
        new winston.transports.File({ 
          filename: `logs/${systemType}_adapter.log`,
          level: 'debug'
        })
      ]
    });
  }
}

// Traditional POS adapter factory
export class TraditionalAdapterFactory implements AdapterFactory {
  async createAdapter(config: PosConfig): Promise<BasePosAdapter> {
    const logger = this.createLogger('traditional');
    const adapter = new TraditionalPosAdapter(config as any);
    await adapter.initialize(config);
    return adapter;
  }

  async validateConfig(config: PosConfig): Promise<boolean> {
    return config.systemType === 'traditional' && 
           !!config.apiKey && 
           !!config.merchantId;
  }

  getSupportedSystems(): string[] {
    return ['traditional'];
  }

  private createLogger(systemType: string): winston.Logger {
    return winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json(),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          return `${timestamp} [${systemType.toUpperCase()}] ${level}: ${message} ${JSON.stringify(meta)}`;
        })
      ),
      transports: [
        new winston.transports.Console(),
        new winston.transports.File({ 
          filename: `logs/${systemType}_adapter.log`,
          level: 'debug'
        })
      ]
    });
  }
}

// Universal adapter factory
export class UniversalPosAdapterFactory implements AdapterFactory {
  private factories: Map<string, AdapterFactory> = new Map();

  constructor() {
    this.factories.set('square', new SquareAdapterFactory());
    this.factories.set('toast', new ToastAdapterFactory());
    this.factories.set('clover', new CloverAdapterFactory());
    this.factories.set('traditional', new TraditionalAdapterFactory());
  }

  async createAdapter(config: PosConfig): Promise<BasePosAdapter> {
    const factory = this.factories.get(config.systemType);
    if (!factory) {
      throw new Error(`Unsupported POS system type: ${config.systemType}`);
    }

    // Validate configuration before creating adapter
    const isValid = await factory.validateConfig(config);
    if (!isValid) {
      throw new Error(`Invalid configuration for ${config.systemType} POS system`);
    }

    return await factory.createAdapter(config);
  }

  async validateConfig(config: PosConfig): Promise<boolean> {
    const factory = this.factories.get(config.systemType);
    if (!factory) {
      return false;
    }
    return await factory.validateConfig(config);
  }

  getSupportedSystems(): string[] {
    return Array.from(this.factories.keys());
  }

  getFactory(systemType: string): AdapterFactory | undefined {
    return this.factories.get(systemType);
  }

  registerFactory(systemType: string, factory: AdapterFactory): void {
    this.factories.set(systemType, factory);
  }

  unregisterFactory(systemType: string): void {
    this.factories.delete(systemType);
  }
}

// Utility functions
export function createAdapterFactory(systemType?: string): AdapterFactory {
  if (systemType) {
    switch (systemType) {
      case 'square':
        return new SquareAdapterFactory();
      case 'toast':
        return new ToastAdapterFactory();
      case 'clover':
        return new CloverAdapterFactory();
      case 'traditional':
        return new TraditionalAdapterFactory();
      default:
        throw new Error(`Unknown POS system type: ${systemType}`);
    }
  }
  return new UniversalPosAdapterFactory();
}

// Convenience function for creating and initializing an adapter
export async function initializePosAdapter(config: PosConfig): Promise<BasePosAdapter> {
  const factory = createAdapterFactory(config.systemType);
  return await factory.createAdapter(config);
}

// Configuration templates for different POS systems
export const POS_CONFIG_TEMPLATES = {
  square: (environment: 'sandbox' | 'production' = 'sandbox'): PosConfig => ({
    systemType: 'square',
    apiKey: '',
    apiSecret: '',
    merchantId: '',
    locationId: '',
    environment,
    webhookUrl: '',
    hardwareConfig: {
      cardReader: {
        type: 'all',
        protocol: 'EMV',
        deviceId: 'square_reader_001',
        timeout: 30000
      },
      receiptPrinter: {
        type: 'thermal',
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
  }),

  toast: (environment: 'sandbox' | 'production' = 'sandbox'): PosConfig => ({
    systemType: 'toast',
    apiKey: '',
    apiSecret: '',
    merchantId: '',
    environment,
    webhookUrl: '',
    hardwareConfig: {
      cardReader: {
        type: 'chip',
        protocol: 'EMV',
        deviceId: 'toast_reader_001',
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
  }),

  clover: (environment: 'sandbox' | 'production' = 'sandbox'): PosConfig => ({
    systemType: 'clover',
    apiKey: '',
    apiSecret: '',
    merchantId: '',
    environment,
    webhookUrl: '',
    hardwareConfig: {
      cardReader: {
        type: 'all',
        protocol: 'EMV',
        deviceId: 'clover_reader_001',
        timeout: 30000
      },
      receiptPrinter: {
        type: 'thermal',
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
  }),

  traditional: (protocol: string = 'serial'): PosConfig => ({
    systemType: 'traditional',
    apiKey: '',
    apiSecret: '',
    merchantId: '',
    environment: 'production',
    webhookUrl: '',
    hardwareConfig: {
      cardReader: {
        type: 'all',
        protocol: 'EMV',
        deviceId: 'traditional_reader_001',
        timeout: 30000
      }
    } as any,
    complianceSettings: {
      enablePCICompliance: true,
      enableFraudDetection: false,
      enableAMLChecks: false,
      enableAVSValidation: false,
      maxTransactionAmount: 1000,
      allowedCardTypes: ['visa', 'mastercard'],
      restrictedCountries: []
    }
  })
};

// Export the main factory instance
export const universalFactory = new UniversalPosAdapterFactory();