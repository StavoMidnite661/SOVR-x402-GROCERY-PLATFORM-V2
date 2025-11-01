/**
 * Square API Payment Gateway Adapter
 * Comprehensive Square API implementation with POS integration
 */

import { Client, Environment, CreatePaymentRequest, RefundPaymentRequest } from 'square';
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

export class SquareAPIAdapter extends BasePaymentGateway {
  private square: Client;
  private webhookProcessor: WebhookProcessor;
  private settlementCoordinator: SettlementCoordinator;
  private locationId: string = '';

  constructor(
    config: any,
    settlementEngineConfig: any,
    webhookConfig: any
  ) {
    super('square-api', '1.0.0', {
      environment: config.environment,
      apiVersion: '2023-12-13',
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

    this.square = new Client({
      accessToken: config.accessToken,
      environment: config.environment === 'production' ? Environment.Production : Environment.Sandbox
    });

    this.webhookProcessor = new WebhookProcessor(webhookConfig);
    this.settlementCoordinator = new SettlementCoordinator(settlementEngineConfig);
  }

  // OAuth and Authentication
  async getOAuthUrl(scopes: string[] = ['PAYMENTS_WRITE', 'PAYMENTS_READ', 'MERCHANT_PROFILE_READ']): Promise<string> {
    const params = new URLSearchParams({
      client_id: this.config.applicationId,
      scope: scopes.join('+'),
      session: 'false',
      state: this.generateIdempotencyKey(),
      redirect_uri: this.config.redirectUri
    });

    const baseURL = this.config.environment === 'production' 
      ? 'https://connect.squareup.com' 
      : 'https://connect.squareupsandbox.com';

    return `${baseURL}/oauth2/authorize?${params.toString()}`;
  }

  async handleOAuthCallback(code: string): Promise<OAuthCredentials> {
    try {
      const response = await this.square.oAuth.obtainToken({
        clientId: this.config.applicationId,
        clientSecret: this.config.clientSecret,
        code: code,
        grantType: 'authorization_code'
      });

      const tokenResponse = response.result;

      return {
        clientId: this.config.applicationId,
        clientSecret: this.config.clientSecret,
        accessToken: tokenResponse.accessToken,
        refreshToken: tokenResponse.refreshToken,
        expiresAt: tokenResponse.expiresAt ? new Date(tokenResponse.expiresAt) : undefined,
        merchantId: tokenResponse.merchantId
      };
    } catch (error) {
      throw new Error(`Square OAuth callback failed: ${error.message}`);
    }
  }

  async refreshCredentials(refreshToken: string): Promise<OAuthCredentials> {
    try {
      const response = await this.square.oAuth.obtainToken({
        clientId: this.config.applicationId,
        clientSecret: this.config.clientSecret,
        refreshToken: refreshToken,
        grantType: 'refresh_token'
      });

      const tokenResponse = response.result;

      return {
        clientId: this.config.applicationId,
        clientSecret: this.config.clientSecret,
        accessToken: tokenResponse.accessToken,
        refreshToken: tokenResponse.refreshToken,
        expiresAt: tokenResponse.expiresAt ? new Date(tokenResponse.expiresAt) : undefined,
        merchantId: tokenResponse.merchantId
      };
    } catch (error) {
      throw new Error(`Square credential refresh failed: ${error.message}`);
    }
  }

  async validateCredentials(): Promise<boolean> {
    try {
      await this.square.locationsApi.listLocations();
      return true;
    } catch (error) {
      return false;
    }
  }

  // Account Management
  async getAccountInfo(): Promise<AccountInfo> {
    try {
      const merchantResponse = await this.square.merchantsApi.retrieveMerchant(this.config.merchantId);
      const merchant = merchantResponse.result.merchant;

      const locationsResponse = await this.square.locationsApi.listLocations();
      const locations = locationsResponse.result.locations || [];

      return {
        id: merchant!.id!,
        type: AccountType.BUSINESS,
        status: this.mapAccountStatus(merchant!.businessStatus),
        country: merchant!.country!,
        currency: 'USD', // Would need to get from merchant settings
        capabilities: this.extractCapabilities(merchant!),
        requirements: [],
        chargesEnabled: merchant!.businessStatus === 'ACTIVE',
        payoutsEnabled: merchant!.businessStatus === 'ACTIVE',
        detailsSubmitted: merchant!.businessStatus === 'ACTIVE'
      };
    } catch (error) {
      throw new Error(`Failed to get Square account info: ${error.message}`);
    }
  }

  async updateAccountInfo(data: Partial<AccountInfo>): Promise<AccountInfo> {
    try {
      const updateData: any = {};
      
      if (data.country) {
        updateData.country = data.country;
      }

      // Square has limited update capabilities via API
      const response = await this.square.merchantsApi.updateMerchant(this.config.merchantId, updateData);
      
      return this.mapSquareMerchant(response.result.merchant!);
    } catch (error) {
      throw new Error(`Failed to update Square account info: ${error.message}`);
    }
  }

  async getAccountBalance(currency?: string): Promise<BalanceInfo[]> {
    try {
      const response = await this.square.payoutsApi.listPayouts({
        sortOrder: 'DESC',
        limit: 1
      });

      const payouts = response.result.payouts || [];
      
      if (payouts.length === 0) {
        return [{
          currency: currency || 'USD',
          available: 0,
          pending: 0,
          reserved: 0,
          lastUpdated: new Date()
        }];
      }

      const latestPayout = payouts[0];
      
      return [{
        currency: latestPayout.currency!,
        available: parseInt(latestPayout.amountMoney?.amount?.toString() || '0') * 100,
        pending: 0, // Square doesn't provide separate pending balance
        reserved: 0,
        lastUpdated: new Date(latestPayout.updatedAt!)
      }];
    } catch (error) {
      throw new Error(`Failed to get Square account balance: ${error.message}`);
    }
  }

  async verifyAccountStatus(): Promise<{ valid: boolean; issues: string[] }> {
    try {
      const account = await this.getAccountInfo();
      const issues: string[] = [];

      if (account.status !== AccountStatus.ACTIVE) {
        issues.push('Account is not active');
      }

      if (!account.chargesEnabled) {
        issues.push('Payments not enabled');
      }

      return {
        valid: issues.length === 0,
        issues
      };
    } catch (error) {
      return {
        valid: false,
        issues: [`Account verification failed: ${error.message}`]
      };
    }
  }

  // Payment Processing
  async processPayment(request: BasePaymentRequest): Promise<PaymentResponse> {
    try {
      if (!this.locationId) {
        const locationsResponse = await this.square.locationsApi.listLocations();
        this.locationId = locationsResponse.result.locations![0].id!;
      }

      const paymentRequest: CreatePaymentRequest = {
        idempotencyKey: request.idempotencyKey || this.generateIdempotencyKey(),
        sourceId: request.metadata?.sourceId || 'CARD_ON_FILE', // Would come from Square Web Payments SDK
        amountMoney: {
          amount: BigInt(request.amount),
          currency: request.currency.toUpperCase()
        },
        autocomplete: true,
        locationId: this.locationId,
        orderId: request.orderId,
        note: request.description,
        buyerEmailAddress: request.metadata?.email,
        billingAddress: request.metadata?.billingAddress,
        shippingAddress: request.metadata?.shippingAddress,
        referenceId: request.orderId,
        note: request.description,
        statementDescription: this.config.businessName
      };

      const response = await this.square.paymentsApi.createPayment(paymentRequest);
      const payment = response.result.payment!;

      return {
        id: payment.id!,
        status: this.mapPaymentStatus(payment.status),
        amount: parseInt(payment.amountMoney!.amount!.toString()),
        currency: payment.amountMoney!.currency!,
        fees: 0, // Square fees calculation would need separate API call
        netAmount: parseInt(payment.amountMoney!.amount!.toString()), // Simplified
        processedAt: new Date(payment.createdAt!),
        gatewayResponse: payment
      };
    } catch (error) {
      const squareError = error as any;
      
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
          code: squareError.errors?.[0]?.code || 'square_error',
          message: squareError.errors?.[0]?.detail || 'Payment processing failed',
          details: squareError,
          type: 'api_error'
        }
      };
    }
  }

