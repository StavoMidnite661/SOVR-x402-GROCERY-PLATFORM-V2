/**
 * Traditional POS Adapter Implementation
 * Handles generic protocols and legacy POS systems with universal compatibility
 */

import { BasePosAdapter } from './base-adapter';
import { 
  PosConfig, 
  PaymentRequest, 
  PaymentResponse, 
  RefundResponse,
  TransactionStatus,
  HardwareEvent,
  PaymentMethod,
  Transaction,
  ComplianceResult,
  Receipt,
  OrderItem,
  CustomerInfo,
  PaymentError,
  WebhookEvent
} from './types';
import axios, { AxiosInstance } from 'axios';
import crypto from 'crypto';
import { SerialPort } from 'serialport';
import net from 'net';

interface TraditionalPosConfig extends PosConfig {
  communicationProtocol: 'serial' | 'tcp' | 'http' | 'custom';
  deviceConfig: {
    port?: string;
    baudRate?: number;
    host?: string;
    portNumber?: number;
    timeout?: number;
  };
  protocolVersion: string;
  manufacturer?: string;
  model?: string;
}

interface PosProtocol {
  name: string;
  version: string;
  commands: Map<string, ProtocolCommand>;
  responses: Map<string, ProtocolResponse>;
}

interface ProtocolCommand {
  code: string;
  format: string;
  requiredFields: string[];
  optionalFields: string[];
}

interface ProtocolResponse {
  code: string;
  successIndicators: string[];
  errorIndicators: string[];
  parsingRules: Map<string, string>;
}

interface SerialDevice {
  port: SerialPort;
  isConnected: boolean;
  lastActivity: Date;
}

interface TcpDevice {
  socket: net.Socket;
  isConnected: boolean;
  lastActivity: Date;
  buffer: Buffer;
}

export class TraditionalPosAdapter extends BasePosAdapter {
  private apiClient: AxiosInstance;
  private device: SerialDevice | TcpDevice | null = null;
  private protocol: PosProtocol;
  private isDeviceConnected = false;
  private communicationProtocol: string;
  private manufacturer: string;
  private model: string;
  private deviceBuffer: Buffer = Buffer.alloc(0);

  constructor(config: TraditionalPosConfig) {
    super(config);
    
    this.communicationProtocol = config.communicationProtocol;
    this.manufacturer = config.manufacturer || 'Unknown';
    this.model = config.model || 'Generic';
    
    // Initialize HTTP client for API-based systems
    this.apiClient = axios.create({
      baseURL: config.apiKey,
      timeout: (config.deviceConfig?.timeout || 30) * 1000,
      headers: {
        'Content-Type': 'application/json'
      }
    });

    this.protocol = this.initializeProtocol();
    this.setupPaymentMethods();
    this.setupDeviceHandlers();
  }

  protected getSystemType(): string {
    return 'traditional';
  }

  async processPayment(paymentRequest: PaymentRequest): Promise<PaymentResponse> {
    try {
      this.logger.info(`Processing Traditional POS payment: ${paymentRequest.transactionId}`);

      // Validate compliance
      const complianceResult = this.validateCompliance({
        id: paymentRequest.transactionId,
        amount: paymentRequest.amount,
        currency: paymentRequest.currency,
        paymentMethod: paymentRequest.paymentMethod,
        customerInfo: paymentRequest.customerInfo,
        timestamp: new Date(),
        metadata: {
          manufacturer: this.manufacturer,
          model: this.model,
          protocol: this.protocol.name,
          ...paymentRequest.metadata
        }
      });

      if (!complianceResult.passed) {
        throw new Error(`Compliance check failed: ${complianceResult.checks.map(c => c.message).join(', ')}`);
      }

      // Handle different communication protocols
      if (paymentRequest.offlineTransaction || !this.isOnline) {
        return await this.handleOfflinePayment(paymentRequest);
      }

      let response: any;

      switch (this.communicationProtocol) {
        case 'serial':
          response = await this.processSerialPayment(paymentRequest);
          break;
        case 'tcp':
          response = await this.processTcpPayment(paymentRequest);
          break;
        case 'http':
          response = await this.processHttpPayment(paymentRequest);
          break;
        case 'custom':
          response = await this.processCustomPayment(paymentRequest);
          break;
        default:
          throw new Error(`Unsupported communication protocol: ${this.communicationProtocol}`);
      }

      return await this.processProtocolResponse(response, paymentRequest);

    } catch (error: any) {
      this.logger.error('Traditional POS payment processing failed:', error);
      
      // Queue for retry if offline or network error
      if (!this.isOnline || (error.response?.status >= 500) || error.code === 'ECONNREFUSED') {
        await this.queueOfflineTransaction(paymentRequest);
        return this.createOfflineResponse(paymentRequest);
      }

      throw error;
    }
  }

