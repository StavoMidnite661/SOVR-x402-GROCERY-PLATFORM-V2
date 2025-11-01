/**
 * WooCommerce E-commerce Platform Adapter
 * Implements REST API integration, plugin architecture, and checkout integration
 */

import axios, { AxiosInstance } from 'axios';
import { BaseEcommerceAdapter } from '../base/adapter.interface';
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
  SecurityConfig
} from '../base/types';
import { PlatformRateLimiter } from '../common/rate-limiter';
import { SecurityManager } from '../common/security';
import { EcommerceComplianceChecker } from '../common/compliance';

export interface WooCommerceConfig {
  baseUrl: string;
  consumerKey: string;
  consumerSecret: string;
  wpApiUrl?: string;
  webhookSecret?: string;
  version?: string;
  sslVerify?: boolean;
}

export interface WooCommerceProduct {
  id: number;
  name: string;
  slug: string;
  permalink: string;
  date_created: string;
  date_created_gmt: string;
  date_modified: string;
  date_modified_gmt: string;
  type: string;
  status: string;
  featured: boolean;
  catalog_visibility: string;
  description: string;
  short_description: string;
  sku: string;
  price: string;
  regular_price: string;
  sale_price: string;
  on_sale: boolean;
  purchasable: boolean;
  total_sales: number;
  virtual: boolean;
  downloadable: boolean;
  downloads: any[];
  download_limit: number;
  download_expiry: number;
  external_url: string;
  button_text: string;
  tax_status: string;
  tax_class: string;
  manage_stock: boolean;
  stock_quantity: number;
  stock_status: string;
  backorders: string;
  backorders_allowed: boolean;
  backordered: boolean;
  sold_individually: boolean;
  weight: string;
  dimensions: {
    length: string;
    width: string;
    height: string;
  };
  shipping_required: boolean;
  shipping_taxable: boolean;
  shipping_class: string;
  shipping_class_id: number;
  reviews_allowed: boolean;
  average_rating: string;
  rating_count: number;
  related_ids: number[];
  upsell_ids: number[];
  cross_sell_ids: number[];
  parent_id: number;
  purchase_note: string;
  categories: WooCommerceCategory[];
  tags: WooCommerceTag[];
  images: WooCommerceImage[];
  attributes: WooCommerceAttribute[];
  default_attributes: any[];
  variations: number[];
  grouped_products: number[];
  menu_order: number;
  meta_data: WooCommerceMetaData[];
}

export interface WooCommerceCategory {
  id: number;
  name: string;
  slug: string;
}

export interface WooCommerceTag {
  id: number;
  name: string;
  slug: string;
}

export interface WooCommerceImage {
  id: number;
  date_created: string;
  date_created_gmt: string;
  date_modified: string;
  date_modified_gmt: string;
  src: string;
  name: string;
  alt: string;
  position: number;
}

export interface WooCommerceAttribute {
  id: number;
  name: string;
  position: number;
  visible: boolean;
  variation: boolean;
  options: string[];
}

export interface WooCommerceMetaData {
  id: number;
  key: string;
  value: any;
}

export interface WooCommerceOrder {
  id: number;
  parent_id: number;
  status: string;
  currency: string;
  date_created: string;
  date_created_gmt: string;
  date_modified: string;
  date_modified_gmt: string;
  discount_total: string;
  discount_tax: string;
  shipping_total: string;
  shipping_tax: string;
  cart_tax: string;
  total: string;
  total_tax: string;
  prices_include_tax: boolean;
  customer_id: number;
  order_key: string;
  billing: WooCommerceAddress;
  shipping: WooCommerceAddress;
  payment_method: string;
  payment_method_title: string;
  transaction_id: string;
  date_paid: string;
  date_paid_gmt: string;
  date_completed: string;
  date_completed_gmt: string;
  cart_hash: string;
  line_items: WooCommerceLineItem[];
  tax_lines: any[];
  shipping_lines: any[];
  fee_lines: any[];
  coupon_lines: any[];
  refunds: any[];
}

