/**
 * Base Adapter Interface for E-commerce Platform Adapters
 * Provides a unified interface for all e-commerce platform integrations
 */

import {
  AuthResult,
  Product,
  Order,
  PaymentData,
  PaymentResult,
  WebhookPayload,
  WebhookResult,
  BalanceVerification,
  Transaction,
  ComplianceResult,
  ProductQuery,
  OrderQuery,
  OAuthConfig,
  RateLimitConfig,
  SecurityConfig
} from './types';

export interface EcommerceAdapter {
  // Platform identification
  readonly platform: string;
  readonly version: string;

  // Authentication & Authorization
  authenticate(credentials: OAuthConfig): Promise<AuthResult>;
  refreshToken(refreshToken: string): Promise<AuthResult>;
  revokeToken(accessToken: string): Promise<boolean>;
  verifyCredentials(): Promise<boolean>;

  // Product Management
  syncProducts(query?: ProductQuery): Promise<Product[]>;
  createProduct(product: Partial<Product>): Promise<Product>;
  updateProduct(productId: string, product: Partial<Product>): Promise<Product>;
  deleteProduct(productId: string): Promise<boolean>;
  getProduct(productId: string): Promise<Product | null>;

  // Order Management
  syncOrders(query?: OrderQuery): Promise<Order[]>;
  createOrder(order: Partial<Order>): Promise<Order>;
  updateOrder(orderId: string, order: Partial<Order>): Promise<Order>;
  getOrder(orderId: string): Promise<Order | null>;
  cancelOrder(orderId: string): Promise<boolean>;

  // Payment Processing
  processPayment(paymentData: PaymentData): Promise<PaymentResult>;
  authorizePayment(paymentData: PaymentData): Promise<PaymentResult>;
  capturePayment(transactionId: string, amount?: number): Promise<PaymentResult>;
  refundPayment(transactionId: string, amount?: number, reason?: string): Promise<PaymentResult>;
  voidPayment(transactionId: string): Promise<PaymentResult>;

  // Webhook Management
  handleWebhook(payload: WebhookPayload, signature?: string): Promise<WebhookResult>;
  verifyWebhookSignature(payload: string, signature: string, secret: string): boolean;
  registerWebhook(endpoint: string, events: string[]): Promise<boolean>;
  unregisterWebhook(webhookId: string): Promise<boolean>;
  listWebhooks(): Promise<any[]>;

  // Real-time Balance Verification
  verifyBalance(accountId: string): Promise<BalanceVerification>;
  getAccountInfo(accountId: string): Promise<any>;
  getTransactionHistory(accountId: string, limit?: number): Promise<any[]>;

  // Compliance & Risk Management
  performComplianceCheck(transaction: Transaction): Promise<ComplianceResult>;
  getRiskScore(customerId: string): Promise<number>;
  checkSanctionsList(identifier: string): Promise<boolean>;
  performKYCCheck(customerId: string): Promise<any>;
  getFraudScore(transaction: Transaction): Promise<number>;

  // Platform-specific features
  getPlatformInfo(): Promise<any>;
  getShopConfig(): Promise<any>;
  updateShopConfig(config: any): Promise<boolean>;

  // Utility methods
  isConnected(): boolean;
  getLastSync(): Date | null;
  healthCheck(): Promise<{ status: string; latency: number }>;
}

/**
 * Abstract Base Adapter Implementation
 */
export abstract class BaseEcommerceAdapter implements EcommerceAdapter {
  abstract readonly platform: string;
  abstract readonly version: string;

  protected config: SecurityConfig;
  protected rateLimitConfig: RateLimitConfig;
  protected lastSync: Date | null = null;
  private connected = false;

  constructor(
    config: SecurityConfig,
    rateLimitConfig: RateLimitConfig = { requestsPerMinute: 100, burstLimit: 20 }
  ) {
    this.config = config;
    this.rateLimitConfig = rateLimitConfig;
  }

  // Abstract methods to be implemented by specific adapters
  abstract authenticate(credentials: OAuthConfig): Promise<AuthResult>;
  abstract syncProducts(query?: ProductQuery): Promise<Product[]>;
  abstract syncOrders(query?: OrderQuery): Promise<Order[]>;
  abstract processPayment(paymentData: PaymentData): Promise<PaymentResult>;
  abstract handleWebhook(payload: WebhookPayload, signature?: string): Promise<WebhookResult>;
  abstract verifyBalance(accountId: string): Promise<BalanceVerification>;
  abstract performComplianceCheck(transaction: Transaction): Promise<ComplianceResult>;

  // Default implementations for common methods
  async refreshToken(refreshToken: string): Promise<AuthResult> {
    throw new Error('Token refresh not implemented for this platform');
  }