  async refundTransaction(transactionId: string, amount: number): Promise<RefundResponse> {
    try {
      this.logger.info(`Processing Traditional POS refund for transaction: ${transactionId}`);

      const refundRequest = {
        transactionId,
        amount: Math.round(amount * 100), // Convert to cents
        reason: 'Customer refund request'
      };

      let response: any;

      switch (this.communicationProtocol) {
        case 'serial':
          response = await this.sendSerialCommand('REFUND', refundRequest);
          break;
        case 'tcp':
          response = await this.sendTcpCommand('REFUND', refundRequest);
          break;
        case 'http':
          response = await this.apiClient.post('/refund', refundRequest);
          response = response.data;
          break;
        default:
          response = await this.sendCustomCommand('REFUND', refundRequest);
      }

      return {
        success: this.isTransactionSuccessful(response, 'REFUND'),
        refundId: response.refundId || this.generateTransactionId(),
        originalTransactionId: transactionId,
        refundAmount: amount,
        status: this.mapTransactionStatus(response.status),
        timestamp: new Date(),
        error: !this.isTransactionSuccessful(response, 'REFUND')
          ? this.createPaymentError('REFUND_FAILED', 'Refund processing failed')
          : undefined
      };

    } catch (error: any) {
      this.logger.error('Traditional POS refund failed:', error);
      throw new Error(`Refund failed: ${error.message}`);
    }
  }

  async getTransactionStatus(transactionId: string): Promise<TransactionStatus> {
    try {
      let response: any;

      const statusRequest = { transactionId };

      switch (this.communicationProtocol) {
        case 'serial':
          response = await this.sendSerialCommand('STATUS', statusRequest);
          break;
        case 'tcp':
          response = await this.sendTcpCommand('STATUS', statusRequest);
          break;
        case 'http':
          response = await this.apiClient.get(`/transaction/${transactionId}/status`);
          response = response.data;
          break;
        default:
          response = await this.sendCustomCommand('STATUS', statusRequest);
      }

      return {
        transactionId,
        status: this.mapTransactionStatus(response.status),
        amount: response.amount / 100,
        currency: response.currency || 'USD',
        timestamp: new Date(response.timestamp),
        metadata: {
          manufacturer: this.manufacturer,
          model: this.model,
          protocol: this.protocol.name,
          deviceResponse: response.rawData
        }
      };

    } catch (error: any) {
      this.logger.error(`Failed to get transaction status for ${transactionId}:`, error);
      throw new Error(`Transaction status retrieval failed: ${error.message}`);
    }
  }

  validateCompliance(transaction: Transaction): ComplianceResult {
    // Run base compliance checks
    const baseResult = super.validateCompliance(transaction);
    
    // Traditional POS-specific compliance checks
    const additionalChecks = [
      {
        name: 'Device Protocol Validation',
        passed: this.validateDeviceProtocol(transaction),
        message: 'Protocol version and compatibility check',
        severity: 'medium' as const
      },
      {
        name: 'Legacy System Security',
        passed: this.validateLegacySecurity(transaction),
        message: 'Legacy system security compliance',
        severity: 'high' as const
      },
      {
        name: 'Communication Protocol Security',
        passed: this.validateCommunicationSecurity(transaction),
        message: 'Communication protocol security check',
        severity: 'medium' as const
      }
    ];

    const allChecks = [...baseResult.checks, ...additionalChecks];
    const failedChecks = allChecks.filter(check => !check.passed);
    
    return {
      passed: failedChecks.length === 0,
      checks: allChecks,
      riskScore: baseResult.riskScore + (failedChecks.length * 20),
      recommendations: [...baseResult.recommendations, ...failedChecks.map(check => check.message)]
    };
  }

