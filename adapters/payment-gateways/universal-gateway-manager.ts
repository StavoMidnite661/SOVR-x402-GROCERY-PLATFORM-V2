/**
 * Universal Payment Gateway Manager
 * Coordinates all payment gateway adapters for unified checkout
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
  AccountInfo,
  MultiCurrencyConfig,
  PaymentStatus
} from '../types';
import { IPaymentGateway } from '../shared/base.interface';
import { StripeConnectAdapter } from './stripe/stripe-adapter';
import { PayPalCommerceAdapter } from './paypal/paypal-adapter';
import { SquareAPIAdapter } from './square/square-adapter';
import { SecurityUtils } from '../utils/security';

export interface GatewayInstance {
  name: string;
  adapter: IPaymentGateway;
  enabled: boolean;
  priority: number;
  credentials: any;
  config: any;
}

export class UniversalPaymentGatewayManager {
  private gateways: Map<string, GatewayInstance> = new Map();
  private fallbackOrder: string[] = [];
  private healthCheckInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.initializeGateways();
    this.startHealthChecks();
  }

  /**
   * Initialize all configured payment gateways
   */
  private initializeGateways(): void {
    // Stripe Connect
    if (process.env.STRIPE_SECRET_KEY) {
      const stripeConfig = {
        secretKey: process.env.STRIPE_SECRET_KEY,
        clientId: process.env.STRIPE_CLIENT_ID,
        merchantId: process.env.STRIPE_MERCHANT_ID,
        webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
        environment: process.env.NODE_ENV === 'production' ? 'production' : 'sandbox',
        redirectUri: process.env.STRIPE_REDIRECT_URI,
        returnUrl: process.env.STRIPE_RETURN_URL,
        cancelUrl: process.env.STRIPE_CANCEL_URL,
        timeout: 30000,
        retryAttempts: 3,
        brandName: process.env.BUSINESS_NAME || 'Universal Checkout'
      };

      const settlementEngineConfig = {
        endpoint: process.env.SETTLEMENT_ENGINE_ENDPOINT || 'http://localhost:8080',
        apiKey: process.env.SETTLEMENT_ENGINE_API_KEY || 'default-key',
        timeout: 10000,
        retryAttempts: 3
      };

      const webhookConfig = {
        secretKey: stripeConfig.webhookSecret,
        algorithm: 'sha256',
        timeout: 30000,
        maxRetries: 3,
        replayWindow: 300
      };

      const stripeAdapter = new StripeConnectAdapter(
        stripeConfig,
        settlementEngineConfig,
        webhookConfig
      );

      this.registerGateway('stripe', stripeAdapter, true, 1, {
        type: 'oauth',
        supportedMethods: ['card', 'bank_account'],
        supportedCurrencies: ['USD', 'EUR', 'GBP', 'CAD', 'AUD'],
        processingTime: 'instant',
        fees: { percentage: 2.9, fixed: 0.30 }
      });
    }

    // PayPal Commerce
    if (process.env.PAYPAL_CLIENT_ID) {
      const paypalConfig = {
        clientId: process.env.PAYPAL_CLIENT_ID,
        clientSecret: process.env.PAYPAL_CLIENT_SECRET,
        environment: process.env.NODE_ENV === 'production' ? 'production' : 'sandbox',
        redirectUri: process.env.PAYPAL_REDIRECT_URI,
        webhookId: process.env.PAYPAL_WEBHOOK_ID,
        timeout: 30000,
        brandName: process.env.BUSINESS_NAME || 'Universal Checkout'
      };

      const settlementEngineConfig = {
        endpoint: process.env.SETTLEMENT_ENGINE_ENDPOINT || 'http://localhost:8080',
        apiKey: process.env.SETTLEMENT_ENGINE_API_KEY || 'default-key',
        timeout: 10000,
        retryAttempts: 3
      };

      const webhookConfig = {
        secretKey: process.env.PAYPAL_WEBHOOK_SECRET || 'secret-key',
        algorithm: 'sha256',
        timeout: 30000,
        maxRetries: 3,
        replayWindow: 300
      };

      const paypalAdapter = new PayPalCommerceAdapter(
        paypalConfig,
        settlementEngineConfig,
        webhookConfig
      );

      this.registerGateway('paypal', paypalAdapter, true, 2, {
        type: 'oauth',
        supportedMethods: ['paypal', 'card'],
        supportedCurrencies: ['USD', 'EUR', 'GBP', 'CAD', 'AUD'],
        processingTime: 'instant',
        fees: { percentage: 3.49, fixed: 0.49 }
      });
    }

    // Square API
    if (process.env.SQUARE_ACCESS_TOKEN) {
      const squareConfig = {
        accessToken: process.env.SQUARE_ACCESS_TOKEN,
        applicationId: process.env.SQUARE_APPLICATION_ID,
        clientSecret: process.env.SQUARE_CLIENT_SECRET,
        merchantId: process.env.SQUARE_MERCHANT_ID,
        webhookSignatureKey: process.env.SQUARE_WEBHOOK_SIGNATURE_KEY,
        environment: process.env.NODE_ENV === 'production' ? 'production' : 'sandbox',
        businessName: process.env.BUSINESS_NAME || 'Universal Checkout'
      };

      const settlementEngineConfig = {
        endpoint: process.env.SETTLEMENT_ENGINE_ENDPOINT || 'http://localhost:8080',
        apiKey: process.env.SETTLEMENT_ENGINE_API_KEY || 'default-key',
        timeout: 10000,
        retryAttempts: 3
      };

      const webhookConfig = {
        secretKey: squareConfig.webhookSignatureKey,
        algorithm: 'sha256',
        timeout: 30000,
        maxRetries: 3,
        replayWindow: 300
      };

      const squareAdapter = new SquareAPIAdapter(
        squareConfig,
        settlementEngineConfig,
        webhookConfig
      );

      this.registerGateway('square', squareAdapter, true, 3, {
        type: 'api_key',
        supportedMethods: ['card', 'apple_pay', 'google_pay'],
        supportedCurrencies: ['USD', 'EUR', 'GBP', 'CAD', 'AUD'],
        processingTime: 'instant',
        fees: { percentage: 2.6, fixed: 0.10 }
      });
    }
  }

  /**
   * Register a payment gateway
   */
  registerGateway(
    name: string,
    adapter: IPaymentGateway,
    enabled: boolean,
    priority: number,
    config: any
  ): void {
    this.gateways.set(name, {
      name,
      adapter,
      enabled,
      priority,
      credentials: {},
      config
    });

    // Maintain fallback order based on priority
    this.fallbackOrder = Array.from(this.gateways.values())
      .filter(g => g.enabled)
      .sort((a, b) => a.priority - b.priority)
      .map(g => g.name);
  }

  /**
   * Process payment with automatic fallback
   */
  async processPayment(request: BasePaymentRequest): Promise<PaymentResponse> {
    const errors: any[] = [];

    // Try gateways in fallback order
    for (const gatewayName of this.fallbackOrder) {
      const gateway = this.gateways.get(gatewayName);
      if (!gateway || !gateway.enabled) continue;

      try {
        console.log(`Attempting payment with ${gatewayName}`);
        const response = await gateway.adapter.processPayment(request);
        
        if (response.status === PaymentStatus.SUCCEEDED) {
          console.log(`Payment successful with ${gatewayName}`);
          return response;
        } else if (response.status !== PaymentStatus.FAILED) {
          // Non-terminal failure, try next gateway
          errors.push({ gateway: gatewayName, error: response.error });
          continue;
        } else {
          // Terminal failure, try next gateway
          errors.push({ gateway: gatewayName, error: response.error });
          continue;
        }
      } catch (error) {
        console.error(`Payment failed with ${gatewayName}:`, error);
        errors.push({ gateway: gatewayName, error: { message: error.message } });
        continue;
      }
    }

    // All gateways failed
    return {
      id: this.generateFallbackId(),
      status: PaymentStatus.FAILED,
      amount: request.amount,
      currency: request.currency,
      fees: 0,
      netAmount: 0,
      processedAt: new Date(),
      gatewayResponse: null,
      error: {
        code: 'all_gateways_failed',
        message: 'All payment gateways failed to process payment',
        details: errors,
        type: 'api_error'
      }
    };
  }

  /**
   * Get optimal gateway for payment
   */
  async getOptimalGateway(
    amount: number,
    currency: string,
    paymentMethod: string,
    customerLocation: string
  ): Promise<string | null> {
    const availableGateways = Array.from(this.gateways.values())
      .filter(g => g.enabled)
      .sort((a, b) => a.priority - b.priority);

    for (const gateway of availableGateways) {
      try {
        // Check if gateway supports currency
        if (!gateway.config.supportedCurrencies.includes(currency.toUpperCase())) {
          continue;
        }

        // Check if gateway supports payment method
        if (!gateway.config.supportedMethods.includes(paymentMethod)) {
          continue;
        }

        // Check gateway health
        const health = await gateway.adapter.healthCheck();
        if (health.status !== 'healthy') {
          continue;
        }

        // Check account status
        const accountStatus = await gateway.adapter.verifyAccountStatus();
        if (!accountStatus.valid) {
          continue;
        }

        return gateway.name;
      } catch (error) {
        console.warn(`Gateway ${gateway.name} validation failed:`, error);
        continue;
      }
    }

    return null;
  }

  /**
   * Get all enabled gateways
   */
  getEnabledGateways(): GatewayInstance[] {
    return Array.from(this.gateways.values())
      .filter(g => g.enabled)
      .sort((a, b) => a.priority - b.priority);
  }

  /**
   * Get specific gateway
   */
  getGateway(name: string): GatewayInstance | null {
    return this.gateways.get(name) || null;
  }

  /**
   * Enable/disable gateway
   */
  setGatewayEnabled(name: string, enabled: boolean): void {
    const gateway = this.gateways.get(name);
    if (gateway) {
      gateway.enabled = enabled;
      this.updateFallbackOrder();
    }
  }

  /**
   * Update gateway priority
   */
  setGatewayPriority(name: string, priority: number): void {
    const gateway = this.gateways.get(name);
    if (gateway) {
      gateway.priority = priority;
      this.updateFallbackOrder();
    }
  }

  /**
   * Get consolidated account balance
   */
  async getConsolidatedBalance(): Promise<BalanceInfo[]> {
    const balances: BalanceInfo[] = [];

    for (const gateway of this.getEnabledGateways()) {
      try {
        const gatewayBalances = await gateway.adapter.getAccountBalance();
        balances.push(...gatewayBalances);
      } catch (error) {
        console.warn(`Failed to get balance from ${gateway.name}:`, error);
      }
    }

    return this.consolidateBalances(balances);
  }

  /**
   * Process refund with automatic gateway selection
   */
  async processRefund(request: RefundRequest): Promise<RefundResponse> {
    // First, find which gateway processed the original payment
    const paymentResponse = await this.getPaymentStatus(request.paymentId);
    
    if (!paymentResponse) {
      throw new Error('Original payment not found');
    }

    // Try the original gateway first
    const originalGateway = this.findGatewayByPaymentId(request.paymentId);
    if (originalGateway && originalGateway.enabled) {
      try {
        return await originalGateway.adapter.processRefund(request);
      } catch (error) {
        console.warn(`Refund failed with original gateway ${originalGateway.name}:`, error);
      }
    }

    // Fallback to other gateways
    for (const gateway of this.getEnabledGateways()) {
      try {
        return await gateway.adapter.processRefund(request);
      } catch (error) {
        console.warn(`Refund failed with gateway ${gateway.name}:`, error);
        continue;
      }
    }

    throw new Error('All gateways failed to process refund');
  }

  /**
   * Get payment status from appropriate gateway
   */
  async getPaymentStatus(paymentId: string): Promise<PaymentResponse | null> {
    // Try each gateway to find the payment
    for (const gateway of this.getEnabledGateways()) {
      try {
        const response = await gateway.adapter.getPaymentStatus(paymentId);
        if (response) {
          return response;
        }
      } catch (error) {
        // Payment not found in this gateway, try next
        continue;
      }
    }

    return null;
  }

  /**
   * Handle webhook from any gateway
   */
  async handleWebhook(gatewayName: string, payload: any, signature: string): Promise<WebhookEvent[]> {
    const gateway = this.gateways.get(gatewayName);
    if (!gateway || !gateway.enabled) {
      throw new Error(`Gateway ${gatewayName} not found or disabled`);
    }

    return await gateway.adapter.handleWebhook(payload, signature);
  }

  /**
   * Get consolidated settlement information
   */
  async getConsolidatedSettlements(filters?: any): Promise<SettlementInfo[]> {
    const settlements: SettlementInfo[] = [];

    for (const gateway of this.getEnabledGateways()) {
      try {
        const gatewaySettlements = await gateway.adapter.getSettlements(filters);
        settlements.push(...gatewaySettlements);
      } catch (error) {
        console.warn(`Failed to get settlements from ${gateway.name}:`, error);
      }
    }

    // Sort by date
    return settlements.sort((a, b) => 
      b.scheduledDate.getTime() - a.scheduledDate.getTime()
    );
  }

  /**
   * Get consolidated chargeback information
   */
  async getConsolidatedChargebacks(filters?: any): Promise<ChargebackInfo[]> {
    const chargebacks: ChargebackInfo[] = [];

    for (const gateway of this.getEnabledGateways()) {
      try {
        const gatewayChargebacks = await gateway.adapter.getChargebacks(filters);
        chargebacks.push(...gatewayChargebacks);
      } catch (error) {
        console.warn(`Failed to get chargebacks from ${gateway.name}:`, error);
      }
    }

    return chargebacks;
  }

  /**
   * Get consolidated metrics
   */
  async getConsolidatedMetrics(): Promise<any> {
    const metrics: any = {
      totalGateways: this.getEnabledGateways().length,
      gateways: {},
      overall: {
        totalPayments: 0,
        successRate: 0,
        averageProcessingTime: 0,
        refundRate: 0,
        chargebackRate: 0
      }
    };

    for (const gateway of this.getEnabledGateways()) {
      try {
        const gatewayMetrics = await gateway.adapter.getMetrics();
        metrics.gateways[gateway.name] = gatewayMetrics;
      } catch (error) {
        console.warn(`Failed to get metrics from ${gateway.name}:`, error);
      }
    }

    return metrics;
  }

  /**
   * Perform health check on all gateways
   */
  async performHealthCheck(): Promise<{ [gatewayName: string]: any }> {
    const results: { [gatewayName: string]: any } = {};

    for (const gateway of this.getEnabledGateways()) {
      try {
        const health = await gateway.adapter.healthCheck();
        results[gateway.name] = health;
      } catch (error) {
        results[gateway.name] = {
          status: 'unhealthy',
          error: error.message
        };
      }
    }

    return results;
  }

  /**
   * Start automatic health checks
   */
  private startHealthChecks(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }

    this.healthCheckInterval = setInterval(async () => {
      try {
        const healthResults = await this.performHealthCheck();
        
        for (const [gatewayName, health] of Object.entries(healthResults)) {
          if (health.status === 'unhealthy') {
            console.warn(`Gateway ${gatewayName} is unhealthy:`, health.error);
            // Could implement auto-disable logic here
          }
        }
      } catch (error) {
        console.error('Health check failed:', error);
      }
    }, 60000); // Check every minute
  }

  /**
   * Stop health checks
   */
  stopHealthChecks(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
    }
  }

  // Helper methods
  private updateFallbackOrder(): void {
    this.fallbackOrder = Array.from(this.gateways.values())
      .filter(g => g.enabled)
      .sort((a, b) => a.priority - b.priority)
      .map(g => g.name);
  }

  private consolidateBalances(balances: BalanceInfo[]): BalanceInfo[] {
    const currencyMap: Map<string, BalanceInfo> = new Map();

    for (const balance of balances) {
      const existing = currencyMap.get(balance.currency);
      if (existing) {
        existing.available += balance.available;
        existing.pending += balance.pending;
        existing.reserved += balance.reserved;
        existing.lastUpdated = new Date();
      } else {
        currencyMap.set(balance.currency, { ...balance });
      }
    }

    return Array.from(currencyMap.values());
  }

  private findGatewayByPaymentId(paymentId: string): GatewayInstance | null {
    for (const gateway of this.getEnabledGateways()) {
      try {
        // This is a simplified check - in reality, we'd need better tracking
        if (paymentId.startsWith(this.getGatewayPrefix(gateway.name))) {
          return gateway;
        }
      } catch (error) {
        continue;
      }
    }
    return null;
  }

  private getGatewayPrefix(gatewayName: string): string {
    const prefixes: { [key: string]: string } = {
      'stripe': 'pi_',
      'paypal': 'PAY-',
      'square': 'sq0idp-'
    };
    return prefixes[gatewayName] || '';
  }

  private generateFallbackId(): string {
    return `fallback_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Cleanup resources
   */
  destroy(): void {
    this.stopHealthChecks();
    this.gateways.clear();
  }
}