/**
 * Square POS Adapter Implementation
 * Handles Square-specific integrations including hardware, payments, and receipts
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
  PaymentError
} from './types';
import axios, { AxiosInstance } from 'axios';
import crypto from 'crypto';

interface SquareApiConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  accessToken: string;
}

interface SquareTransaction {
  id: string;
  location_id: string;
  order_id?: string;
  amount_money: {
    amount: number;
    currency: string;
  };
  status: string;
  created_at: string;
  updated_at: string;
  card_details?: {
    status: string;
    card: {
      card_brand: string;
      last_4: string;
      exp_month?: number;
      exp_year?: number;
    };
    entry_method: string;
  };
  receipt_number?: string;
  receipt_url?: string;
}

interface SquareWebhookEvent {
  type: string;
  event_id: string;
  created_at: string;
  data: {
    type: string;
    id: string;
    object: SquareTransaction;
  };
}

export class SquarePosAdapter extends BasePosAdapter {
  private apiClient: AxiosInstance;
  private squareConfig: SquareApiConfig;
  private deviceId: string | null = null;

  constructor(config: PosConfig) {
    super(config);
    
    this.squareConfig = {
      baseUrl: config.environment === 'sandbox' 
        ? 'https://connect.squareupsandbox.com/v2'
        : 'https://connect.squareup.com/v2',
      clientId: config.apiKey,
      clientSecret: config.apiSecret,
      accessToken: config.apiKey
    };

    this.apiClient = axios.create({
      baseURL: this.squareConfig.baseUrl,
      timeout: 30000,
      headers: {
        'Authorization': `Bearer ${this.squareConfig.accessToken}`,
        'Content-Type': 'application/json',
        'Square-Version': '2023-10-18'
      }
    });

    this.setupPaymentMethods();
    this.startOfflineQueueProcessor();
  }

  protected getSystemType(): string {
    return 'square';
  }

  async processPayment(paymentRequest: PaymentRequest): Promise<PaymentResponse> {
    try {
      this.logger.info(`Processing Square payment: ${paymentRequest.transactionId}`);

      // Validate compliance
      const complianceResult = this.validateCompliance({
        id: paymentRequest.transactionId,
        amount: paymentRequest.amount,
        currency: paymentRequest.currency,
        paymentMethod: paymentRequest.paymentMethod,
        customerInfo: paymentRequest.customerInfo,
        timestamp: new Date(),
        metadata: paymentRequest.metadata
      });

      if (!complianceResult.passed) {
        throw new Error(`Compliance check failed: ${complianceResult.checks.map(c => c.message).join(', ')}`);
      }

      // Handle offline transactions
      if (paymentRequest.offlineTransaction || !this.isOnline) {
        return await this.handleOfflinePayment(paymentRequest);
      }

      // Create Square payment request
      const squarePayment = await this.createSquarePayment(paymentRequest);
      
      // Process the payment
      const response = await this.apiClient.post('/payments', squarePayment);
      const squareResponse: SquareTransaction = response.data.payment;

      // Process the response
      return await this.processSquareResponse(squareResponse, paymentRequest);

    } catch (error: any) {
      this.logger.error('Square payment processing failed:', error);
      
      // Queue for retry if offline or network error
      if (!this.isOnline || (error.response?.status >= 500)) {
        await this.queueOfflineTransaction(paymentRequest);
        return this.createOfflineResponse(paymentRequest);
      }

      throw error;
    }
  }

  async refundTransaction(transactionId: string, amount: number): Promise<RefundResponse> {
    try {
      this.logger.info(`Processing Square refund for transaction: ${transactionId}`);

      // Find the original transaction
      const originalPayment = await this.getOriginalTransaction(transactionId);
      if (!originalPayment) {
        throw new Error('Original transaction not found');
      }

      // Create refund request
      const refundRequest = {
        amount_money: {
          amount: Math.round(amount * 100), // Convert to cents
          currency: originalPayment.amount_money.currency
        },
        payment_id: originalPayment.id,
        reason: 'Customer refund request'
      };

      const response = await this.apiClient.post('/refunds', refundRequest);
      
      return {
        success: response.data.refund.status === 'COMPLETED',
        refundId: response.data.refund.id,
        originalTransactionId: transactionId,
        refundAmount: amount,
        status: this.mapSquareRefundStatus(response.data.refund.status),
        timestamp: new Date(),
        error: response.data.refund.status !== 'COMPLETED' 
          ? this.createPaymentError('REFUND_FAILED', 'Refund processing failed')
          : undefined
      };

    } catch (error: any) {
      this.logger.error('Square refund failed:', error);
      throw new Error(`Refund failed: ${error.message}`);
    }
  }

  async getTransactionStatus(transactionId: string): Promise<TransactionStatus> {
    try {
      const response = await this.apiClient.get(`/payments/${transactionId}`);
      const squareTransaction: SquareTransaction = response.data.payment;

      return {
        transactionId,
        status: this.mapSquareStatus(squareTransaction.status),
        amount: squareTransaction.amount_money.amount / 100,
        currency: squareTransaction.amount_money.currency,
        timestamp: new Date(squareTransaction.created_at),
        metadata: {
          receipt_url: squareTransaction.receipt_url,
          receipt_number: squareTransaction.receipt_number,
          device_id: squareTransaction.device_details?.device_id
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
    
    // Square-specific compliance checks
    const additionalChecks = [
      {
        name: 'Square Rate Limits',
        passed: this.checkRateLimits(transaction),
        message: 'Rate limit compliance',
        severity: 'medium' as const
      },
      {
        name: 'Square Location Validation',
        passed: this.validateSquareLocation(transaction),
        message: 'Location validation for Square',
        severity: 'low' as const
      }
    ];

    const allChecks = [...baseResult.checks, ...additionalChecks];
    const failedChecks = allChecks.filter(check => !check.passed);
    
    return {
      passed: failedChecks.length === 0,
      checks: allChecks,
      riskScore: baseResult.riskScore + (failedChecks.length * 10),
      recommendations: baseResult.recommendations
    };
  }

  // Square-specific hardware integration
  async initializeHardware(): Promise<void> {
    try {
      this.logger.info('Initializing Square hardware...');
      
      // Register Square device
      const deviceRegister = await this.apiClient.post('/devices', {
        name: `Square Terminal ${Date.now()}`,
        model: 'SQUARE_TERMINAL',
        location_id: this.config.locationId
      });

      this.deviceId = deviceRegister.data.device.id;
      
      this.logger.info(`Square device registered: ${this.deviceId}`);
      
    } catch (error) {
      this.logger.error('Square hardware initialization failed:', error);
      throw error;
    }
  }

  async handleHardwareEvent(event: HardwareEvent): Promise<void> {
    await super.handleHardwareEvent(event);

    // Handle Square-specific hardware events
    switch (event.type) {
      case 'card_inserted':
        await this.handleCardInsertion(event);
        break;
      case 'payment_completed':
        await this.handlePaymentCompletion(event);
        break;
      case 'error':
        await this.handleHardwareError(event);
        break;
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
        type: 'digital_wallet',
        subtype: 'apple_pay',
        digitalWallet: {
          provider: 'apple_pay',
          token: ''
        }
      },
      {
        type: 'digital_wallet',
        subtype: 'google_pay',
        digitalWallet: {
          provider: 'google_pay',
          token: ''
        }
      },
      {
        type: 'cash'
      }
    ];
  }

  private async createSquarePayment(paymentRequest: PaymentRequest): Promise<any> {
    const idempotencyKey = crypto.randomUUID();
    
    const payment = {
      idempotency_key: idempotencyKey,
      amount_money: {
        amount: Math.round(paymentRequest.amount * 100), // Convert to cents
        currency: paymentRequest.currency
      },
      source_id: await this.getPaymentSource(paymentRequest.paymentMethod),
      location_id: this.config.locationId,
      reference_id: paymentRequest.transactionId,
      note: paymentRequest.metadata?.note || '',
      app_fee_money: paymentRequest.tipAmount ? {
        amount: Math.round(paymentRequest.tipAmount * 100),
        currency: paymentRequest.currency
      } : undefined,
      order_source: {
        name: 'Universal POS System'
      },
      customer_id: paymentRequest.customerInfo?.id
    };

    // Add tax information if present
    if (paymentRequest.taxAmount) {
      payment.order = {
        location_id: this.config.locationId,
        taxes: [{
          name: 'Tax',
          percentage: ((paymentRequest.taxAmount / (paymentRequest.amount - paymentRequest.taxAmount)) * 100).toFixed(2),
          applied_money: {
            amount: Math.round(paymentRequest.taxAmount * 100),
            currency: paymentRequest.currency
          }
        }]
      };
    }

    return payment;
  }

  private async getPaymentSource(paymentMethod: PaymentMethod): Promise<string> {
    // This would typically handle tokenization of payment methods
    // For demo purposes, return a mock source ID
    return `source_${Date.now()}`;
  }

  private async processSquareResponse(squareResponse: SquareTransaction, originalRequest: PaymentRequest): Promise<PaymentResponse> {
    const receipt = this.generateReceipt(squareResponse, originalRequest);
    
    return {
      success: squareResponse.status === 'COMPLETED',
      transactionId: originalRequest.transactionId,
      paymentId: squareResponse.id,
      status: this.mapSquareStatus(squareResponse.status),
      amount: squareResponse.amount_money.amount / 100,
      fees: this.calculateFees(originalRequest.amount),
      netAmount: this.calculateNetAmount(originalRequest.amount),
      currency: squareResponse.amount_money.currency,
      paymentMethod: originalRequest.paymentMethod,
      timestamp: new Date(squareResponse.created_at),
      receipt,
      verificationCode: squareResponse.receipt_number
    };
  }

  private mapSquareStatus(squareStatus: string): 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'refunded' {
    switch (squareStatus.toUpperCase()) {
      case 'APPROVED':
      case 'COMPLETED':
        return 'completed';
      case 'PENDING':
        return 'pending';
      case 'CANCELED':
        return 'cancelled';
      case 'FAILED':
        return 'failed';
      default:
        return 'processing';
    }
  }

  private mapSquareRefundStatus(squareStatus: string): 'pending' | 'completed' | 'failed' | 'cancelled' {
    switch (squareStatus.toUpperCase()) {
      case 'PENDING':
        return 'pending';
      case 'COMPLETED':
        return 'completed';
      case 'FAILED':
        return 'failed';
      case 'CANCELED':
        return 'cancelled';
      default:
        return 'pending';
    }
  }

  private generateReceipt(squareResponse: SquareTransaction, originalRequest: PaymentRequest): Receipt {
    return {
      receiptId: squareResponse.id,
      transactionId: originalRequest.transactionId,
      merchantInfo: {
        name: 'Your Business',
        address: {
          street: '123 Main St',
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
      timestamp: new Date(squareResponse.created_at),
      digitalSignature: squareResponse.receipt_url
    };
  }

  private calculateFees(amount: number): number {
    // Square typical processing fee: 2.6% + $0.10
    return Math.round((amount * 0.026 + 0.10) * 100) / 100;
  }

  private calculateNetAmount(amount: number): number {
    return amount - this.calculateFees(amount);
  }

  private async handleOfflinePayment(paymentRequest: PaymentRequest): Promise<PaymentResponse> {
    // Store offline transaction for later processing
    await this.queueOfflineTransaction(paymentRequest);
    
    return {
      success: true,
      transactionId: paymentRequest.transactionId,
      paymentId: `offline_${Date.now()}`,
      status: 'pending',
      amount: paymentRequest.amount,
      fees: this.calculateFees(paymentRequest.amount),
      netAmount: this.calculateNetAmount(paymentRequest.amount),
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
      fees: 0, // Fees will be calculated when transaction is processed
      netAmount: paymentRequest.amount,
      currency: paymentRequest.currency,
      paymentMethod: paymentRequest.paymentMethod,
      timestamp: new Date(),
      error: this.createPaymentError('OFFLINE_MODE', 'Transaction queued for processing when online', null, false)
    };
  }

  private async getOriginalTransaction(transactionId: string): Promise<SquareTransaction | null> {
    try {
      const response = await this.apiClient.get(`/payments/${transactionId}`);
      return response.data.payment;
    } catch (error) {
      this.logger.warn(`Original transaction ${transactionId} not found`);
      return null;
    }
  }

  private checkRateLimits(transaction: Transaction): boolean {
    // Implement Square rate limiting checks
    return true;
  }

  private validateSquareLocation(transaction: Transaction): boolean {
    // Validate location for Square transactions
    return true;
  }

  private async handleCardInsertion(event: HardwareEvent): Promise<void> {
    this.logger.info('Card inserted - processing through Square');
    // Handle card insertion for Square
  }

  private async handlePaymentCompletion(event: HardwareEvent): Promise<void> {
    this.logger.info('Payment completed via Square hardware');
    // Handle payment completion
  }

  private async handleHardwareError(event: HardwareEvent): Promise<void> {
    this.logger.error('Square hardware error:', event);
    // Handle hardware errors
  }

  protected async validateCredentials(): Promise<void> {
    try {
      await this.apiClient.get('/merchants');
    } catch (error: any) {
      throw new Error(`Invalid Square credentials: ${error.message}`);
    }
  }

  protected async setupWebhooks(): Promise<void> {
    // Setup Square webhooks for real-time notifications
    this.logger.info('Setting up Square webhooks');
  }
}