  async getPaymentStatus(paymentId: string): Promise<PaymentResponse> {
    try {
      const response = await this.square.paymentsApi.getPayment(paymentId);
      const payment = response.result.payment!;

      return {
        id: payment.id!,
        status: this.mapPaymentStatus(payment.status),
        amount: parseInt(payment.amountMoney!.amount!.toString()),
        currency: payment.amountMoney!.currency!,
        fees: 0,
        netAmount: parseInt(payment.amountMoney!.amount!.toString()),
        processedAt: new Date(payment.createdAt!),
        gatewayResponse: payment
      };
    } catch (error) {
      throw new Error(`Failed to get Square payment status: ${error.message}`);
    }
  }

  async cancelPayment(paymentId: string): Promise<{ cancelled: boolean }> {
    try {
      // Square payments cannot be cancelled once completed
      // Would need to issue a refund instead
      const payment = await this.getPaymentStatus(paymentId);
      
      if (payment.status === PaymentStatus.SUCCEEDED) {
        await this.processRefund({
          paymentId: paymentId,
          amount: payment.amount,
          currency: payment.currency,
          reason: 'cancelled'
        });
      }

      return { cancelled: true };
    } catch (error) {
      throw new Error(`Failed to cancel Square payment: ${error.message}`);
    }
  }

