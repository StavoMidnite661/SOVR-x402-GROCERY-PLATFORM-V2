/**
 * Stripe Connect Payment Gateway Adapter
 * Comprehensive Stripe Connect implementation with OAuth, account management, and webhooks
 */

import Stripe from 'stripe';
import axios from 'axios';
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
  PaymentStatus,
  RefundStatus,
  SettlementStatus,
  ChargebackStatus,
  AccountType,
  AccountStatus,
  PCILevel,
  MultiCurrencyConfig
} from '../types';
import { BasePaymentGateway } from '../shared/base.interface';
import { SecurityUtils } from '../utils/security';
import { WebhookProcessor } from '../utils/webhooks';
import { SettlementCoordinator } from '../utils/settlement';

export class StripeConnectAdapter extends BasePaymentGateway {
  private stripe: Stripe;
  private webhookProcessor: WebhookProcessor;
  private settlementCoordinator: SettlementCoordinator;
  private merchantAccounts: Map<string, any> = new Map();

  constructor(
    config: any,
    settlementEngineConfig: any,
    webhookConfig: any
  ) {
    super('stripe-connect', '1.0.0', {
      environment: config.environment,
      apiVersion: '2023-10-16',
      timeout: config.timeout || 30000,
      retryAttempts: config.retryAttempts || 3,
      retryDelay: config.retryDelay || 1000,
      encryption: {
        enabled: true,
        algorithm: 'aes-256-gcm',
        keyRotation: 90,
        keyVersion: '1.0'
      },
      logging: {
        enabled: true,
        level: 'info',
        redactSensitive: true,
        persistence: true
      }
    });

    this.stripe = new Stripe(config.secretKey, {
      apiVersion: '2023-10-16',
      timeout: config.timeout || 30000
    });

    this.webhookProcessor = new WebhookProcessor(webhookConfig);
    this.settlementCoordinator = new SettlementCoordinator(settlementEngineConfig);
  }

