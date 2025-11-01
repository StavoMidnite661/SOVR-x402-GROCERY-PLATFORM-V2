/**
 * Base adapter interface and abstract implementation
 */

import { 
  PosAdapter, 
  PosConfig, 
  PaymentRequest, 
  PaymentResponse, 
  RefundRequest, 
  RefundResponse,
  TransactionStatus,
  HardwareEvent,
  PaymentMethod,
  Transaction,
  ComplianceResult,
  ComplianceSettings,
  HardwareConfig,
  PaymentError,
  ConfigValidation
} from './types';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import winston from 'winston';

export abstract class BasePosAdapter implements PosAdapter {
  protected config: PosConfig;
  protected isInitialized = false;
  protected isOnline = true;
  protected offlineQueue: any[] = [];
  protected supportedPaymentMethods: PaymentMethod[] = [];
  protected complianceSettings: ComplianceSettings;
  protected logger: winston.Logger;
  private hardwareConfig?: HardwareConfig;
  private eventHandlers: Map<string, Function[]> = new Map();

  constructor(config: PosConfig, logger?: winston.Logger) {
    this.config = config;
    this.logger = logger || this.createDefaultLogger();
    this.complianceSettings = config.complianceSettings || this.getDefaultComplianceSettings();
    this.hardwareConfig = config.hardwareConfig;
    this.setupEventHandlers();
  }

  async initialize(config: PosConfig): Promise<void> {
    try {
      // Validate configuration
      const validation = this.validateConfig(config);
      if (!validation.valid) {
        throw new Error(`Configuration validation failed: ${validation.errors.map(e => e.message).join(', ')}`);
      }

      this.config = { ...this.config, ...config };
      
      // Initialize hardware if configured
      if (this.hardwareConfig) {
        await this.initializeHardware();
      }

      // Setup webhook endpoints
      if (config.webhookUrl) {
        await this.setupWebhooks();
      }

      // Validate API credentials
      await this.validateCredentials();

      // Setup offline transaction handling
      await this.setupOfflineHandling();

      this.isInitialized = true;
      this.logger.info(`${this.getSystemType()} adapter initialized successfully`);
    } catch (error) {
      this.logger.error(`Failed to initialize ${this.getSystemType()} adapter:`, error);
      throw error;
    }
  }

  abstract processPayment(paymentRequest: PaymentRequest): Promise<PaymentResponse>;
  abstract refundTransaction(transactionId: string, amount: number): Promise<RefundResponse>;
  abstract getTransactionStatus(transactionId: string): Promise<TransactionStatus>;
  abstract validateCompliance(transaction: Transaction): ComplianceResult;

  async handleHardwareEvent(event: HardwareEvent): Promise<void> {
    try {
      this.logger.debug(`Hardware event received: ${event.type} from device ${event.deviceId}`);
      
      // Emit event to registered handlers
      await this.emitEvent(event.type, event);
      
      // Handle offline mode events
      if (event.type === 'offline_mode') {
        this.isOnline = false;
        this.logger.warn('Switched to offline mode');
      } else if (event.type === 'payment_completed') {
        this.isOnline = true;
        this.logger.info('Online connectivity restored');
      }
    } catch (error) {
      this.logger.error('Error handling hardware event:', error);
      throw error;
    }
  }

  isOnline(): boolean {
    return this.isOnline;
  }

  getSupportedPaymentMethods(): PaymentMethod[] {
    return this.supportedPaymentMethods;
  }

  // Protected methods for subclasses to override
  protected abstract getSystemType(): string;

  protected async initializeHardware(): Promise<void> {
    if (!this.hardwareConfig) return;

    try {
      this.logger.info('Initializing hardware configuration...');
      
      // Initialize card reader
      if (this.hardwareConfig.cardReader) {
        await this.initializeCardReader(this.hardwareConfig.cardReader);
      }

      // Initialize receipt printer
      if (this.hardwareConfig.receiptPrinter) {
        await this.initializeReceiptPrinter(this.hardwareConfig.receiptPrinter);
      }

      // Initialize cash drawer
      if (this.hardwareConfig.cashDrawer) {
        await this.initializeCashDrawer(this.hardwareConfig.cashDrawer);
      }

      // Initialize barcode scanner
      if (this.hardwareConfig.barcodeScanner) {
        await this.initializeBarcodeScanner(this.hardwareConfig.barcodeScanner);
      }

      this.logger.info('Hardware initialization completed');
    } catch (error) {
      this.logger.error('Hardware initialization failed:', error);
      throw error;
    }
  }

  protected async initializeCardReader(config: any): Promise<void> {
    this.logger.debug(`Initializing ${config.type} card reader`);
    // Placeholder for actual card reader initialization
  }

  protected async initializeReceiptPrinter(config: any): Promise<void> {
    this.logger.debug(`Initializing ${config.type} receipt printer`);
    // Placeholder for actual receipt printer initialization
  }

  protected async initializeCashDrawer(config: any): Promise<void> {
    this.logger.debug('Initializing cash drawer');
    // Placeholder for actual cash drawer initialization
  }

  protected async initializeBarcodeScanner(config: any): Promise<void> {
    this.logger.debug('Initializing barcode scanner');
    // Placeholder for actual barcode scanner initialization
  }

  protected async setupWebhooks(): Promise<void> {
    this.logger.info('Setting up webhook endpoints');
    // Placeholder for webhook setup
  }

  protected async validateCredentials(): Promise<void> {
    this.logger.info('Validating API credentials');
    // Placeholder for credential validation
  }

  protected async setupOfflineHandling(): Promise<void> {
    this.logger.info('Setting up offline transaction handling');
    // Placeholder for offline handling setup
  }