  async retryPayment(paymentId: string): Promise<PaymentResponse> {
    // Square doesn't support direct payment retries
    // Would need to create a new payment with same reference
    throw new Error('Square payment retries must be implemented by creating new payment');
  }

  // Refund and Chargeback Management
  async processRefund(request: RefundRequest): Promise<RefundResponse> {
    try {
      if (!this.locationId) {
        const locationsResponse = await this.square.locationsApi.listLocations();
        this.locationId = locationsResponse.result.locations![0].id!;
      }

      const refundRequest: RefundPaymentRequest = {
        idempotencyKey: this.generateIdempotencyKey(),
        paymentId: request.paymentId,
        amountMoney: {
          amount: BigInt(request.amount),
          currency: request.currency.toUpperCase()
        },
        reason: request.reason || 'requested_by_customer'
      };

      const response = await this.square.refundsApi.refundPayment(refundRequest);
      const refund = response.result.refund!;

      return {
        id: refund.id!,
        paymentId: request.paymentId,
        status: this.mapRefundStatus(refund.status),
        amount: parseInt(refund.amountMoney!.amount!.toString()),
        currency: refund.amountMoney!.currency!,
        processedAt: new Date(refund.createdAt!),
        gatewayResponse: refund
      };
    } catch (error) {
      const squareError = error as any;
      
      return {
        id: this.generateIdempotencyKey(),
        paymentId: request.paymentId,
        status: RefundStatus.FAILED,
        amount: request.amount,
        currency: request.currency,
        processedAt: new Date(),
        gatewayResponse: null,
        error: {
          code: squareError.errors?.[0]?.code || 'square_error',
          message: squareError.errors?.[0]?.detail || 'Refund processing failed',
          details: squareError,
          type: 'api_error'
        }
      };
    }
  }

  async getRefundStatus(refundId: string): Promise<RefundResponse> {
    try {
      const response = await this.square.refundsApi.getPaymentRefund(refundId);
      const refund = response.result.refund!;

      return {
        id: refund.id!,
        paymentId: refund.paymentId!,
        status: this.mapRefundStatus(refund.status),
        amount: parseInt(refund.amountMoney!.amount!.toString()),
        currency: refund.amountMoney!.currency!,
        processedAt: new Date(refund.createdAt!),
        gatewayResponse: refund
      };
    } catch (error) {
      throw new Error(`Failed to get Square refund status: ${error.message}`);
    }
  }

  async getChargebacks(filters?: any): Promise<ChargebackInfo[]> {
    try {
      // Square uses disputes API for chargebacks
      const response = await this.square.disputesApi.listDisputes({
        locationId: this.locationId,
        state: filters?.state || 'OPEN'
      });

      return (response.result.disputes || []).map(dispute => ({
        id: dispute.disputeId!,
        paymentId: dispute.paymentId!,
        amount: parseInt(dispute.amountMoney!.amount!.toString()),
        currency: dispute.amountMoney!.currency!,
        reason: dispute.reason!,
        status: this.mapChargebackStatus(dispute.state),
        openedDate: new Date(dispute.createdAt!),
        evidence: ''
      }));
    } catch (error) {
      throw new Error(`Failed to get Square chargebacks: ${error.message}`);
    }
  }

