/**
 * Base Payment Gateway Interface
 * All payment gateway adapters must implement these methods
 */

import {
  BasePaymentRequest,
  PaymentResponse,
  RefundRequest,
  RefundResponse,
  BalanceInfo,
  SettlementInfo,
  ChargebackInfo,
  WebhookEvent,
  OAuthCredentials,
  AccountInfo,
  MultiCurrencyConfig,
  PCIComplianceData,
  GatewayConfig
} from '../types';

export interface IPaymentGateway {
  // Core Configuration
  readonly name: string;
  readonly version: string;
  readonly config: GatewayConfig;

  // OAuth and Authentication
  getOAuthUrl(scopes?: string[]): Promise<string>;
  handleOAuthCallback(code: string): Promise<OAuthCredentials>;
  refreshCredentials(refreshToken: string): Promise<OAuthCredentials>;
  validateCredentials(): Promise<boolean>;

  // Account Management
  getAccountInfo(): Promise<AccountInfo>;
  updateAccountInfo(data: Partial<AccountInfo>): Promise<AccountInfo>;
  getAccountBalance(currency?: string): Promise<BalanceInfo[]>;
  verifyAccountStatus(): Promise<{ valid: boolean; issues: string[] }>;

  // Payment Processing
  processPayment(request: BasePaymentRequest): Promise<PaymentResponse>;
  getPaymentStatus(paymentId: string): Promise<PaymentResponse>;
  cancelPayment(paymentId: string): Promise<{ cancelled: boolean }>;
  retryPayment(paymentId: string): Promise<PaymentResponse>;

  // Refund and Chargeback Management
  processRefund(request: RefundRequest): Promise<RefundResponse>;
  getRefundStatus(refundId: string): Promise<RefundResponse>;
  getChargebacks(filters?: any): Promise<ChargebackInfo[]>;
  getChargebackDetails(chargebackId: string): Promise<ChargebackInfo>;
  respondToChargeback(chargebackId: string, evidence: string): Promise<{ submitted: boolean }>;

  // Webhooks
  handleWebhook(payload: any, signature: string): Promise<WebhookEvent[]>;
  validateWebhookSignature(payload: string, signature: string): boolean;
  processWebhookEvent(event: WebhookEvent): Promise<void>;
  replayWebhookEvent(eventId: string): Promise<void>;

  // Settlement
  getSettlements(filters?: any): Promise<SettlementInfo[]>;
  getSettlementDetails(settlementId: string): Promise<SettlementInfo>;
  requestManualSettlement(amount: number, currency: string): Promise<SettlementInfo>;
  integrateWithSettlementEngine(settlementData: SettlementInfo): Promise<void>;

  // Multi-currency Support
  getSupportedCurrencies(): Promise<string[]>;
  getExchangeRates(baseCurrency?: string): Promise<MultiCurrencyConfig>;
  validateCurrency(currency: string): Promise<boolean>;
  convertAmount(amount: number, from: string, to: string): Promise<number>;

  // Compliance and Security
  getPCIComplianceData(): Promise<PCIComplianceData>;
  validateCompliance(): Promise<{ compliant: boolean; issues: string[] }>;
  tokenizeSensitiveData(data: any): Promise<string>;
  decryptSensitiveData(token: string): Promise<any>;
  auditLog(action: string, data: any): Promise<void>;

  // Health and Monitoring
  healthCheck(): Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; latency?: number; error?: string }>;
  getMetrics(): Promise<any>;
  resetMetrics(): Promise<void>;

  // Utility Methods
  validateRequest(request: any): Promise<{ valid: boolean; errors: string[] }>;
  generateIdempotencyKey(): string;
  formatAmount(amount: number, currency: string): string;
  parseAmount(amountString: string, currency: string): number;
}

export abstract class BasePaymentGateway implements IPaymentGateway {
  public readonly name: string;
  public readonly version: string;
  public readonly config: GatewayConfig;

  protected constructor(name: string, version: string, config: GatewayConfig) {
    this.name = name;
    this.version = version;
    this.config = config;
  }