  // Utility methods
  protected createPaymentError(code: string, message: string, details?: any, retryable = false): PaymentError {
    return {
      code,
      message,
      details,
      retryable,
      suggestedAction: retryable ? 'Please try again' : 'Contact support'
    };
  }

  protected generateTransactionId(): string {
    return `${this.getSystemType()}_${uuidv4()}`;
  }

  protected encryptSensitiveData(data: string): string {
    return crypto.createHash('sha256').update(data + this.config.apiSecret).digest('hex');
  }

  protected validateTransactionAmount(amount: number): boolean {
    const maxAmount = this.complianceSettings.maxTransactionAmount || 10000;
    return amount > 0 && amount <= maxAmount;
  }

  protected async runComplianceChecks(transaction: Transaction): Promise<ComplianceResult> {
    const checks = [];

    // PCI Compliance check
    if (this.complianceSettings.enablePCICompliance) {
      checks.push({
        name: 'PCI Compliance',
        passed: this.validatePCICompliance(transaction),
        message: 'PCI DSS compliance validation',
        severity: 'high' as const
      });
    }

    // Fraud Detection
    if (this.complianceSettings.enableFraudDetection) {
      checks.push({
        name: 'Fraud Detection',
        passed: this.validateFraudDetection(transaction),
        message: 'Fraud pattern analysis',
        severity: 'medium' as const
      });
    }

    // AML Checks
    if (this.complianceSettings.enableAMLChecks) {
      checks.push({
        name: 'AML Check',
        passed: this.validateAMLCheck(transaction),
        message: 'Anti-money laundering validation',
        severity: 'high' as const
      });
    }

    // Card type validation
    if (this.complianceSettings.allowedCardTypes && transaction.paymentMethod.card) {
      checks.push({
        name: 'Allowed Card Types',
        passed: this.complianceSettings.allowedCardTypes.includes(transaction.paymentMethod.card.cardType),
        message: 'Card type validation',
        severity: 'low' as const
      });
    }

    const failedChecks = checks.filter(check => !check.passed);
    const riskScore = failedChecks.length * 25; // Simple risk calculation

    return {
      passed: failedChecks.length === 0,
      checks,
      riskScore,
      recommendations: failedChecks.map(check => check.message)
    };
  }

  private validatePCICompliance(transaction: Transaction): boolean {
    // Basic PCI compliance validation
    return true; // Placeholder
  }

  private validateFraudDetection(transaction: Transaction): boolean {
    // Basic fraud detection logic
    return true; // Placeholder
  }

  private validateAMLCheck(transaction: Transaction): boolean {
    // Basic AML validation
    return true; // Placeholder
  }

  private validateConfig(config: PosConfig): ConfigValidation {
    const errors: any[] = [];
    const warnings: any[] = [];

    if (!config.apiKey) {
      errors.push({ field: 'apiKey', message: 'API key is required', code: 'REQUIRED' });
    }

    if (!config.merchantId) {
      errors.push({ field: 'merchantId', message: 'Merchant ID is required', code: 'REQUIRED' });
    }

    if (!['sandbox', 'production'].includes(config.environment)) {
      errors.push({ field: 'environment', message: 'Environment must be sandbox or production', code: 'INVALID' });
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  private getDefaultComplianceSettings(): ComplianceSettings {
    return {
      enablePCICompliance: true,
      enableFraudDetection: true,
      enableAMLChecks: true,
      enableAVSValidation: true,
      maxTransactionAmount: 10000,
      allowedCardTypes: ['visa', 'mastercard', 'amex', 'discover'],
      restrictedCountries: []
    };
  }

  private createDefaultLogger(): winston.Logger {
    return winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      transports: [
        new winston.transports.Console(),
        new winston.transports.File({ filename: `${this.getSystemType()}_adapter.log` })
      ]
    });
  }

  private setupEventHandlers(): void {
    // Initialize empty event handler maps
  }

  protected async emitEvent(eventType: string, data: any): Promise<void> {
    const handlers = this.eventHandlers.get(eventType) || [];
    for (const handler of handlers) {
      try {
        await handler(data);
      } catch (error) {
        this.logger.error(`Error in event handler for ${eventType}:`, error);
      }
    }
  }

  protected addEventHandler(eventType: string, handler: Function): void {
    if (!this.eventHandlers.has(eventType)) {
      this.eventHandlers.set(eventType, []);
    }
    this.eventHandlers.get(eventType)!.push(handler);
  }

  // Offline transaction queue management
  protected async queueOfflineTransaction(transaction: any): Promise<void> {
    this.offlineQueue.push({
      ...transaction,
      queuedAt: new Date(),
      retryCount: 0
    });
    
    this.logger.debug(`Queued offline transaction: ${transaction.id}`);
  }

  protected async processOfflineQueue(): Promise<void> {
    if (!this.isOnline || this.offlineQueue.length === 0) return;

    const processed: any[] = [];
    
    for (const transaction of this.offlineQueue) {
      try {
        // Attempt to process the transaction
        await this.processPayment(transaction);
        processed.push(transaction);
        this.logger.info(`Successfully processed offline transaction: ${transaction.id}`);
      } catch (error) {
        transaction.retryCount++;
        this.logger.warn(`Failed to process offline transaction ${transaction.id} (attempt ${transaction.retryCount}):`, error);
        
        // Remove from queue if too many retries
        if (transaction.retryCount >= 5) {
          processed.push(transaction);
          this.logger.error(`Removing offline transaction ${transaction.id} after 5 failed attempts`);
        }
      }
    }

    // Remove processed transactions from queue
    this.offlineQueue = this.offlineQueue.filter(tx => !processed.includes(tx));
  }

  protected startOfflineQueueProcessor(): void {
    setInterval(() => {
      this.processOfflineQueue();
    }, 60000); // Check every minute
  }
}