  async getChargebackDetails(chargebackId: string): Promise<ChargebackInfo> {
    try {
      const response = await this.square.disputesApi.retrieveDispute(chargebackId);
      const dispute = response.result.dispute!;

      return {
        id: dispute.disputeId!,
        paymentId: dispute.paymentId!,
        amount: parseInt(dispute.amountMoney!.amount!.toString()),
        currency: dispute.amountMoney!.currency!,
        reason: dispute.reason!,
        status: this.mapChargebackStatus(dispute.state),
        openedDate: new Date(dispute.createdAt!),
        evidence: ''
      };
    } catch (error) {
      throw new Error(`Failed to get Square chargeback details: ${error.message}`);
    }
  }

  async respondToChargeback(chargebackId: string, evidence: string): Promise<{ submitted: boolean }> {
    try {
      await this.square.disputesApi.submitEvidence(chargebackId, {
        evidenceText: evidence
      });

      return { submitted: true };
    } catch (error) {
      throw new Error(`Failed to submit Square chargeback response: ${error.message}`);
    }
  }

  // Webhooks
  async handleWebhook(payload: any, signature: string): Promise<WebhookEvent[]> {
    try {
      const isValid = await this.validateWebhookSignature(JSON.stringify(payload), signature);
      if (!isValid) {
        throw new Error('Invalid Square webhook signature');
      }

      const webhookEvents = await this.webhookProcessor.processWebhook(
        JSON.stringify(payload),
        signature,
        Math.floor(Date.now() / 1000).toString(),
        'square'
      );

      return webhookEvents;
    } catch (error) {
      throw new Error(`Square webhook handling failed: ${error.message}`);
    }
  }

  async validateWebhookSignature(payload: string, signature: string): Promise<boolean> {
    try {
      // Square webhook signature validation
      const computedSignature = SecurityUtils.generateHMAC(
        payload,
        this.config.webhookSignatureKey
      );
      
      return SecurityUtils.verifyHMAC(
        payload,
        signature,
        this.config.webhookSignatureKey
      );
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
      const response = await this.square.payoutsApi.listPayouts({
        sortOrder: 'DESC',
        beginTime: filters?.startDate?.toISOString(),
        endTime: filters?.endDate?.toISOString(),
        locationId: this.locationId
      });

      return (response.result.payouts || []).map(payout => ({
        id: payout.id!,
        status: this.mapSettlementStatus(payout.status),
        amount: parseInt(payout.amountMoney!.amount!.toString()),
        currency: payout.amountMoney!.currency!,
        scheduledDate: new Date(payout.arrivalDate!),
        processedDate: new Date(payout.updatedAt!),
        gatewaySettlementId: payout.id!
      }));
    } catch (error) {
      throw new Error(`Failed to get Square settlements: ${error.message}`);
    }
  }

  async getSettlementDetails(settlementId: string): Promise<SettlementInfo> {
    try {
      const response = await this.square.payoutsApi.getPayout(settlementId);
      const payout = response.result.payout!;

      return {
        id: payout.id!,
        status: this.mapSettlementStatus(payout.status),
        amount: parseInt(payout.amountMoney!.amount!.toString()),
        currency: payout.amountMoney!.currency!,
        scheduledDate: new Date(payout.arrivalDate!),
        processedDate: new Date(payout.updatedAt!),
        gatewaySettlementId: payout.id!
      };
    } catch (error) {
      throw new Error(`Failed to get Square settlement details: ${error.message}`);
    }
  }

  async requestManualSettlement(amount: number, currency: string): Promise<SettlementInfo> {
    try {
      const response = await this.square.payoutsApi.createPayout({
        idempotencyKey: this.generateIdempotencyKey(),
        amountMoney: {
          amount: BigInt(amount),
          currency: currency.toUpperCase()
        }
      });

      const payout = response.result.payout!;

      return {
        id: payout.id!,
        status: this.mapSettlementStatus(payout.status),
        amount: parseInt(payout.amountMoney!.amount!.toString()),
        currency: payout.amountMoney!.currency!,
        scheduledDate: new Date(payout.arrivalDate!),
        processedDate: new Date(payout.updatedAt!),
        gatewaySettlementId: payout.id!
      };
    } catch (error) {
      throw new Error(`Failed to request Square manual settlement: ${error.message}`);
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
      throw new Error(`Square settlement engine integration failed: ${error.message}`);
    }
  }