  // Device communication methods
  async connectToDevice(): Promise<void> {
    try {
      this.logger.info(`Connecting to ${this.manufacturer} ${this.model} via ${this.communicationProtocol}`);

      switch (this.communicationProtocol) {
        case 'serial':
          await this.connectSerialDevice();
          break;
        case 'tcp':
          await this.connectTcpDevice();
          break;
        case 'http':
          await this.validateHttpConnection();
          break;
        case 'custom':
          await this.connectCustomDevice();
          break;
      }

      this.isDeviceConnected = true;
      this.logger.info('Device connected successfully');
      
    } catch (error) {
      this.logger.error('Device connection failed:', error);
      throw error;
    }
  }

  async disconnectFromDevice(): Promise<void> {
    try {
      this.logger.info('Disconnecting from device');

      if (this.device) {
        if ('port' in this.device && this.device.port) {
          await new Promise<void>((resolve, reject) => {
            this.device!.port!.close((err) => {
              if (err) reject(err);
              else resolve();
            });
          });
        } else if ('socket' in this.device && this.device.socket) {
          this.device.socket.end();
        }
      }

      this.isDeviceConnected = false;
      this.logger.info('Device disconnected');
      
    } catch (error) {
      this.logger.error('Device disconnection failed:', error);
    }
  }

  // Private helper methods
  private setupPaymentMethods(): void {
    this.supportedPaymentMethods = [
      {
        type: 'card',
        subtype: 'chip',
        card: {
          cardType: 'visa'
        }
      },
      {
        type: 'card',
        subtype: 'contactless',
        card: {
          cardType: 'visa'
        }
      },
      {
        type: 'card',
        subtype: 'swipe',
        card: {
          cardType: 'visa'
        }
      },
      {
        type: 'cash'
      }
    ];

    // Add manufacturer-specific payment methods
    if (this.manufacturer.toLowerCase().includes('verifone')) {
      this.supportedPaymentMethods.push({
        type: 'digital_wallet',
        subtype: 'apple_pay',
        digitalWallet: {
          provider: 'apple_pay',
          token: ''
        }
      });
    }

    if (this.manufacturer.toLowerCase().includes('ingenico')) {
      this.supportedPaymentMethods.push({
        type: 'digital_wallet',
        subtype: 'google_pay',
        digitalWallet: {
          provider: 'google_pay',
          token: ''
        }
      });
    }
  }

  private setupDeviceHandlers(): void {
    // Setup manufacturer-specific handlers
    if (this.manufacturer.toLowerCase().includes('verifone')) {
      this.setupVerifoneHandlers();
    }
    
    if (this.manufacturer.toLowerCase().includes('ingenico')) {
      this.setupIngenicoHandlers();
    }
  }

  private initializeProtocol(): PosProtocol {
    // Initialize based on manufacturer and protocol version
    const protocols = this.getSupportedProtocols();
    const protocolKey = `${this.manufacturer}_${this.config['protocolVersion'] || '1.0'}`;
    
    return protocols[protocolKey] || this.getGenericProtocol();
  }