  // Abstract methods - must be implemented by subclasses
  abstract getOAuthUrl(scopes?: string[]): Promise<string>;
  abstract handleOAuthCallback(code: string): Promise<OAuthCredentials>;
  abstract refreshCredentials(refreshToken: string): Promise<OAuthCredentials>;
  abstract validateCredentials(): Promise<boolean>;
  abstract getAccountInfo(): Promise<AccountInfo>;
  abstract updateAccountInfo(data: Partial<AccountInfo>): Promise<AccountInfo>;
  abstract getAccountBalance(currency?: string): Promise<BalanceInfo[]>;
  abstract verifyAccountStatus(): Promise<{ valid: boolean; issues: string[] }>;
  abstract processPayment(request: BasePaymentRequest): Promise<PaymentResponse>;
  abstract getPaymentStatus(paymentId: string): Promise<PaymentResponse>;
  abstract cancelPayment(paymentId: string): Promise<{ cancelled: boolean }>;
  abstract retryPayment(paymentId: string): Promise<PaymentResponse>;
  abstract processRefund(request: RefundRequest): Promise<RefundResponse>;
  abstract getRefundStatus(refundId: string): Promise<RefundResponse>;
  abstract getChargebacks(filters?: any): Promise<ChargebackInfo[]>;
  abstract getChargebackDetails(chargebackId: string): Promise<ChargebackInfo>;
  abstract respondToChargeback(chargebackId: string, evidence: string): Promise<{ submitted: boolean }>;
  abstract handleWebhook(payload: any, signature: string): Promise<WebhookEvent[]>;
  abstract validateWebhookSignature(payload: string, signature: string): boolean;
  abstract processWebhookEvent(event: WebhookEvent): Promise<void>;
  abstract replayWebhookEvent(eventId: string): Promise<void>;
  abstract getSettlements(filters?: any): Promise<SettlementInfo[]>;
  abstract getSettlementDetails(settlementId: string): Promise<SettlementInfo>;
  abstract requestManualSettlement(amount: number, currency: string): Promise<SettlementInfo>;
  abstract integrateWithSettlementEngine(settlementData: SettlementInfo): Promise<void>;
  abstract getSupportedCurrencies(): Promise<string[]>;
  abstract getExchangeRates(baseCurrency?: string): Promise<MultiCurrencyConfig>;
  abstract validateCurrency(currency: string): Promise<boolean>;
  abstract convertAmount(amount: number, from: string, to: string): Promise<number>;
  abstract getPCIComplianceData(): Promise<PCIComplianceData>;
  abstract validateCompliance(): Promise<{ compliant: boolean; issues: string[] }>;
  abstract tokenizeSensitiveData(data: any): Promise<string>;
  abstract decryptSensitiveData(token: string): Promise<any>;
  abstract auditLog(action: string, data: any): Promise<void>;
  abstract healthCheck(): Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; latency?: number; error?: string }>;
  abstract getMetrics(): Promise<any>;
  abstract resetMetrics(): Promise<void>;

  // Default implementations for utility methods
  async validateRequest(request: any): Promise<{ valid: boolean; errors: string[] }> {
    const errors: string[] = [];
    
    if (!request) {
      errors.push('Request is required');
      return { valid: false, errors };
    }

    if (typeof request.amount !== 'number' || request.amount <= 0) {
      errors.push('Amount must be a positive number');
    }

    if (!request.currency || typeof request.currency !== 'string') {
      errors.push('Currency is required and must be a string');
    }

    if (!request.orderId || typeof request.orderId !== 'string') {
      errors.push('Order ID is required and must be a string');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  generateIdempotencyKey(): string {
    return `${this.name}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  formatAmount(amount: number, currency: string): string {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase()
    }).format(amount / 100); // Assuming amount is in cents
  }

  parseAmount(amountString: string, currency: string): number {
    // Remove currency symbols and parse
    const cleanString = amountString.replace(/[^\d.-]/g, '');
    const amount = parseFloat(cleanString);
    return Math.round(amount * 100); // Convert to cents
  }

  // Common webhook processing logic
  protected async processCommonWebhookEvents(event: any): Promise<boolean> {
    // Common webhook event processing logic that can be shared
    switch (event.type) {
      case 'account.updated':
        await this.auditLog('account.updated', event.data);
        return true;
      case 'payment.succeeded':
        await this.auditLog('payment.succeeded', event.data);
        return true;
      case 'payment.failed':
        await this.auditLog('payment.failed', event.data);
        return true;
      default:
        return false;
    }
  }
}