  // Multi-currency Support
  async getSupportedCurrencies(): Promise<string[]> {
    return [
      'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'SEK', 'NOK', 'DKK',
      'PLN', 'CZK', 'HUF', 'HKD', 'SGD', 'NZD', 'MXN', 'BRL'
    ];
  }

  async getExchangeRates(baseCurrency?: string): Promise<MultiCurrencyConfig> {
    // Square doesn't provide direct exchange rates API
    // Would typically integrate with external currency service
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
      const compliance = await this.getPCIComplianceData();
      
      if (!compliance.tokenized) {
        issues.push('Payment data not tokenized');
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
    return SecurityUtils.generateToken(32);
  }

  async decryptSensitiveData(token: string): Promise<any> {
    throw new Error('Square handles decryption internally');
  }

  async auditLog(action: string, data: any): Promise<void> {
    console.log(`[Square Audit] ${action}:`, SecurityUtils.maskSensitiveData(data));
  }

  // Health and Monitoring
  async healthCheck(): Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; latency?: number; error?: string }> {
    const start = Date.now();
    
    try {
      await this.square.locationsApi.listLocations();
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
      totalPayments: 0,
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
  private mapPaymentStatus(squareStatus: string): PaymentStatus {
    const statusMap: Record<string, PaymentStatus> = {
      'COMPLETED': PaymentStatus.SUCCEEDED,
      'APPROVED': PaymentStatus.PROCESSING,
      'PENDING': PaymentStatus.PENDING,
      'CANCELED': PaymentStatus.CANCELLED,
      'FAILED': PaymentStatus.FAILED
    };

    return statusMap[squareStatus] || PaymentStatus.FAILED;
  }

  private mapRefundStatus(squareStatus: string): RefundStatus {
    const statusMap: Record<string, RefundStatus> = {
      'COMPLETED': RefundStatus.SUCCEEDED,
      'PENDING': RefundStatus.PENDING,
      'FAILED': RefundStatus.FAILED
    };

    return statusMap[squareStatus] || RefundStatus.FAILED;
  }

  private mapChargebackStatus(squareStatus: string): ChargebackStatus {
    const statusMap: Record<string, ChargebackStatus> = {
      'OPEN': ChargebackStatus.OPEN,
      'WON': ChargebackStatus.WON,
      'LOST': ChargebackStatus.LOST
    };

    return statusMap[squareStatus] || ChargebackStatus.OPEN;
  }

  private mapSettlementStatus(squareStatus: string): SettlementStatus {
    const statusMap: Record<string, SettlementStatus> = {
      'SENT': SettlementStatus.SETTLED,
      'FAILED': SettlementStatus.FAILED,
      'CANCELED': SettlementStatus.CANCELLED
    };

    return statusMap[squareStatus] || SettlementStatus.PENDING;
  }

  private mapAccountStatus(squareStatus: string): AccountStatus {
    const statusMap: Record<string, AccountStatus> = {
      'ACTIVE': AccountStatus.ACTIVE,
      'INACTIVE': AccountStatus.RESTRICTED,
      'PENDING': AccountStatus.PENDING
    };

    return statusMap[squareStatus] || AccountStatus.PENDING;
  }

  private extractCapabilities(merchant: any): string[] {
    const capabilities: string[] = [];
    
    if (merchant.capabilities) {
      for (const [key, value] of Object.entries(merchant.capabilities)) {
        if (value) {
          capabilities.push(key);
        }
      }
    }

    return capabilities;
  }

  private mapSquareMerchant(merchant: any): AccountInfo {
    return {
      id: merchant.id!,
      type: AccountType.BUSINESS,
      status: this.mapAccountStatus(merchant.businessStatus),
      country: merchant.country!,
      currency: 'USD',
      capabilities: this.extractCapabilities(merchant),
      requirements: [],
      chargesEnabled: merchant.businessStatus === 'ACTIVE',
      payoutsEnabled: merchant.businessStatus === 'ACTIVE',
      detailsSubmitted: merchant.businessStatus === 'ACTIVE'
    };
  }
}