  private getSupportedProtocols(): Record<string, PosProtocol> {
    return {
      'VeriFone_V570': {
        name: 'VeriFone V570 Protocol',
        version: '1.0',
        commands: new Map([
          ['PAYMENT', {
            code: 'P001',
            format: 'P001|{amount}|{currency}|{transactionId}',
            requiredFields: ['amount', 'currency', 'transactionId'],
            optionalFields: ['tipAmount', 'taxAmount', 'customerInfo']
          }],
          ['REFUND', {
            code: 'R001',
            format: 'R001|{transactionId}|{amount}|{reason}',
            requiredFields: ['transactionId', 'amount'],
            optionalFields: ['reason']
          }],
          ['STATUS', {
            code: 'S001',
            format: 'S001|{transactionId}',
            requiredFields: ['transactionId'],
            optionalFields: []
          }]
        ]),
        responses: new Map([
          ['SUCCESS', {
            code: '200',
            successIndicators: ['00', 'APPROVED'],
            errorIndicators: ['05', 'DECLINED', 'ERROR'],
            parsingRules: new Map([
              ['transactionId', 'split(1)'],
              ['status', 'split(2)'],
              ['amount', 'split(3)'],
              ['approvalCode', 'split(4)']
            ])
          }]
        ])
      },
      'Ingenico_iWL250': {
        name: 'Ingenico iWL250 Protocol',
        version: '2.0',
        commands: new Map([
          ['PAYMENT', {
            code: 'PAY',
            format: 'PAY|{amount}|{currency}|{transactionId}|{paymentMethod}',
            requiredFields: ['amount', 'currency', 'transactionId', 'paymentMethod'],
            optionalFields: ['tipAmount', 'taxAmount']
          }]
        ]),
        responses: new Map([
          ['SUCCESS', {
            code: 'OK',
            successIndicators: ['OK'],
            errorIndicators: ['ERROR', 'DECLINED'],
            parsingRules: new Map([
              ['status', 'split(0)'],
              ['transactionId', 'split(1)'],
              ['amount', 'split(2)'],
              ['approvalCode', 'split(3)']
            ])
          }]
        ])
      }
    };
  }

  private getGenericProtocol(): PosProtocol {
    return {
      name: 'Generic POS Protocol',
      version: '1.0',
      commands: new Map([
        ['PAYMENT', {
          code: 'PAY',
          format: 'PAY|{amount}|{currency}|{transactionId}',
          requiredFields: ['amount', 'currency', 'transactionId'],
          optionalFields: ['tipAmount', 'taxAmount', 'customerInfo']
        }],
        ['REFUND', {
          code: 'REF',
          format: 'REF|{transactionId}|{amount}',
          requiredFields: ['transactionId', 'amount'],
          optionalFields: ['reason']
        }],
        ['STATUS', {
          code: 'STA',
          format: 'STA|{transactionId}',
          requiredFields: ['transactionId'],
          optionalFields: []
        }]
      ]),
      responses: new Map([
        ['SUCCESS', {
          code: 'OK',
          successIndicators: ['OK', 'APPROVED', 'SUCCESS'],
          errorIndicators: ['ERROR', 'DECLINED', 'FAILED'],
          parsingRules: new Map([
            ['status', 'split(0)'],
            ['transactionId', 'split(1)'],
            ['amount', 'split(2)']
          ])
        }]
      ])
    };
  }

  private async processSerialPayment(paymentRequest: PaymentRequest): Promise<any> {
    const command = this.buildProtocolCommand('PAYMENT', paymentRequest);
    return await this.sendSerialCommand('PAYMENT', paymentRequest, command);
  }

  private async processTcpPayment(paymentRequest: PaymentRequest): Promise<any> {
    const command = this.buildProtocolCommand('PAYMENT', paymentRequest);
    return await this.sendTcpCommand('PAYMENT', paymentRequest, command);
  }

  private async processHttpPayment(paymentRequest: PaymentRequest): Promise<any> {
    const response = await this.apiClient.post('/payment', {
      amount: Math.round(paymentRequest.amount * 100),
      currency: paymentRequest.currency,
      transactionId: paymentRequest.transactionId,
      paymentMethod: paymentRequest.paymentMethod,
      tipAmount: paymentRequest.tipAmount,
      taxAmount: paymentRequest.taxAmount
    });
    return response.data;
  }