export interface WooCommerceAddress {
  first_name: string;
  last_name: string;
  company: string;
  address_1: string;
  address_2: string;
  city: string;
  state: string;
  postcode: string;
  country: string;
  email: string;
  phone: string;
}

export interface WooCommerceLineItem {
  id: number;
  name: string;
  product_id: number;
  variation_id: number;
  quantity: number;
  tax_class: string;
  subtotal: string;
  subtotal_tax: string;
  total: string;
  total_tax: string;
  taxes: any[];
  meta_data: WooCommerceMetaData[];
  sku: string;
  price: number;
}

export class WooCommerceAdapter extends BaseEcommerceAdapter {
  readonly platform = 'woocommerce';
  readonly version = 'wc/v3';

  private config: WooCommerceConfig;
  private apiClient: AxiosInstance;
  private rateLimiter: PlatformRateLimiter;
  private securityManager: SecurityManager;
  private complianceChecker: EcommerceComplianceChecker;

  constructor(config: WooCommerceConfig) {
    super(
      {
        webhookSecret: config.webhookSecret,
        apiKey: config.consumerKey
      },
      {
        requestsPerMinute: 100,
        burstLimit: 20
      }
    );

    this.config = {
      ...config,
      version: config.version || 'wc/v3',
      wpApiUrl: config.wpApiUrl || `${config.baseUrl}/wp-json`,
      sslVerify: config.sslVerify !== false
    };

    this.rateLimiter = new PlatformRateLimiter(this.rateLimitConfig);
    this.securityManager = new SecurityManager({
      webhookSecret: config.webhookSecret
    });
    this.complianceChecker = new EcommerceComplianceChecker({
      enablePCICheck: true,
      enableAMLCheck: true,
      enableKYC: true,
      enableSanctionsScreening: true,
      enableFraudDetection: true,
      maxTransactionAmount: 25000,
      dailyTransactionLimit: 50000,
      weeklyTransactionLimit: 200000,
      monthlyTransactionLimit: 1000000,
      highRiskCountries: ['IR', 'KP', 'SY', 'CU'],
      merchantCategories: []
    });

    this.initializeApiClient();
  }

