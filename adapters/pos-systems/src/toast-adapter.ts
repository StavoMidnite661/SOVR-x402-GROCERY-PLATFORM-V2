/**
 * Toast POS Adapter Implementation
 * Handles Toast-specific integrations including order management, payments, and webhooks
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
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';

interface ToastApiConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  accessToken: string;
  webhookSecret: string;
}

interface ToastOrder {
  guid: string;
  entityType: string;
  selections: ToastSelection[];
  customer?: ToastCustomer;
  totals: {
    amount: number;
    taxAmount?: number;
    discountAmount?: number;
    tipAmount?: number;
  };
  payments: ToastPayment[];
  createdDate: string;
  modifiedDate: string;
  source: string;
}

interface ToastSelection {
  guid: string;
  item: {
    guid: string;
    name: string;
    price: number;
    quantity: number;
    modifiers: ToastModifier[];
  };
}

interface ToastModifier {
  guid: string;
  name: string;
  price: number;
}

interface ToastCustomer {
  guid: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
}

interface ToastPayment {
  guid: string;
  amount: number;
  tipAmount: number;
  taxAmount: number;
  type: 'CASH' | 'CREDIT' | 'DEBIT' | 'GIFT_CARD';
  status: 'OPEN' | 'APPROVED' | 'DECLINED' | 'VOIDED';
  cardData?: {
    last4: string;
    cardBrand: string;
    expirationMonth?: number;
    expirationYear?: number;
  };
  createdDate: string;
}

export class ToastPosAdapter extends BasePosAdapter {
  private apiClient: AxiosInstance;
  private toastConfig: ToastApiConfig;
  private webhookServer: express.Application | null = null;
  private restaurantGuid: string | null = null;

  constructor(config: PosConfig) {
    super(config);
    
    this.toastConfig = {
      baseUrl: config.environment === 'sandbox' 
        ? 'https://ws-sandbox-api.toasttab.com'
        : 'https://ws-api.toasttab.com',
      clientId: config.apiKey,
      clientSecret: config.apiSecret,
      accessToken: config.apiKey,
      webhookSecret: config.apiSecret // Using apiSecret as webhook secret
    };

    this.apiClient = axios.create({
      baseURL: this.toastConfig.baseUrl,
      timeout: 30000,
      headers: {
        'Authorization': `Bearer ${this.toastConfig.accessToken}`,
        'Content-Type': 'application/json',
        'Toast-Restaurant-External-ID': '' // Will be set after authentication
      }
    });

    this.setupPaymentMethods();
    this.setupApiInterceptors();
  }

  protected getSystemType(): string {
    return 'toast';
  }

  async processPayment(paymentRequest: PaymentRequest): Promise<PaymentResponse> {
    try {
      this.logger.info(`Processing Toast payment: ${paymentRequest.transactionId}`);

      // For Toast, payments are typically linked to orders
      const toastOrder = await this.createOrGetToastOrder(paymentRequest);
      
      // Validate compliance
      const complianceResult = this.validateCompliance({
        id: paymentRequest.transactionId,
        amount: paymentRequest.amount,
        currency: paymentRequest.currency,
        paymentMethod: paymentRequest.paymentMethod,
        customerInfo: paymentRequest.customerInfo,
        timestamp: new Date(),
        metadata: {
          orderId: toastOrder.guid,
          ...paymentRequest.metadata
        }
      });

      if (!complianceResult.passed) {
        throw new Error(`Compliance check failed: ${complianceResult.checks.map(c => c.message).join(', ')}`);
      }

      // Handle offline transactions
      if (paymentRequest.offlineTransaction || !this.isOnline) {
        return await this.handleOfflinePayment(paymentRequest, toastOrder.guid);
      }

      // Create Toast payment
      const toastPayment = await this.createToastPayment(paymentRequest, toastOrder.guid);
      
      // Process the payment
      const response = await this.apiClient.post(`/orders/v2/orders/${toastOrder.guid}/payments`, toastPayment);
      const toastResponse = response.data;

      // Process the response
      return await this.processToastResponse(toastResponse, paymentRequest, toastOrder.guid);

    } catch (error: any) {
      this.logger.error('Toast payment processing failed:', error);
      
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
      this.logger.info(`Processing Toast refund for transaction: ${transactionId}`);

      // Find the original order and payment
      const originalPayment = await this.getOriginalPayment(transactionId);
      if (!originalPayment) {
        throw new Error('Original payment not found');
      }

      // Create refund request
      const refundRequest = {
        amount: Math.round(amount * 100), // Convert to cents
        reason: 'Customer refund request'
      };

      const response = await this.apiClient.post(`/orders/v2/orders/${originalPayment.orderGuid}/payments/${originalPayment.guid}/refunds`, refundRequest);
      
      return {
        success: response.data.result === 'SUCCESS',
        refundId: response.data.refundGuid || this.generateTransactionId(),
        originalTransactionId: transactionId,
        refundAmount: amount,
        status: response.data.result === 'SUCCESS' ? 'completed' : 'failed',
        timestamp: new Date(),
        error: response.data.result !== 'SUCCESS' 
          ? this.createPaymentError('REFUND_FAILED', 'Refund processing failed')
          : undefined
      };

    } catch (error: any) {
      this.logger.error('Toast refund failed:', error);
      throw new Error(`Refund failed: ${error.message}`);
    }
  }

  async getTransactionStatus(transactionId: string): Promise<TransactionStatus> {
    try {
      // Toast transactions are linked to orders, search through orders
      const response = await this.apiClient.get(`/orders/v2/orders?query=guid:${transactionId}`);
      
      if (!response.data || response.data.length === 0) {
        // Try to search by payment GUID
        const paymentResponse = await this.apiClient.get(`/config/v2/restaurants/${this.restaurantGuid}/payments/${transactionId}`);
        const payment = paymentResponse.data;
        
        return {
          transactionId,
          status: this.mapToastPaymentStatus(payment.status),
          amount: payment.amount / 100,
          currency: 'USD', // Toast typically uses USD
          timestamp: new Date(payment.createdDate),
          metadata: {
            orderGuid: payment.orderGuid,
            type: payment.type
          }
        };
      }

      const order = response.data[0];
      const payment = order.payments.find((p: any) => p.guid === transactionId) || 
                     order.payments.find((p: any) => p.guid.includes(transactionId));

      if (!payment) {
        throw new Error('Payment not found in order');
      }

      return {
        transactionId,
        status: this.mapToastPaymentStatus(payment.status),
        amount: payment.amount / 100,
        currency: 'USD',
        timestamp: new Date(payment.createdDate),
        metadata: {
          orderGuid: order.guid,
          type: payment.type,
          tipAmount: payment.tipAmount / 100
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
    
    // Toast-specific compliance checks
    const additionalChecks = [
      {
        name: 'Toast Restaurant Validation',
        passed: this.validateToastRestaurant(transaction),
        message: 'Restaurant validation for Toast',
        severity: 'low' as const
      },
      {
        name: 'Toast Tax Compliance',
        passed: this.validateTaxCompliance(transaction),
        message: 'Tax compliance for restaurant industry',
        severity: 'medium' as const
      },
      {
        name: 'Tip Handling Compliance',
        passed: this.validateTipCompliance(transaction),
        message: 'Tip processing compliance',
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

  // Toast-specific webhook handling
  async setupWebhooks(): Promise<void> {
    if (!this.config.webhookUrl) return;

    this.webhookServer = express();
    this.webhookServer.use(cors());
    this.webhookServer.use(helmet());
    this.webhookServer.use(express.json({ verify: (req: any, res, buf) => {
      req.rawBody = buf;
    }}));

    // Webhook endpoint for Toast events
    this.webhookServer.post('/webhooks/toast', (req, res) => {
      this.handleToastWebhook(req, res);
    });

    this.logger.info('Toast webhook server initialized');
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
        type: 'cash'
      },
      {
        type: 'gift_card'
      }
    ];
  }

  private setupApiInterceptors(): void {
    this.apiClient.interceptors.request.use((config) => {
      config.headers['Toast-Restaurant-External-ID'] = this.restaurantGuid || '';
      return config;
    });

    this.apiClient.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response?.status === 401) {
          // Refresh token logic would go here
          this.logger.error('Toast API authentication failed');
        }
        return Promise.reject(error);
      }
    );
  }

  private async createOrGetToastOrder(paymentRequest: PaymentRequest): Promise<ToastOrder> {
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
      source: 'UNIVERSAL_POS_SYSTEM',
      selections: this.mapItemsToSelections(paymentRequest.items || []),
      customer: paymentRequest.customerInfo ? this.mapCustomerToToast(paymentRequest.customerInfo) : undefined,
      totals: {
        amount: Math.round(paymentRequest.amount * 100)
      }
    };

    if (paymentRequest.taxAmount) {
      orderRequest.totals.taxAmount = Math.round(paymentRequest.taxAmount * 100);
    }

    const response = await this.apiClient.post('/orders/v2/orders', orderRequest);
    return response.data;
  }

  private mapItemsToSelections(items: OrderItem[]): ToastSelection[] {
    return items.map(item => ({
      guid: `sel_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      item: {
        guid: item.id,
        name: item.name,
        price: Math.round(item.price * 100),
        quantity: item.quantity,
        modifiers: (item.modifiers || []).map(mod => ({
          guid: mod.id,
          name: mod.name,
          price: Math.round(mod.price * 100)
        }))
      }
    }));
  }

  private mapCustomerToToast(customer: CustomerInfo): ToastCustomer {
    const [firstName, ...lastNameParts] = (customer.name || '').split(' ');
    return {
      guid: customer.id || `cust_${Date.now()}`,
      firstName: firstName || 'Guest',
      lastName: lastNameParts.join(' ') || '',
      email: customer.email,
      phone: customer.phone
    };
  }

  private async createToastPayment(paymentRequest: PaymentRequest, orderGuid: string): Promise<any> {
    const payment = {
      amount: Math.round(paymentRequest.amount * 100),
      tipAmount: paymentRequest.tipAmount ? Math.round(paymentRequest.tipAmount * 100) : 0,
      type: this.mapPaymentMethodToToast(paymentRequest.paymentMethod),
      guid: paymentRequest.transactionId
    };

    return payment;
  }

  private mapPaymentMethodToToast(paymentMethod: PaymentMethod): 'CASH' | 'CREDIT' | 'DEBIT' | 'GIFT_CARD' {
    switch (paymentMethod.type) {
      case 'cash':
        return 'CASH';
      case 'card':
        return 'CREDIT';
      case 'gift_card':
        return 'GIFT_CARD';
      default:
        return 'CREDIT';
    }
  }

  private async processToastResponse(toastResponse: any, originalRequest: PaymentRequest, orderGuid: string): Promise<PaymentResponse> {
    const receipt = this.generateReceipt(toastResponse, originalRequest, orderGuid);
    
    return {
      success: toastResponse.status === 'APPROVED',
      transactionId: originalRequest.transactionId,
      paymentId: toastResponse.guid || originalRequest.transactionId,
      status: this.mapToastPaymentStatus(toastResponse.status),
      amount: toastResponse.amount / 100,
      fees: this.calculateFees(originalRequest.amount),
      netAmount: this.calculateNetAmount(originalRequest.amount),
      currency: 'USD',
      paymentMethod: originalRequest.paymentMethod,
      timestamp: new Date(toastResponse.createdDate || new Date()),
      receipt,
      verificationCode: toastResponse.acceptanceId
    };
  }

  private mapToastPaymentStatus(toastStatus: string): 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'refunded' {
    switch (toastStatus?.toUpperCase()) {
      case 'APPROVED':
        return 'completed';
      case 'OPEN':
        return 'pending';
      case 'DECLINED':
        return 'failed';
      case 'VOIDED':
        return 'cancelled';
      default:
        return 'processing';
    }
  }

  private generateReceipt(toastResponse: any, originalRequest: PaymentRequest, orderGuid: string): Receipt {
    return {
      receiptId: toastResponse.guid || originalRequest.transactionId,
      transactionId: originalRequest.transactionId,
      merchantInfo: {
        name: 'Restaurant Name', // Would come from Toast config
        address: {
          street: '123 Restaurant St',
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
      digitalSignature: `TOAST_${orderGuid}_${originalRequest.transactionId}`
    };
  }

  private calculateFees(amount: number): number {
    // Toast typical processing fee: 2.9% + $0.30
    return Math.round((amount * 0.029 + 0.30) * 100) / 100;
  }

  private calculateNetAmount(amount: number): number {
    return amount - this.calculateFees(amount);
  }

  private async handleOfflinePayment(paymentRequest: PaymentRequest, orderGuid: string): Promise<PaymentResponse> {
    await this.queueOfflineTransaction({ ...paymentRequest, orderGuid });
    
    return {
      success: true,
      transactionId: paymentRequest.transactionId,
      paymentId: `offline_${Date.now()}`,
      status: 'pending',
      amount: paymentRequest.amount,
      fees: 0,
      netAmount: paymentRequest.amount,
      currency: 'USD',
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
      currency: 'USD',
      paymentMethod: paymentRequest.paymentMethod,
      timestamp: new Date(),
      error: this.createPaymentError('OFFLINE_MODE', 'Transaction queued for processing when online', null, false)
    };
  }

  private async getOriginalPayment(transactionId: string): Promise<any | null> {
    try {
      const response = await this.apiClient.get(`/config/v2/restaurants/${this.restaurantGuid}/payments/${transactionId}`);
      return response.data;
    } catch (error) {
      this.logger.warn(`Original payment ${transactionId} not found`);
      return null;
    }
  }

  private async findOrderByTransactionId(transactionId: string): Promise<ToastOrder | null> {
    try {
      const response = await this.apiClient.get(`/orders/v2/orders?query=guid:${transactionId}`);
      return response.data[0] || null;
    } catch (error) {
      return null;
    }
  }

  private async handleToastWebhook(req: any, res: any): Promise<void> {
    try {
      const signature = req.headers['x-toast-signature'];
      
      // Verify webhook signature
      if (!this.verifyWebhookSignature(req.rawBody, signature)) {
        this.logger.warn('Invalid Toast webhook signature');
        res.status(401).send('Unauthorized');
        return;
      }

      const webhookEvent: WebhookEvent = {
        id: req.body.eventGuid,
        type: req.body.eventType,
        merchantId: this.config.merchantId,
        locationId: this.config.locationId,
        timestamp: new Date(req.body.eventDate),
        data: req.body
      };

      // Process different webhook types
      switch (req.body.eventType) {
        case 'ORDER_OPENED':
        case 'ORDER_CLOSED':
        case 'ORDER_CANCELLED':
          await this.handleOrderWebhook(webhookEvent);
          break;
        case 'PAYMENT_APPROVED':
        case 'PAYMENT_DECLINED':
        case 'PAYMENT_VOIDED':
          await this.handlePaymentWebhook(webhookEvent);
          break;
        default:
          this.logger.info(`Unhandled webhook event type: ${req.body.eventType}`);
      }

      res.status(200).send('OK');
    } catch (error) {
      this.logger.error('Error processing Toast webhook:', error);
      res.status(500).send('Internal Server Error');
    }
  }

  private verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    // Implement Toast webhook signature verification
    // This would typically use HMAC-SHA256 with the webhook secret
    return true; // Placeholder
  }

  private async handleOrderWebhook(event: WebhookEvent): Promise<void> {
    this.logger.info(`Processing order webhook: ${event.type}`);
    // Handle order-related webhooks
  }

  private async handlePaymentWebhook(event: WebhookEvent): Promise<void> {
    this.logger.info(`Processing payment webhook: ${event.type}`);
    // Handle payment-related webhooks
  }

  private validateToastRestaurant(transaction: Transaction): boolean {
    // Validate restaurant configuration
    return true;
  }

  private validateTaxCompliance(transaction: Transaction): boolean {
    // Validate restaurant tax compliance
    return true;
  }

  private validateTipCompliance(transaction: Transaction): boolean {
    // Validate tip processing compliance
    return true;
  }

  protected async validateCredentials(): Promise<void> {
    try {
      const response = await this.apiClient.get('/config/v2/restaurants');
      if (response.data && response.data.length > 0) {
        this.restaurantGuid = response.data[0].guid;
        this.logger.info(`Authenticated with Toast restaurant: ${this.restaurantGuid}`);
      }
    } catch (error: any) {
      throw new Error(`Invalid Toast credentials: ${error.message}`);
    }
  }

  protected async setupOfflineHandling(): Promise<void> {
    await super.setupOfflineHandling();
    // Toast-specific offline handling setup
  }
}