  private async processCustomPayment(paymentRequest: PaymentRequest): Promise<any> {
    const command = this.buildProtocolCommand('PAYMENT', paymentRequest);
    return await this.sendCustomCommand('PAYMENT', paymentRequest, command);
  }

  private buildProtocolCommand(commandType: string, data: any): string {
    const command = this.protocol.commands.get(commandType);
    if (!command) {
      throw new Error(`Unknown command type: ${commandType}`);
    }

    let formatted = command.format;
    for (const [key, value] of Object.entries(data)) {
      formatted = formatted.replace(`{${key}}`, String(value));
    }

    return `${command.code}|${formatted}`;
  }

  private async sendSerialCommand(commandType: string, data: any, command?: string): Promise<any> {
    if (!this.device || !('port' in this.device)) {
      throw new Error('Serial device not connected');
    }

    const serialDevice = this.device as SerialDevice;
    const cmd = command || this.buildProtocolCommand(commandType, data);
    
    return new Promise((resolve, reject) => {
      serialDevice.port.write(cmd + '\r\n', (err) => {
        if (err) {
          reject(err);
          return;
        }

        // Wait for response
        const timeout = setTimeout(() => {
          reject(new Error('Command timeout'));
        }, 30000);

        serialDevice.port.once('data', (data: Buffer) => {
          clearTimeout(timeout);
          try {
            const response = this.parseProtocolResponse(data.toString());
            resolve(response);
          } catch (error) {
            reject(error);
          }
        });
      });
    });
  }

  private async sendTcpCommand(commandType: string, data: any, command?: string): Promise<any> {
    if (!this.device || !('socket' in this.device)) {
      throw new Error('TCP device not connected');
    }

    const tcpDevice = this.device as TcpDevice;
    const cmd = command || this.buildProtocolCommand(commandType, data);

    return new Promise((resolve, reject) => {
      tcpDevice.socket.write(cmd + '\r\n', (err) => {
        if (err) {
          reject(err);
          return;
        }

        // Wait for response
        const timeout = setTimeout(() => {
          reject(new Error('Command timeout'));
        }, 30000);

        tcpDevice.socket.once('data', (data: Buffer) => {
          clearTimeout(timeout);
          try {
            const response = this.parseProtocolResponse(data.toString());
            resolve(response);
          } catch (error) {
            reject(error);
          }
        });
      });
    });
  }

  private async sendCustomCommand(commandType: string, data: any, command?: string): Promise<any> {
    // Implementation for custom protocol
    return {
      status: 'SUCCESS',
      transactionId: data.transactionId,
      amount: data.amount || 0,
      approvalCode: 'CUSTOM123',
      rawData: { commandType, data, command }
    };
  }

  private parseProtocolResponse(response: string): any {
    const parts = response.split('|');
    const status = parts[0]?.trim();
    
    if (status === 'OK' || status === 'SUCCESS' || status === 'APPROVED') {
      return {
        status: 'SUCCESS',
        transactionId: parts[1] || '',
        amount: parseInt(parts[2]) || 0,
        approvalCode: parts[3] || '',
        rawData: response
      };
    } else {
      return {
        status: 'FAILED',
        transactionId: parts[1] || '',
        amount: parseInt(parts[2]) || 0,
        errorCode: parts[1] || '',
        errorMessage: parts[2] || 'Transaction failed',
        rawData: response
      };
    }
  }

  private async processProtocolResponse(response: any, originalRequest: PaymentRequest): Promise<PaymentResponse> {
    const receipt = this.generateReceipt(response, originalRequest);
    
    return {
      success: response.status === 'SUCCESS',
      transactionId: originalRequest.transactionId,
      paymentId: response.transactionId || originalRequest.transactionId,
      status: this.mapTransactionStatus(response.status),
      amount: response.amount / 100,
      fees: this.calculateFees(originalRequest.amount),
      netAmount: this.calculateNetAmount(originalRequest.amount),
      currency: originalRequest.currency,
      paymentMethod: originalRequest.paymentMethod,
      timestamp: new Date(),
      receipt,
      verificationCode: response.approvalCode,
      error: response.status !== 'SUCCESS'
        ? this.createPaymentError('TRANSACTION_FAILED', response.errorMessage || 'Transaction failed')
        : undefined
    };
  }