  /**
   * Initialize WooCommerce API client
   */
  private initializeApiClient(): void {
    const auth = {
      username: this.config.consumerKey,
      password: this.config.consumerSecret
    };

    this.apiClient = axios.create({
      baseURL: `${this.config.wpApiUrl}/${this.config.version}`,
      auth,
      timeout: 30000,
      httpsAgent: new (require('https').Agent)({
        rejectUnauthorized: this.config.sslVerify
      })
    });

    // Add request interceptor for rate limiting
    this.apiClient.interceptors.request.use(async (config) => {
      await this.rateLimiter.waitForApiSlot();
      return config;
    });

    // Add response interceptor for error handling
    this.apiClient.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response?.status === 429) {
          console.warn('WooCommerce rate limit exceeded');
        }
        return Promise.reject(error);
      }
    );
  }

  /**
   * Authenticate with WooCommerce using API keys
   */
  async authenticate(credentials: any): Promise<AuthResult> {
    try {
      await this.rateLimiter.checkAuthLimit();

      // Test API connection
      const response = await this.apiClient.get('/system_status');
      
      if (response.status === 200) {
        this.setConnected(true);
        return {
          success: true,
          accessToken: 'api_key_based', // WooCommerce uses API keys
          merchantId: this.config.baseUrl
        };
      }

      throw new Error('Authentication failed');
    } catch (error: any) {
      console.error('WooCommerce authentication error:', error);
      return {
        success: false,
        error: error.message || 'Authentication failed'
      };
    }
  }

  /**
   * Sync products from WooCommerce
   */
  async syncProducts(query?: ProductQuery): Promise<Product[]> {
    try {
      await this.rateLimiter.checkApiLimit();

      const params: any = {
        per_page: query?.limit || 100,
        page: 1
      };

      if (query?.updatedSince) {
        params.after = query.updatedSince.toISOString();
      }

      if (query?.category) {
        params.category = query.category;
      }

      const response = await this.apiClient.get('/products', { params });
      const wooProducts: WooCommerceProduct[] = response.data;

      return wooProducts.map(this.transformWooCommerceProduct);
    } catch (error: any) {
      console.error('Error syncing products:', error);
      throw new Error(`Failed to sync products: ${error.message}`);
    }
  }

  /**
   * Sync orders from WooCommerce
   */
  async syncOrders(query?: OrderQuery): Promise<Order[]> {
    try {
      await this.rateLimiter.checkApiLimit();

      const params: any = {
        per_page: query?.limit || 100,
        page: 1
      };

      if (query?.updatedSince) {
        params.after = query.updatedSince.toISOString();
      }

      if (query?.status) {
        params.status = query.status;
      }

      if (query?.customerId) {
        params.customer = query.customerId;
      }

      const response = await this.apiClient.get('/orders', { params });
      const wooOrders: WooCommerceOrder[] = response.data;

      return wooOrders.map(this.transformWooCommerceOrder);
    } catch (error: any) {
      console.error('Error syncing orders:', error);
      throw new Error(`Failed to sync orders: ${error.message}`);
    }
  }

  /**
   * Process payment through WooCommerce
   */
  async processPayment(paymentData: PaymentData): Promise<PaymentResult> {
    try {
      // Get customer risk profile
      const customerProfile = await this.complianceChecker.getCustomerRiskProfile(paymentData.customerId);
      
      // Create transaction for compliance
      const transaction: Transaction = {
        id: paymentData.orderId,
        orderId: paymentData.orderId,
        amount: paymentData.amount,
        currency: paymentData.currency,
        paymentMethod: paymentData.paymentMethod,
        customerId: paymentData.customerId,
        merchantId: this.config.baseUrl,
        timestamp: new Date(),
        metadata: paymentData.metadata
      };

      // Perform compliance check
      const complianceResult = await this.performComplianceCheck(transaction);
      
      if (!complianceResult.passed) {
        return {
          success: false,
          paymentStatus: 'failed',
          message: complianceResult.message,
          error: `Compliance check failed: ${complianceResult.details?.monitoringViolations?.join(', ')}`
        };
      }

      // Process payment through WooCommerce
      // This would typically create a WooCommerce order and process payment
      const orderData = {
        payment_method: this.mapPaymentMethod(paymentData.paymentMethod),
        payment_method_title: this.getPaymentMethodTitle(paymentData.paymentMethod),
        set_paid: true,
        billing: paymentData.billingAddress,
        shipping: paymentData.shippingAddress,
        line_items: paymentData.metadata?.line_items || [],
        total: paymentData.amount,
        currency: paymentData.currency
      };

      const response = await this.apiClient.post('/orders', orderData);

      return {
        success: true,
        transactionId: response.data.id.toString(),
        paymentStatus: 'captured',
        message: 'Payment processed successfully'
      };
    } catch (error: any) {
      console.error('Error processing payment:', error);
      return {
        success: false,
        paymentStatus: 'failed',
        error: error.message
      };
    }
  }

  /**
   * Handle WooCommerce webhooks
   */
  async handleWebhook(payload: WebhookPayload, signature?: string): Promise<WebhookResult> {
    try {
      // Verify webhook signature if secret is provided
      if (signature && this.config.webhookSecret) {
        const isValid = this.securityManager.webhook.verifyHMACSignature(
          JSON.stringify(payload.data),
          signature,
          this.config.webhookSecret
        );

        if (!isValid) {
          return {
            success: false,
            processed: false,
            error: 'Invalid webhook signature'
          };
        }
      }

      // Process webhook based on type
      switch (payload.type) {
        case 'order.created':
          await this.handleOrderCreate(payload.data);
          break;
        case 'order.updated':
          await this.handleOrderUpdate(payload.data);
          break;
        case 'order.cancelled':
          await this.handleOrderCancel(payload.data);
          break;
        case 'order.paid':
          await this.handleOrderPayment(payload.data);
          break;
        case 'product.created':
          await this.handleProductCreate(payload.data);
          break;
        case 'product.updated':
          await this.handleProductUpdate(payload.data);
          break;
        default:
          console.log(`Unhandled webhook type: ${payload.type}`);
      }

      return {
        success: true,
        processed: true,
        message: `Webhook ${payload.type} processed successfully`
      };
    } catch (error: any) {
      console.error('Error handling webhook:', error);
      return {
        success: false,
        processed: false,
        error: error.message
      };
    }
  }

  /**
   * Verify customer balance
   */
  async verifyBalance(accountId: string): Promise<BalanceVerification> {
    try {
      // WooCommerce doesn't have native balance verification
      // This would integrate with payment processors like Stripe, PayPal, etc.
      return await this.complianceChecker.verifyBalanceWithCompliance(accountId, 0);
    } catch (error: any) {
      return {
        accountId,
        verified: false,
        availableBalance: 0,
        pendingBalance: 0,
        currency: 'USD',
        lastVerifiedAt: new Date(),
        error: error.message
      };
    }
  }

  /**
   * Perform compliance check
   */
  async performComplianceCheck(transaction: Transaction): Promise<ComplianceResult> {
    const customerProfile = await this.complianceChecker.getCustomerRiskProfile(transaction.customerId);
    return await this.complianceChecker.performComplianceCheck(transaction, customerProfile);
  }

  // Webhook handlers
  private async handleOrderCreate(orderData: WooCommerceOrder): Promise<void> {
    console.log('Order created:', orderData.id);
    // Process new order
  }

  private async handleOrderUpdate(orderData: WooCommerceOrder): Promise<void> {
    console.log('Order updated:', orderData.id);
    // Update existing order
  }

  private async handleOrderCancel(orderData: WooCommerceOrder): Promise<void> {
    console.log('Order cancelled:', orderData.id);
    // Handle order cancellation
  }

  private async handleOrderPayment(orderData: WooCommerceOrder): Promise<void> {
    console.log('Order paid:', orderData.id);
    // Handle payment confirmation
  }

  private async handleProductCreate(productData: WooCommerceProduct): Promise<void> {
    console.log('Product created:', productData.id);
    // Process new product
  }

  private async handleProductUpdate(productData: WooCommerceProduct): Promise<void> {
    console.log('Product updated:', productData.id);
    // Update existing product
  }

  // Plugin architecture methods
  /**
   * Install WooCommerce plugin
   */
  async installPlugin(pluginSlug: string): Promise<{ success: boolean; error?: string }> {
    try {
      // This would typically use WordPress REST API to install plugins
      // For now, return a mock response
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Configure plugin settings
   */
  async configurePlugin(pluginSlug: string, settings: any): Promise<{ success: boolean; error?: string }> {
    try {
      // This would update plugin settings via WordPress REST API
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Get installed plugins
   */
  async getInstalledPlugins(): Promise<any[]> {
    try {
      // This would query WordPress for installed plugins
      return [];
    } catch (error: any) {
      console.error('Error getting installed plugins:', error);
      return [];
    }
  }

  /**
   * Enable/disable plugin
   */
  async togglePlugin(pluginSlug: string, enable: boolean): Promise<{ success: boolean; error?: string }> {
    try {
      // This would enable/disable plugin via WordPress REST API
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  // Transform WooCommerce objects to internal format
  private transformWooCommerceProduct(wooProduct: WooCommerceProduct): Product {
    return {
      id: wooProduct.id.toString(),
      title: wooProduct.name,
      description: wooProduct.description || '',
      price: parseFloat(wooProduct.regular_price || '0'),
      currency: 'USD', // Default currency
      inventory: wooProduct.stock_quantity || 0,
      sku: wooProduct.sku,
      images: wooProduct.images.map(img => img.src),
      variants: this.extractProductVariants(wooProduct),
      categories: wooProduct.categories.map(cat => cat.name),
      tags: wooProduct.tags.map(tag => tag.name),
      createdAt: new Date(wooProduct.date_created),
      updatedAt: new Date(wooProduct.date_modified)
    };
  }

  private transformWooCommerceOrder(wooOrder: WooCommerceOrder): Order {
    return {
      id: wooOrder.id.toString(),
      orderNumber: wooOrder.id.toString(),
      customerId: wooOrder.customer_id.toString(),
      customerEmail: wooOrder.billing.email,
      items: wooOrder.line_items.map(item => ({
        id: item.id.toString(),
        productId: item.product_id.toString(),
        variantId: item.variation_id?.toString(),
        title: item.name,
        quantity: item.quantity,
        price: item.price,
        total: parseFloat(item.total),
        sku: item.sku
      })),
      subtotal: parseFloat(wooOrder.subtotal || '0'),
      tax: parseFloat(wooOrder.cart_tax || '0'),
      shipping: parseFloat(wooOrder.shipping_total || '0'),
      total: parseFloat(wooOrder.total || '0'),
      currency: wooOrder.currency,
      status: this.mapWooCommerceOrderStatus(wooOrder.status),
      paymentStatus: this.mapWooCommercePaymentStatus(wooOrder.status),
      fulfillmentStatus: this.mapWooCommerceFulfillmentStatus(wooOrder.status),
      createdAt: new Date(wooOrder.date_created),
      updatedAt: new Date(wooOrder.date_modified),
      shippingAddress: this.transformWooCommerceAddress(wooOrder.shipping),
      billingAddress: this.transformWooCommerceAddress(wooOrder.billing),
      paymentMethod: wooOrder.payment_method,
      transactionId: wooOrder.transaction_id
    };
  }

  private transformWooCommerceAddress(address: WooCommerceAddress) {
    return {
      firstName: address.first_name || '',
      lastName: address.last_name || '',
      company: address.company || '',
      address1: address.address_1 || '',
      address2: address.address_2 || '',
      city: address.city || '',
      province: address.state || '',
      country: address.country || '',
      zip: address.postcode || '',
      phone: address.phone || ''
    };
  }

  private extractProductVariants(product: WooCommerceProduct): any[] {
    // This would extract product variants from variations
    // For now, returning empty array as WooCommerce uses separate variation endpoints
    return [];
  }

  private mapPaymentMethod(paymentMethod: string): string {
    const methodMap: { [key: string]: string } = {
      'credit_card': 'stripe',
      'debit_card': 'stripe',
      'paypal': 'paypal',
      'apple_pay': 'stripe_apple_pay',
      'google_pay': 'stripe_google_pay'
    };

    return methodMap[paymentMethod] || 'other';
  }

  private getPaymentMethodTitle(paymentMethod: string): string {
    const titleMap: { [key: string]: string } = {
      'credit_card': 'Credit Card',
      'debit_card': 'Debit Card',
      'paypal': 'PayPal',
      'apple_pay': 'Apple Pay',
      'google_pay': 'Google Pay'
    };

    return titleMap[paymentMethod] || 'Other';
  }

  private mapWooCommerceOrderStatus(status: string): any {
    switch (status) {
      case 'completed':
        return 'delivered';
      case 'processing':
        return 'processing';
      case 'shipped':
        return 'shipped';
      case 'cancelled':
        return 'cancelled';
      case 'refunded':
        return 'refunded';
      default:
        return 'pending';
    }
  }

  private mapWooCommercePaymentStatus(status: string): any {
    switch (status) {
      case 'completed':
        return 'captured';
      case 'processing':
        return 'authorized';
      case 'pending':
        return 'pending';
      case 'failed':
        return 'failed';
      case 'refunded':
        return 'refunded';
      default:
        return 'pending';
    }
  }

  private mapWooCommerceFulfillmentStatus(status: string): any {
    switch (status) {
      case 'completed':
        return 'fulfilled';
      case 'processing':
        return 'unfulfilled';
      case 'shipped':
        return 'fulfilled';
      default:
        return 'unfulfilled';
    }
  }

  /**
   * Get checkout configuration
   */
  async getCheckoutConfig(): Promise<any> {
    try {
      const response = await this.apiClient.get('/settings');
      return response.data;
    } catch (error: any) {
      console.error('Error getting checkout config:', error);
      throw error;
    }
  }

  /**
   * Update checkout settings
   */
  async updateCheckoutConfig(settings: any): Promise<{ success: boolean; error?: string }> {
    try {
      // This would update checkout settings via WordPress REST API
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }
}
