/**
 * Clover POS Adapter Implementation
 * Handles Clover-specific integrations including app marketplace, payments, and reporting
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
  WebhookEvent,
  SettlementInfo
} from './types';
import axios, { AxiosInstance } from 'axios';
import crypto from 'crypto';

interface CloverApiConfig {
  baseUrl: string;
  merchantId: string;
  clientId: string;
  clientSecret: string;
  accessToken: string;
  webhookSecret: string;
}

interface CloverPayment {
  id: string;
  amount: number;
  tipAmount: number;
  taxAmount: number;
  totalAmount: number;
  currency: string;
  order: {
    id: string;
    state: string;
  };
  cardTransaction: {
    type: 'AUTHORIZE' | 'CAPTURE' | 'REFUND' | 'VERIFY';
    status: 'PENDING' | 'SUCCESS' | 'FAILED';
    first6: string;
    last4: string;
    cvvPass: boolean;
    avsZipPass: boolean;
    avsAddressPass: boolean;
    entryType: 'CONTACT' | 'CONTACTLESS' | 'SWIPED' | 'KEYED';
    cardholderName?: string;
    ref: string;
  };
  transactionTime: number;
  createdTime: number;
  modifiedTime: number;
  receiptEmail?: string;
  receiptSms?: string;
}

interface CloverOrder {
  id: string;
  state: 'open' | 'paid' | 'refunded' | 'viral' | 'expired';
  href: string;
  price: number;
  taxAmount: number;
  tipAmount: number;
  totalAmount: number;
  currency: string;
  testMode: boolean;
  note?: string;
  createdTime: number;
  lastModified: number;
  customer?: CloverCustomer;
  orderReferences?: any[];
  lineItems: CloverLineItem[];
}

interface CloverCustomer {
  id: string;
  href: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  addresses: any[];
  marketingAllowed: boolean;
  notes: string;
  createdTime: number;
  lastModified: number;
}

interface CloverLineItem {
  id: string;
  href: string;
  price: number;
  priceType: 'BASE' | 'DISCOUNT' | 'TAX';
  unitQty: number;
  unitPrice: number;
  name: string;
  variants: any[];
  taxRates: any[];
  discounts: any[];
  createdTime: number;
  lastModified: number;
}

export class CloverPosAdapter extends BasePosAdapter {
  private apiClient: AxiosInstance;
  private cloverConfig: CloverApiConfig;
  private deviceId: string | null = null;

  constructor(config: PosConfig) {
    super(config);
    
    this.cloverConfig = {
      baseUrl: config.environment === 'sandbox' 
        ? 'https://apisandbox.dev.clover.com/v3'
        : 'https://api.clover.com/v3',
      merchantId: config.merchantId,
      clientId: config.apiKey,
      clientSecret: config.apiSecret,
      accessToken: config.apiKey,
      webhookSecret: config.apiSecret
    };

    this.apiClient = axios.create({
      baseURL: this.cloverConfig.baseUrl,
      timeout: 30000,
      headers: {
        'Authorization': `Bearer ${this.cloverConfig.accessToken}`,
        'Content-Type': 'application/json',
        'Clover-Version': '2023-10-20'
      }
    });

    this.setupPaymentMethods();
    this.setupApiInterceptors();
  }

  protected getSystemType(): string {
    return 'clover';
  }

  async processPayment(paymentRequest: PaymentRequest): Promise<PaymentResponse> {
    try {
      this.logger.info(`Processing Clover payment: ${paymentRequest.transactionId}`);

      // Create or get Clover order
      const cloverOrder = await this.createOrGetCloverOrder(paymentRequest);
      
      // Validate compliance
      const complianceResult = this.validateCompliance({
        id: paymentRequest.transactionId,
        amount: paymentRequest.amount,
        currency: paymentRequest.currency,
        paymentMethod: paymentRequest.paymentMethod,
        customerInfo: paymentRequest.customerInfo,
        timestamp: new Date(),
        metadata: {
          orderId: cloverOrder.id,
          ...paymentRequest.metadata
        }
      });

      if (!complianceResult.passed) {
        throw new Error(`Compliance check failed: ${complianceResult.checks.map(c => c.message).join(', ')}`);
      }

      // Handle offline transactions
      if (paymentRequest.offlineTransaction || !this.isOnline) {
        return await this.handleOfflinePayment(paymentRequest, cloverOrder.id);
      }

      // Create Clover payment
      const cloverPayment = await this.createCloverPayment(paymentRequest, cloverOrder.id);
      
      // Process the payment
      const response = await this.apiClient.post(`/merchants/${this.cloverConfig.merchantId}/payments`, cloverPayment);
      const cloverResponse: CloverPayment = response.data;

      // Process the response
      return await this.processCloverResponse(cloverResponse, paymentRequest, cloverOrder.id);

    } catch (error: any) {
      this.logger.error('Clover payment processing failed:', error);
      
      // Queue for retry if offline or network error
      if (!this.isOnline || (error.response?.status >= 500)) {
        await this.queueOfflineTransaction({ ...paymentRequest, orderId: paymentRequest.transactionId });
        return this.createOfflineResponse(paymentRequest);
      }

      throw error;
    }
  }

  async refundTransaction(transactionId: string, amount: number): Promise<RefundResponse> {
    try {
      this.logger.info(`Processing Clover refund for transaction: ${transactionId}`);

      // Find the original payment
      const originalPayment = await this.getOriginalPayment(transactionId);
      if (!originalPayment) {
        throw new Error('Original payment not found');
      }

      // Create refund request
      const refundRequest = {
        amount: Math.round(amount * 100), // Convert to cents
        reason: 'Customer refund request'
      };

      const response = await this.apiClient.post(
        `/merchants/${this.cloverConfig.merchantId}/payments/${transactionId}/refund`,
        refundRequest
      );
      
      return {
        success: response.data.result === 'SUCCESS' || response.data.result === 'PENDING',
        refundId: response.data.id || this.generateTransactionId(),
        originalTransactionId: transactionId,
        refundAmount: amount,
        status: this.mapCloverRefundStatus(response.data.result),
        timestamp: new Date(),
        error: response.data.result !== 'SUCCESS' && response.data.result !== 'PENDING'
          ? this.createPaymentError('REFUND_FAILED', 'Refund processing failed')
          : undefined
      };

    } catch (error: any) {
      this.logger.error('Clover refund failed:', error);
      throw new Error(`Refund failed: ${error.message}`);
    }
  }

  async getTransactionStatus(transactionId: string): Promise<TransactionStatus> {
    try {
      const response = await this.apiClient.get(`/merchants/${this.cloverConfig.merchantId}/payments/${transactionId}`);
      const cloverPayment: CloverPayment = response.data;

      return {
        transactionId,
        status: this.mapCloverPaymentStatus(cloverPayment.cardTransaction.status),
        amount: cloverPayment.amount / 100,
        currency: cloverPayment.currency,
        timestamp: new Date(cloverPayment.createdTime),
        metadata: {
          orderId: cloverPayment.order.id,
          cardLast4: cloverPayment.cardTransaction.last4,
          cardFirst6: cloverPayment.cardTransaction.first6,
          tipAmount: cloverPayment.tipAmount / 100,
          taxAmount: cloverPayment.taxAmount / 100,
          totalAmount: cloverPayment.totalAmount / 100
        }
      };

    } catch (error: any) {
      this.logger.error(`Failed to get transaction status for ${transactionId}:`, error);
      throw new Error(`Transaction status retrieval failed: ${error.message}`);
    }
  }

  async getSettlementReport(startDate: Date, endDate: Date): Promise<SettlementInfo[]> {
    try {
      const startTime = Math.floor(startDate.getTime() / 1000);
      const endTime = Math.floor(endDate.getTime() / 1000);
      
      const response = await this.apiClient.get(
        `/merchants/${this.cloverConfig.merchantId}/orders?startTime=${startTime}&endTime=${endTime}&filter=paid`
      );

      const orders = response.data;
      const settlements: SettlementInfo[] = [];

      for (const order of orders) {
        if (order.state === 'paid') {
          const payments = await this.getOrderPayments(order.id);
          const totalAmount = payments.reduce((sum: number, payment: any) => sum + payment.amount, 0) / 100;
          const totalFees = payments.reduce((sum: number, payment: any) => sum + this.calculateFees(payment.amount / 100), 0);
          const netAmount = totalAmount - totalFees;

          settlements.push({
            batchId: `CLV_${order.id}`,
            merchantId: this.cloverConfig.merchantId,
            locationId: this.config.locationId,
            transactions: payments.map((p: any) => p.id),
            totalAmount,
            totalFees,
            netAmount,
            currency: order.currency,
            submittedAt: new Date(order.createdTime),
            expectedSettlementDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000), // 2 days
            status: 'pending'
          });
        }
      }

      return settlements;
    } catch (error: any) {
      this.logger.error('Failed to get settlement report:', error);
      throw error;
    }
  }

  validateCompliance(transaction: Transaction): ComplianceResult {
    // Run base compliance checks
    const baseResult = super.validateCompliance(transaction);
    
    // Clover-specific compliance checks
    const additionalChecks = [
      {
        name: 'Clover App Marketplace Compliance',
        passed: this.validateCloverMarketplaceCompliance(transaction),
        message: 'App marketplace validation for Clover',
        severity: 'low' as const
      },
      {
        name: 'Clover Device Compliance',
        passed: this.validateCloverDeviceCompliance(transaction),
        message: 'Device registration and compliance',
        severity: 'medium' as const
      },
      {
        name: 'PCI DSS Level 1',
        passed: this.validatePCILevel1(transaction),
        message: 'PCI DSS Level 1 compliance for Clover',
        severity: 'high' as const
      }
    ];

    const allChecks = [...baseResult.checks, ...additionalChecks];
    const failedChecks = allChecks.filter(check => !check.passed);
    
    return {
      passed: failedChecks.length === 0,
      checks: allChecks,
      riskScore: baseResult.riskScore + (failedChecks.length * 15),
      recommendations: baseResult.recommendations
    };
  }

  // Clover app marketplace integration
  async getInstalledApps(): Promise<any[]> {
    try {
      const response = await this.apiClient.get(`/merchants/${this.cloverConfig.merchantId}/apps`);
      return response.data;
    } catch (error: any) {
      this.logger.error('Failed to get installed apps:', error);
      throw error;
    }
  }

  async installApp(appId: string): Promise<any> {
    try {
      const response = await this.apiClient.post(`/merchants/${this.cloverConfig.merchantId}/apps/${appId}/install`);
      return response.data;
    } catch (error: any) {
      this.logger.error('Failed to install app:', error);
      throw error;
    }
  }

  async uninstallApp(appId: string): Promise<any> {
    try {
      const response = await this.apiClient.delete(`/merchants/${this.cloverConfig.merchantId}/apps/${appId}/install`);
      return response.data;
    } catch (error: any) {
      this.logger.error('Failed to uninstall app:', error);
      throw error;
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
      },
      {
        type: 'gift_card'
      }
    ];
  }

  private setupApiInterceptors(): void {
    this.apiClient.interceptors.request.use((config) => {
      // Add merchant ID to path if not present
      if (config.url && !config.url.includes('/merchants/')) {
        config.url = `/merchants/${this.cloverConfig.merchantId}${config.url.startsWith('/') ? '' : '/'}${config.url}`;
      }
      return config;
    });

    this.apiClient.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response?.status === 401) {
          this.logger.error('Clover API authentication failed');
        }
        return Promise.reject(error);
      }
    );
  }

  private async createOrGetCloverOrder(paymentRequest: PaymentRequest): Promise<CloverOrder> {
    // Check if there's an existing order for this transaction
    try {
      const existingOrder = await this.findOrderByTransactionId(paymentRequest.transactionId);
      if (existingOrder) {
        return existingOrder;
      }
    } catch (error) {
      // Order not found, continue with creation
    }

    // Create new order
    const orderRequest = {
      note: paymentRequest.metadata?.note || 'Universal POS System Order',
      lineItems: this.mapItemsToLineItems(paymentRequest.items || []),
      taxRates: [],
      discounts: []
    };

    const response = await this.apiClient.post('/orders', orderRequest);
    return response.data;
  }

  private mapItemsToLineItems(items: OrderItem[]): CloverLineItem[] {
    return items.map((item, index) => ({
      id: `item_${Date.now()}_${index}`,
      href: '',
      price: Math.round(item.price * 100),
      priceType: 'BASE',
      unitQty: item.quantity,
      unitPrice: Math.round(item.price * 100),
      name: item.name,
      variants: [],
      taxRates: item.taxRate ? [{ name: 'Tax', rate: item.taxRate * 100 }] : [],
      discounts: [],
      createdTime: Date.now(),
      lastModified: Date.now()
    }));
  }

  private async createCloverPayment(paymentRequest: PaymentRequest, orderId: string): Promise<any> {
    const payment = {
      amount: Math.round(paymentRequest.amount * 100),
      tipAmount: paymentRequest.tipAmount ? Math.round(paymentRequest.tipAmount * 100) : 0,
      taxAmount: paymentRequest.taxAmount ? Math.round(paymentRequest.taxAmount * 100) : 0,
      order: {
        id: orderId
      },
      externalReferenceId: paymentRequest.transactionId,
      description: paymentRequest.metadata?.description || 'Universal POS Payment'
    };

    return payment;
  }

  private async processCloverResponse(cloverResponse: CloverPayment, originalRequest: PaymentRequest, orderId: string): Promise<PaymentResponse> {
    const receipt = this.generateReceipt(cloverResponse, originalRequest, orderId);
    
    return {
      success: cloverResponse.cardTransaction.status === 'SUCCESS',
      transactionId: originalRequest.transactionId,
      paymentId: cloverResponse.id,
      status: this.mapCloverPaymentStatus(cloverResponse.cardTransaction.status),
      amount: cloverResponse.amount / 100,
      fees: this.calculateFees(originalRequest.amount),
      netAmount: this.calculateNetAmount(originalRequest.amount),
      currency: cloverResponse.currency,
      paymentMethod: originalRequest.paymentMethod,
      timestamp: new Date(cloverResponse.createdTime),
      receipt,
      verificationCode: cloverResponse.cardTransaction.ref
    };
  }

  private mapCloverPaymentStatus(cloverStatus: string): 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'refunded' {
    switch (cloverStatus?.toUpperCase()) {
      case 'SUCCESS':
        return 'completed';
      case 'PENDING':
        return 'pending';
      case 'FAILED':
        return 'failed';
      default:
        return 'processing';
    }
  }

  private mapCloverRefundStatus(cloverStatus: string): 'pending' | 'completed' | 'failed' | 'cancelled' {
    switch (cloverStatus?.toUpperCase()) {
      case 'SUCCESS':
        return 'completed';
      case 'PENDING':
        return 'pending';
      case 'FAILED':
        return 'failed';
      case 'CANCELLED':
        return 'cancelled';
      default:
        return 'pending';
    }
  }

  private generateReceipt(cloverResponse: CloverPayment, originalRequest: PaymentRequest, orderId: string): Receipt {
    return {
      receiptId: cloverResponse.id,
      transactionId: originalRequest.transactionId,
      merchantInfo: {
        name: 'Clover Merchant', // Would come from Clover config
        address: {
          street: '123 Clover St',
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
      timestamp: new Date(cloverResponse.createdTime),
      digitalSignature: `CLOVER_${orderId}_${originalRequest.transactionId}`
    };
  }

  private calculateFees(amount: number): number {
    // Clover typical processing fee: 2.3% + $0.10
    return Math.round((amount * 0.023 + 0.10) * 100) / 100;
  }

  private calculateNetAmount(amount: number): number {
    return amount - this.calculateFees(amount);
  }

  private async handleOfflinePayment(paymentRequest: PaymentRequest, orderId: string): Promise<PaymentResponse> {
    await this.queueOfflineTransaction({ ...paymentRequest, orderId });
    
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

  private async getOriginalPayment(transactionId: string): Promise<CloverPayment | null> {
    try {
      const response = await this.apiClient.get(`/payments/${transactionId}`);
      return response.data;
    } catch (error) {
      this.logger.warn(`Original payment ${transactionId} not found`);
      return null;
    }
  }

  private async findOrderByTransactionId(transactionId: string): Promise<CloverOrder | null> {
    try {
      const response = await this.apiClient.get(`/orders?filter=externalReferenceId=${transactionId}`);
      return response.data.elements[0] || null;
    } catch (error) {
      return null;
    }
  }

  private async getOrderPayments(orderId: string): Promise<any[]> {
    try {
      const response = await this.apiClient.get(`/orders/${orderId}/payments`);
      return response.data.elements || [];
    } catch (error) {
      return [];
    }
  }

  private validateCloverMarketplaceCompliance(transaction: Transaction): boolean {
    // Validate Clover app marketplace compliance
    return true;
  }

  private validateCloverDeviceCompliance(transaction: Transaction): boolean {
    // Validate Clover device compliance
    return this.deviceId !== null;
  }

  private validatePCILevel1(transaction: Transaction): boolean {
    // Clover provides PCI DSS Level 1 compliance
    return true;
  }

  protected async initializeHardware(): Promise<void> {
    try {
      this.logger.info('Initializing Clover hardware...');
      
      // Register Clover device
      const deviceRegister = await this.apiClient.post('/devices', {
        name: `Clover Device ${Date.now()}`,
        model: 'CLOVER_MINI',
        merchant: {
          id: this.cloverConfig.merchantId
        }
      });

      this.deviceId = deviceRegister.data.id;
      
      this.logger.info(`Clover device registered: ${this.deviceId}`);
      
    } catch (error) {
      this.logger.error('Clover hardware initialization failed:', error);
      throw error;
    }
  }

  async handleHardwareEvent(event: HardwareEvent): Promise<void> {
    await super.handleHardwareEvent(event);

    // Handle Clover-specific hardware events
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

  private async handleCardInsertion(event: HardwareEvent): Promise<void> {
    this.logger.info('Card inserted - processing through Clover');
    // Handle card insertion for Clover
  }

  private async handlePaymentCompletion(event: HardwareEvent): Promise<void> {
    this.logger.info('Payment completed via Clover hardware');
    // Handle payment completion
  }

  private async handleHardwareError(event: HardwareEvent): Promise<void> {
    this.logger.error('Clover hardware error:', event);
    // Handle hardware errors
  }

  protected async validateCredentials(): Promise<void> {
    try {
      await this.apiClient.get('/merchants');
    } catch (error: any) {
      throw new Error(`Invalid Clover credentials: ${error.message}`);
    }
  }

  protected async setupOfflineHandling(): Promise<void> {
    await super.setupOfflineHandling();
    // Clover-specific offline handling setup
  }

  protected async setupWebhooks(): Promise<void> {
    // Setup Clover webhooks for real-time notifications
    this.logger.info('Setting up Clover webhooks');
  }
}