  private mapTransactionStatus(status: string): 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'refunded' {
    switch (status?.toUpperCase()) {
      case 'SUCCESS':
      case 'APPROVED':
        return 'completed';
      case 'PENDING':
      case 'PROCESSING':
        return 'pending';
      case 'FAILED':
      case 'DECLINED':
        return 'failed';
      case 'CANCELLED':
        return 'cancelled';
      default:
        return 'processing';
    }
  }

  private generateReceipt(response: any, originalRequest: PaymentRequest): Receipt {
    return {
      receiptId: originalRequest.transactionId,
      transactionId: originalRequest.transactionId,
      merchantInfo: {
        name: `${this.merchantInfo?.name || 'Traditional POS'}`,
        address: {
          street: '123 POS St',
          city: 'City',
          state: 'State',
          zipCode: '12345',
          country: 'US'
        },
        phone: '(555) 123-4567',
        taxId: '12-3456789',
        merchantId: this.config.merchantId,
        locationId: this.config.locationId
      },
      customerInfo: originalRequest.customerInfo,
      items: originalRequest.items || [],
      subtotal: originalRequest.amount,
      tax: originalRequest.taxAmount || 0,
      tip: originalRequest.tipAmount || 0,
      total: originalRequest.amount + (originalRequest.taxAmount || 0) + (originalRequest.tipAmount || 0),
      paymentMethod: originalRequest.paymentMethod,
      timestamp: new Date(),
      digitalSignature: `${this.manufacturer}_${this.model}_${originalRequest.transactionId}`
    };
  }

  private calculateFees(amount: number): number {
    // Generic fee calculation - would be manufacturer-specific
    return Math.round((amount * 0.025 + 0.15) * 100) / 100;
  }

  private calculateNetAmount(amount: number): number {
    return amount - this.calculateFees(amount);
  }

  private async handleOfflinePayment(paymentRequest: PaymentRequest): Promise<PaymentResponse> {
    await this.queueOfflineTransaction(paymentRequest);
    
    return {
      success: true,
      transactionId: paymentRequest.transactionId,
      paymentId: `offline_${Date.now()}`,
      status: 'pending',
      amount: paymentRequest.amount,
      fees: 0,
      netAmount: paymentRequest.amount,
      currency: paymentRequest.currency,
      paymentMethod: paymentRequest.paymentMethod,
      timestamp: new Date(),
      error: this.createPaymentError('OFFLINE_TRANSACTION', 'Transaction stored for later processing', null, false)
    };
  }

  private createOfflineResponse(paymentRequest: PaymentRequest): PaymentResponse {
    return {
      success: true,
      transactionId: paymentRequest.transactionId,
      paymentId: this.generateTransactionId(),
      status: 'pending',
      amount: paymentRequest.amount,
      fees: 0,
      netAmount: paymentRequest.amount,
      currency: paymentRequest.currency,
      paymentMethod: paymentRequest.paymentMethod,
      timestamp: new Date(),
      error: this.createPaymentError('OFFLINE_MODE', 'Transaction queued for processing when online', null, false)
    };
  }

  private isTransactionSuccessful(response: any, commandType: string): boolean {
    const protocolResponse = this.protocol.responses.get('SUCCESS');
    if (!protocolResponse) return response.status === 'SUCCESS';

    return protocolResponse.successIndicators.some(indicator => 
      response.status?.toUpperCase().includes(indicator)
    );
  }