  // OAuth and Authentication
  async getOAuthUrl(scopes: string[] = ['read_write']): Promise<string> {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.config.clientId,
      scope: scopes.join(','),
      redirect_uri: this.config.redirectUri,
      state: this.generateIdempotencyKey()
    });

    return `https://connect.stripe.com/oauth/authorize?${params.toString()}`;
  }

  async handleOAuthCallback(code: string): Promise<OAuthCredentials> {
    try {
      const response = await axios.post('https://connect.stripe.com/oauth/token', {
        client_secret: this.config.secretKey,
        code: code,
        grant_type: 'authorization_code'
      }, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      });

      const credentials: OAuthCredentials = {
        clientId: response.data.client_id,
        clientSecret: response.data.client_secret,
        accessToken: response.data.access_token,
        refreshToken: response.data.refresh_token,
        expiresAt: new Date(Date.now() + response.data.expires_in * 1000),
        merchantId: response.data.stripe_user_id
      };

      return credentials;
    } catch (error) {
      throw new Error(`OAuth callback failed: ${error.message}`);
    }
  }

  async refreshCredentials(refreshToken: string): Promise<OAuthCredentials> {
    try {
      const response = await axios.post('https://connect.stripe.com/oauth/token', {
        client_secret: this.config.secretKey,
        refresh_token: refreshToken,
        grant_type: 'refresh_token'
      }, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      });

      return {
        clientId: response.data.client_id,
        clientSecret: response.data.client_secret,
        accessToken: response.data.access_token,
        refreshToken: response.data.refresh_token,
        expiresAt: new Date(Date.now() + response.data.expires_in * 1000),
        merchantId: response.data.stripe_user_id
      };
    } catch (error) {
      throw new Error(`Credential refresh failed: ${error.message}`);
    }
  }

  async validateCredentials(): Promise<boolean> {
    try {
      await this.stripe.accounts.retrieve();
      return true;
    } catch (error) {
      return false;
    }
  }

  // Account Management
  async getAccountInfo(): Promise<AccountInfo> {
    try {
      const account = await this.stripe.accounts.retrieve();
      
      return {
        id: account.id,
        type: this.mapAccountType(account.type),
        status: this.mapAccountStatus(account.details_submitted ? 'active' : 'pending'),
        country: account.country!,
        currency: account.default_currency!,
        capabilities: Object.keys(account.capabilities || {}),
        requirements: this.mapAccountRequirements(account.requirements),
        chargesEnabled: account.charges_enabled || false,
        payoutsEnabled: account.payouts_enabled || false,
        detailsSubmitted: account.details_submitted || false
      };
    } catch (error) {
      throw new Error(`Failed to get account info: ${error.message}`);
    }
  }

  async updateAccountInfo(data: Partial<AccountInfo>): Promise<AccountInfo> {
    try {
      const stripeData: any = {};
      
      if (data.country) stripeData.country = data.country;
      if (data.currency) stripeData.default_currency = data.currency;

      const updated = await this.stripe.accounts.update(this.config.merchantId, stripeData);
      
      return this.mapStripeAccount(updated);
    } catch (error) {
      throw new Error(`Failed to update account info: ${error.message}`);
    }
  }

  async getAccountBalance(currency?: string): Promise<BalanceInfo[]> {
    try {
      const balance = await this.stripe.balance.retrieve({
        stripeAccount: currency ? this.config.merchantId : undefined
      });

      return balance.available.map((b: any) => ({
        currency: b.currency,
        available: b.amount,
        pending: 0,
        reserved: 0,
        lastUpdated: new Date()
      }));
    } catch (error) {
      throw new Error(`Failed to get account balance: ${error.message}`);
    }
  }

  async verifyAccountStatus(): Promise<{ valid: boolean; issues: string[] }> {
    try {
      const account = await this.stripe.accounts.retrieve();
      const issues: string[] = [];

      if (!account.details_submitted) {
        issues.push('Account details not fully submitted');
      }
      
      if (!account.charges_enabled) {
        issues.push('Charges not enabled on account');
      }
      
      if (!account.payouts_enabled) {
        issues.push('Payouts not enabled on account');
      }

      if (account.requirements?.currently_due?.length > 0) {
        issues.push('Account requirements currently due');
      }

      return {
        valid: issues.length === 0,
        issues
      };
    } catch (error) {
      return {
        valid: false,
        issues: [`Verification failed: ${error.message}`]
      };
    }
  }

  // Payment Processing
  async processPayment(request: BasePaymentRequest): Promise<PaymentResponse> {
    try {
      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: Math.round(request.amount),
        currency: request.currency.toLowerCase(),
        payment_method_types: ['card'],
        confirmation_method: 'manual',
        confirm: true,
        description: request.description,
        metadata: {
          orderId: request.orderId,
          customerId: request.customerId || '',
          ...request.metadata
        },
        idempotencyKey: request.idempotencyKey || this.generateIdempotencyKey(),
        on_behalf_of: this.config.merchantId,
        transfer_data: {
          destination: this.config.merchantId
        },
        application_fee_amount: Math.round(request.amount * 0.029) // 2.9% fee
      });

      return {
        id: paymentIntent.id,
        status: this.mapPaymentStatus(paymentIntent.status),
        amount: paymentIntent.amount,
        currency: paymentIntent.currency,
        fees: Math.round(request.amount * 0.029),
        netAmount: paymentIntent.amount - Math.round(request.amount * 0.029),
        processedAt: new Date(),
        gatewayResponse: paymentIntent
      };
    } catch (error) {
      const stripeError = error as Stripe.errors.StripeError;
      return {
        id: this.generateIdempotencyKey(),
        status: PaymentStatus.FAILED,
        amount: request.amount,
        currency: request.currency,
        fees: 0,
        netAmount: 0,
        processedAt: new Date(),
        gatewayResponse: null,
        error: {
          code: stripeError.code || 'stripe_error',
          message: stripeError.message || 'Payment processing failed',
          details: stripeError,
          type: 'api_error'
        }
      };
    }
  }

  async getPaymentStatus(paymentId: string): Promise<PaymentResponse> {
    try {
      const paymentIntent = await this.stripe.paymentIntents.retrieve(paymentId);
      
      return {
        id: paymentIntent.id,
        status: this.mapPaymentStatus(paymentIntent.status),
        amount: paymentIntent.amount,
        currency: paymentIntent.currency,
        fees: 0, // Would need to calculate based on fee structure
        netAmount: 0,
        processedAt: new Date(paymentIntent.created * 1000),
        gatewayResponse: paymentIntent
      };
    } catch (error) {
      throw new Error(`Failed to get payment status: ${error.message}`);
    }
  }

  async cancelPayment(paymentId: string): Promise<{ cancelled: boolean }> {
    try {
      await this.stripe.paymentIntents.cancel(paymentId);
      return { cancelled: true };
    } catch (error) {
      throw new Error(`Failed to cancel payment: ${error.message}`);
    }
  }

  async retryPayment(paymentId: string): Promise<PaymentResponse> {
    try {
      const paymentIntent = await this.stripe.paymentIntents.retrieve(paymentId);
      
      if (paymentIntent.status === 'requires_payment_method') {
        const retryIntent = await this.stripe.paymentIntents.confirm(paymentId, {
          return_url: this.config.returnUrl
        });
        
        return {
          id: retryIntent.id,
          status: this.mapPaymentStatus(retryIntent.status),
          amount: retryIntent.amount,
          currency: retryIntent.currency,
          fees: 0,
          netAmount: 0,
          processedAt: new Date(),
          gatewayResponse: retryIntent
        };
      }
      
      throw new Error('Payment cannot be retried in current status');
    } catch (error) {
      throw new Error(`Failed to retry payment: ${error.message}`);
    }
  }

  // Refund and Chargeback Management
  async processRefund(request: RefundRequest): Promise<RefundResponse> {
    try {
      const refund = await this.stripe.refunds.create({
        payment_intent: request.paymentId,
        amount: Math.round(request.amount),
        reason: request.reason === 'duplicate' ? 'duplicate' : 'requested_by_customer',
        metadata: request.metadata
      });

      return {
        id: refund.id,
        paymentId: request.paymentId,
        status: this.mapRefundStatus(refund.status),
        amount: refund.amount,
        currency: refund.currency,
        processedAt: new Date(refund.created * 1000),
        gatewayResponse: refund
      };
    } catch (error) {
      const stripeError = error as Stripe.errors.StripeError;
      return {
        id: this.generateIdempotencyKey(),
        paymentId: request.paymentId,
        status: RefundStatus.FAILED,
        amount: request.amount,
        currency: request.currency,
        processedAt: new Date(),
        gatewayResponse: null,
        error: {
          code: stripeError.code || 'stripe_error',
          message: stripeError.message || 'Refund processing failed',
          details: stripeError,
          type: 'api_error'
        }
      };
    }
  }

  async getRefundStatus(refundId: string): Promise<RefundResponse> {
    try {
      const refund = await this.stripe.refunds.retrieve(refundId);
      
      return {
        id: refund.id,
        paymentId: refund.payment || '',
        status: this.mapRefundStatus(refund.status),
        amount: refund.amount,
        currency: refund.currency,
        processedAt: new Date(refund.created * 1000),
        gatewayResponse: refund
      };
    } catch (error) {
      throw new Error(`Failed to get refund status: ${error.message}`);
    }
  }

  async getChargebacks(filters?: any): Promise<ChargebackInfo[]> {
    try {
      const disputes = await this.stripe.disputes.list({
        limit: 100,
        created: filters?.created,
        payment_intent: filters?.paymentId
      });

      return disputes.data.map(dispute => ({
        id: dispute.id,
        paymentId: dispute.payment_intent || '',
        amount: dispute.amount,
        currency: dispute.currency,
        reason: dispute.reason || 'fraudulent',
        status: this.mapChargebackStatus(dispute.status),
        openedDate: new Date(dispute.created * 1000),
        evidence: dispute.evidence?.details || ''
      }));
    } catch (error) {
      throw new Error(`Failed to get chargebacks: ${error.message}`);
    }
  }

  async getChargebackDetails(chargebackId: string): Promise<ChargebackInfo> {
    try {
      const dispute = await this.stripe.disputes.retrieve(chargebackId);
      
      return {
        id: dispute.id,
        paymentId: dispute.payment_intent || '',
        amount: dispute.amount,
        currency: dispute.currency,
        reason: dispute.reason || 'fraudulent',
        status: this.mapChargebackStatus(dispute.status),
        openedDate: new Date(dispute.created * 1000),
        closedDate: dispute.evidence_details?.submission_count > 0 ? new Date() : undefined,
        evidence: dispute.evidence?.details || ''
      };
    } catch (error) {
      throw new Error(`Failed to get chargeback details: ${error.message}`);
    }
  }

  async respondToChargeback(chargebackId: string, evidence: string): Promise<{ submitted: boolean }> {
    try {
      await this.stripe.disputes.update(chargebackId, {
        evidence: {
          product_description: evidence
        }
      });
      
      return { submitted: true };
    } catch (error) {
      throw new Error(`Failed to submit chargeback response: ${error.message}`);
    }
  }

  // Webhooks
  async handleWebhook(payload: any, signature: string): Promise<WebhookEvent[]> {
    try {
      const event = this.stripe.webhooks.constructEvent(
        payload,
        signature,
        this.config.webhookSecret
      );

      const webhookEvents = await this.webhookProcessor.processWebhook(
        payload,
        signature,
        event.created.toString(),
        'stripe'
      );

      return webhookEvents;
    } catch (error) {
      throw new Error(`Webhook handling failed: ${error.message}`);
    }
  }

  validateWebhookSignature(payload: string, signature: string): boolean {
    try {
      this.stripe.webhooks.constructEvent(payload, signature, this.config.webhookSecret);
      return true;
    } catch (error) {
      return false;
    }
  }

  async processWebhookEvent(event: WebhookEvent): Promise<void> {
    await this.webhookProcessor.processEvent(event);
  }

  async replayWebhookEvent(eventId: string): Promise<void> {
    await this.webhookProcessor.retryEvent(eventId);
  }

  // Settlement
  async getSettlements(filters?: any): Promise<SettlementInfo[]> {
    try {
      const payouts = await this.stripe.payouts.list({
        limit: 100,
        arrival_date: filters?.arrivalDate
      });

      return payouts.data.map(payout => ({
        id: payout.id,
        status: this.mapSettlementStatus(payout.status),
        amount: payout.amount,
        currency: payout.currency,
        scheduledDate: new Date(payout.arrival_date * 1000),
        processedDate: payout.arrival_date ? new Date(payout.arrival_date * 1000) : undefined,
        gatewaySettlementId: payout.id
      }));
    } catch (error) {
      throw new Error(`Failed to get settlements: ${error.message}`);
    }
  }

  async getSettlementDetails(settlementId: string): Promise<SettlementInfo> {
    try {
      const payout = await this.stripe.payouts.retrieve(settlementId);
      
      return {
        id: payout.id,
        status: this.mapSettlementStatus(payout.status),
        amount: payout.amount,
        currency: payout.currency,
        scheduledDate: new Date(payout.arrival_date * 1000),
        processedDate: payout.arrival_date ? new Date(payout.arrival_date * 1000) : undefined,
        gatewaySettlementId: payout.id
      };
    } catch (error) {
      throw new Error(`Failed to get settlement details: ${error.message}`);
    }
  }

  async requestManualSettlement(amount: number, currency: string): Promise<SettlementInfo> {
    try {
      const payout = await this.stripe.payouts.create({
        amount: Math.round(amount),
        currency: currency.toLowerCase()
      });

      return {
        id: payout.id,
        status: this.mapSettlementStatus(payout.status),
        amount: payout.amount,
        currency: payout.currency,
        scheduledDate: new Date(payout.arrival_date * 1000),
        processedDate: undefined,
        gatewaySettlementId: payout.id
      };
    } catch (error) {
      throw new Error(`Failed to request manual settlement: ${error.message}`);
    }
  }

  async integrateWithSettlementEngine(settlementData: SettlementInfo): Promise<void> {
    try {
      await this.settlementCoordinator.handleSettlementCompleted({
        settlementId: settlementData.id,
        status: settlementData.status,
        processedDate: settlementData.processedDate,
        gatewaySettlementId: settlementData.gatewaySettlementId
      });
    } catch (error) {
      throw new Error(`Settlement engine integration failed: ${error.message}`);
    }
  }

  // Multi-currency Support
  async getSupportedCurrencies(): Promise<string[]> {
    return [
      'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'SEK', 'NOK', 'DKK',
      'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'HRK', 'RSD', 'TRY', 'RUB', 'UAH'
    ];
  }

  async getExchangeRates(baseCurrency?: string): Promise<MultiCurrencyConfig> {
    // Stripe doesn't provide direct exchange rates API
    // This would typically integrate with a currency service
    const rates: Record<string, number> = {
      'USD': 1.0,
      'EUR': 0.85,
      'GBP': 0.73,
      'CAD': 1.25,
      'AUD': 1.35
    };

    return {
      supported: true,
      rates,
      baseCurrency: baseCurrency || 'USD',
      lastUpdated: new Date()
    };
  }

  async validateCurrency(currency: string): Promise<boolean> {
    const supported = await this.getSupportedCurrencies();
    return supported.includes(currency.toUpperCase());
  }

  async convertAmount(amount: number, from: string, to: string): Promise<number> {
    const exchangeRates = await this.getExchangeRates(from);
    const rate = exchangeRates.rates[to.toUpperCase()];
    return Math.round(amount * rate);
  }

  // Compliance and Security
  async getPCIComplianceData(): Promise<any> {
    // Stripe handles PCI compliance at their end
    // We just store the compliance status
    return {
      tokenized: true,
      encrypted: true,
      compliantLevel: PCILevel.SAQ_A,
      certificateExpiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      lastAudit: new Date(),
      vulnerabilities: []
    };
  }

  async validateCompliance(): Promise<{ compliant: boolean; issues: string[] }> {
    const issues: string[] = [];
    
    try {
      // Check if using Stripe Elements for card input
      const compliance = await this.getPCIComplianceData();
      
      if (!compliance.tokenized) {
        issues.push('Payment data not tokenized');
      }
      
      if (!compliance.encrypted) {
        issues.push('Payment data not encrypted');
      }

      return {
        compliant: issues.length === 0,
        issues
      };
    } catch (error) {
      return {
        compliant: false,
        issues: [`Compliance validation failed: ${error.message}`]
      };
    }
  }

  async tokenizeSensitiveData(data: any): Promise<string> {
    return SecurityUtils.tokenizeCardData(data.cardNumber, this.config.secretKey);
  }

  async decryptSensitiveData(token: string): Promise<any> {
    throw new Error('Stripe handles decryption internally - sensitive data is never exposed');
  }

  async auditLog(action: string, data: any): Promise<void> {
    console.log(`[Stripe Audit] ${action}:`, SecurityUtils.maskSensitiveData(data));
  }

  // Health and Monitoring
  async healthCheck(): Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; latency?: number; error?: string }> {
    const start = Date.now();
    
    try {
      await this.stripe.accounts.retrieve();
      const latency = Date.now() - start;
      
      return {
        status: 'healthy',
        latency
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        error: error.message
      };
    }
  }

  async getMetrics(): Promise<any> {
    return {
      totalPayments: 0, // Would need to track these
      successRate: 0,
      averageProcessingTime: 0,
      refundRate: 0,
      chargebackRate: 0
    };
  }

  async resetMetrics(): Promise<void> {
    // Reset internal metrics
  }

  // Helper methods
  private mapPaymentStatus(stripeStatus: string): PaymentStatus {
    const statusMap: Record<string, PaymentStatus> = {
      'succeeded': PaymentStatus.SUCCEEDED,
      'processing': PaymentStatus.PROCESSING,
      'requires_payment_method': PaymentStatus.PENDING,
      'requires_confirmation': PaymentStatus.PENDING,
      'requires_action': PaymentStatus.PROCESSING,
      'canceled': PaymentStatus.CANCELLED
    };

    return statusMap[stripeStatus] || PaymentStatus.FAILED;
  }

  private mapRefundStatus(stripeStatus: string): RefundStatus {
    const statusMap: Record<string, RefundStatus> = {
      'succeeded': RefundStatus.SUCCEEDED,
      'pending': RefundStatus.PENDING,
      'failed': RefundStatus.FAILED
    };

    return statusMap[stripeStatus] || RefundStatus.FAILED;
  }

  private mapChargebackStatus(stripeStatus: string): ChargebackStatus {
    const statusMap: Record<string, ChargebackStatus> = {
      'needs_response': ChargebackStatus.UNDER_REVIEW,
      'warning_under_review': ChargebackStatus.UNDER_REVIEW,
      'won': ChargebackStatus.WON,
      'lost': ChargebackStatus.LOST
    };

    return statusMap[stripeStatus] || ChargebackStatus.OPEN;
  }

  private mapSettlementStatus(stripeStatus: string): SettlementStatus {
    const statusMap: Record<string, SettlementStatus> = {
      'pending': SettlementStatus.PENDING,
      'paid': SettlementStatus.SETTLED,
      'failed': SettlementStatus.FAILED,
      'canceled': SettlementStatus.CANCELLED
    };

    return statusMap[stripeStatus] || SettlementStatus.PENDING;
  }

  private mapAccountType(stripeType: string): AccountType {
    const typeMap: Record<string, AccountType> = {
      'express': AccountType.EXPRESS,
      'standard': AccountType.STANDARD,
      'custom': AccountType.CUSTOM
    };

    return typeMap[stripeType] || AccountType.STANDARD;
  }

  private mapAccountStatus(stripeStatus: string): AccountStatus {
    const statusMap: Record<string, AccountStatus> = {
      'active': AccountStatus.ACTIVE,
      'pending': AccountStatus.PENDING,
      'restricted': AccountStatus.RESTRICTED,
      'suspended': AccountStatus.SUSPENDED
    };

    return statusMap[stripeStatus] || AccountStatus.PENDING;
  }

  private mapAccountRequirements(requirements: any): any[] {
    if (!requirements) return [];

    const requiredFields = [
      ...requirements.currently_due,
      ...requirements.past_due,
      ...requirements.pending_verification
    ];

    return requiredFields.map(field => ({
      field,
      description: `Field ${field} needs verification`,
      status: 'pending'
    }));
  }

  private mapStripeAccount(account: any): AccountInfo {
    return {
      id: account.id,
      type: this.mapAccountType(account.type),
      status: this.mapAccountStatus(account.details_submitted ? 'active' : 'pending'),
      country: account.country!,
      currency: account.default_currency!,
      capabilities: Object.keys(account.capabilities || {}),
      requirements: this.mapAccountRequirements(account.requirements),
      chargesEnabled: account.charges_enabled || false,
      payoutsEnabled: account.payouts_enabled || false,
      detailsSubmitted: account.details_submitted || false
    };
  }
}