  async revokeToken(accessToken: string): Promise<boolean> {
    try {
      // Default implementation - should be overridden by specific adapters
      return true;
    } catch (error) {
      console.error('Error revoking token:', error);
      return false;
    }
  }

  async verifyCredentials(): Promise<boolean> {
    try {
      // Default implementation - test with a simple API call
      return this.connected;
    } catch (error) {
      console.error('Error verifying credentials:', error);
      return false;
    }
  }

  async createProduct(product: Partial<Product>): Promise<Product> {
    throw new Error('Create product not implemented for this platform');
  }

  async updateProduct(productId: string, product: Partial<Product>): Promise<Product> {
    throw new Error('Update product not implemented for this platform');
  }

  async deleteProduct(productId: string): Promise<boolean> {
    throw new Error('Delete product not implemented for this platform');
  }

  async getProduct(productId: string): Promise<Product | null> {
    throw new Error('Get product not implemented for this platform');
  }

  async createOrder(order: Partial<Order>): Promise<Order> {
    throw new Error('Create order not implemented for this platform');
  }

  async updateOrder(orderId: string, order: Partial<Order>): Promise<Order> {
    throw new Error('Update order not implemented for this platform');
  }

  async getOrder(orderId: string): Promise<Order | null> {
    throw new Error('Get order not implemented for this platform');
  }

  async cancelOrder(orderId: string): Promise<boolean> {
    throw new Error('Cancel order not implemented for this platform');
  }

  async authorizePayment(paymentData: PaymentData): Promise<PaymentResult> {
    throw new Error('Authorize payment not implemented for this platform');
  }

  async capturePayment(transactionId: string, amount?: number): Promise<PaymentResult> {
    throw new Error('Capture payment not implemented for this platform');
  }

  async refundPayment(transactionId: string, amount?: number, reason?: string): Promise<PaymentResult> {
    throw new Error('Refund payment not implemented for this platform');
  }

  async voidPayment(transactionId: string): Promise<PaymentResult> {
    throw new Error('Void payment not implemented for this platform');
  }

  async verifyWebhookSignature(payload: string, signature: string, secret: string): boolean {
    // Default implementation - should be overridden by specific adapters
    try {
      // This is a basic implementation - specific platforms have their own verification methods
      return signature.length > 0;
    } catch (error) {
      console.error('Error verifying webhook signature:', error);
      return false;
    }
  }

  async registerWebhook(endpoint: string, events: string[]): Promise<boolean> {
    throw new Error('Register webhook not implemented for this platform');
  }

  async unregisterWebhook(webhookId: string): Promise<boolean> {
    throw new Error('Unregister webhook not implemented for this platform');
  }

  async listWebhooks(): Promise<any[]> {
    throw new Error('List webhooks not implemented for this platform');
  }

  async getAccountInfo(accountId: string): Promise<any> {
    throw new Error('Get account info not implemented for this platform');
  }

  async getTransactionHistory(accountId: string, limit?: number): Promise<any[]> {
    throw new Error('Get transaction history not implemented for this platform');
  }

  async getRiskScore(customerId: string): Promise<number> {
    // Default implementation - return neutral risk score
    return 0.5;
  }

  async checkSanctionsList(identifier: string): Promise<boolean> {
    // Default implementation - assume not in sanctions list
    return false;
  }

  async performKYCCheck(customerId: string): Promise<any> {
    throw new Error('KYC check not implemented for this platform');
  }

  async getFraudScore(transaction: Transaction): Promise<number> {
    // Default implementation - return moderate fraud score
    return 0.3;
  }

  async getPlatformInfo(): Promise<any> {
    return {
      platform: this.platform,
      version: this.version,
      connected: this.connected
    };
  }

  async getShopConfig(): Promise<any> {
    throw new Error('Get shop config not implemented for this platform');
  }

  async updateShopConfig(config: any): Promise<boolean> {
    throw new Error('Update shop config not implemented for this platform');
  }

  // Utility methods
  isConnected(): boolean {
    return this.connected;
  }

  getLastSync(): Date | null {
    return this.lastSync;
  }

  async healthCheck(): Promise<{ status: string; latency: number }> {
    const start = Date.now();
    try {
      await this.verifyCredentials();
      const latency = Date.now() - start;
      return {
        status: this.connected ? 'healthy' : 'unhealthy',
        latency
      };
    } catch (error) {
      const latency = Date.now() - start;
      return {
        status: 'error',
        latency
      };
    }
  }

  // Protected methods for subclasses
  protected setConnected(connected: boolean): void {
    this.connected = connected;
  }

  protected updateLastSync(): void {
    this.lastSync = new Date();
  }

  protected async applyRateLimit(): Promise<void> {
    // Basic rate limiting implementation - should be enhanced with actual rate limiting logic
    // This is a placeholder for rate limiting logic
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}