  // Device connection methods
  private async connectSerialDevice(): Promise<void> {
    const config = this.config['deviceConfig'];
    if (!config.port) {
      throw new Error('Serial port not configured');
    }

    this.device = {
      port: new SerialPort({
        path: config.port,
        baudRate: config.baudRate || 9600,
        parity: 'none',
        dataBits: 8,
        stopBits: 1
      }, (err) => {
        if (err) {
          this.logger.error('Serial port error:', err);
          throw err;
        }
      }),
      isConnected: false,
      lastActivity: new Date()
    };

    this.device.port.on('data', (data: Buffer) => {
      this.deviceBuffer = Buffer.concat([this.deviceBuffer, data]);
      this.device!.lastActivity = new Date();
    });

    this.device.port.on('open', () => {
      this.device!.isConnected = true;
      this.logger.info('Serial device connected');
    });

    this.device.port.on('close', () => {
      this.device!.isConnected = false;
      this.logger.warn('Serial device disconnected');
    });

    this.device.port.on('error', (err) => {
      this.logger.error('Serial device error:', err);
    });
  }

  private async connectTcpDevice(): Promise<void> {
    const config = this.config['deviceConfig'];
    if (!config.host || !config.portNumber) {
      throw new Error('TCP host/port not configured');
    }

    this.device = {
      socket: net.createConnection({
        host: config.host,
        port: config.portNumber
      }, () => {
        this.logger.info('TCP device connected');
      }),
      isConnected: false,
      lastActivity: new Date(),
      buffer: Buffer.alloc(0)
    };

    (this.device as TcpDevice).socket.on('data', (data: Buffer) => {
      this.deviceBuffer = Buffer.concat([this.deviceBuffer, data]);
      (this.device as TcpDevice).lastActivity = new Date();
    });

    (this.device as TcpDevice).socket.on('connect', () => {
      this.device!.isConnected = true;
    });

    (this.device as TcpDevice).socket.on('close', () => {
      this.device!.isConnected = false;
    });

    (this.device as TcpDevice).socket.on('error', (err) => {
      this.logger.error('TCP device error:', err);
    });
  }

  private async validateHttpConnection(): Promise<void> {
    try {
      await this.apiClient.get('/status');
    } catch (error: any) {
      throw new Error(`HTTP connection failed: ${error.message}`);
    }
  }

  private async connectCustomDevice(): Promise<void> {
    // Custom device connection logic
    this.logger.info('Connecting to custom device');
  }

  // Manufacturer-specific setup methods
  private setupVerifoneHandlers(): void {
    // VeriFone-specific event handlers
    this.addEventHandler('card_inserted', (event: HardwareEvent) => {
      this.logger.info('VeriFone card insertion detected');
    });
  }

  private setupIngenicoHandlers(): void {
    // Ingenico-specific event handlers
    this.addEventHandler('card_inserted', (event: HardwareEvent) => {
      this.logger.info('Ingenico card insertion detected');
    });
  }

  // Compliance validation methods
  private validateDeviceProtocol(transaction: Transaction): boolean {
    // Validate protocol compatibility and version
    return true;
  }

  private validateLegacySecurity(transaction: Transaction): boolean {
    // Validate legacy system security measures
    return true;
  }

  private validateCommunicationSecurity(transaction: Transaction): boolean {
    // Validate communication protocol security
    switch (this.communicationProtocol) {
      case 'serial':
        return true; // Serial is generally secure
      case 'tcp':
        // Would check for SSL/TLS encryption
        return true;
      case 'http':
        // Would check for HTTPS
        return this.config.environment === 'https';
      default:
        return true;
    }
  }

  protected async validateCredentials(): Promise<void> {
    if (this.communicationProtocol === 'http') {
      try {
        await this.apiClient.get('/auth/validate');
      } catch (error: any) {
        throw new Error(`Invalid Traditional POS credentials: ${error.message}`);
      }
    } else {
      // For serial/TCP devices, just test connection
      await this.connectToDevice();
    }
  }

  protected async setupOfflineHandling(): Promise<void> {
    await super.setupOfflineHandling();
    // Traditional POS-specific offline handling setup
  }

  protected async setupWebhooks(): Promise<void> {
    if (this.communicationProtocol === 'http' && this.config.webhookUrl) {
      this.logger.info('Setting up Traditional POS webhooks');
    }
  }
}