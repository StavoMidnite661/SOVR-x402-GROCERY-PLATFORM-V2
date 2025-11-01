/**
 * Shopify E-commerce Platform Adapter
 * Implements OAuth, webhook handling, product sync, order processing, and payment integration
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
  OAuthConfig
} from '../base/types';
import { PlatformRateLimiter } from '../common/rate-limiter';
import { SecurityManager } from '../common/security';
import { EcommerceComplianceChecker, ComplianceConfig } from '../common/compliance';

export interface ShopifyConfig extends OAuthConfig {
  shopDomain: string;
  apiVersion?: string;
  webhookSecret: string;
  accessToken?: string;
}

export interface ShopifyProduct {
  id: number;
  title: string;
  body_html: string;
  vendor: string;
  product_type: string;
  created_at: string;
  updated_at: string;
  published_at: string;
  template_suffix: string;
  status: string;
  published_scope: string;
  tags: string;
  admin_graphql_api_id: string;
  variants: ShopifyVariant[];
  options: ShopifyOption[];
  images: ShopifyImage[];
  image: ShopifyImage;
}

export interface ShopifyVariant {
  id: number;
  product_id: number;
  title: string;
  price: string;
  sku: string;
  position: number;
  inventory_policy: string;
  compare_at_price: string;
  fulfillment_service: string;
  inventory_management: string;
  option1: string;
  option2: string;
  option3: string;
  created_at: string;
  updated_at: string;
  taxable: boolean;
  barcode: string;
  grams: number;
  image_id: number;
  weight: number;
  weight_unit: string;
  inventory_item_id: number;
  inventory_quantity: number;
  old_inventory_quantity: number;
  requires_shipping: boolean;
  admin_graphql_api_id: string;
}

export interface ShopifyOption {
  id: number;
  product_id: number;
  name: string;
  position: number;
  values: string[];
}

export interface ShopifyImage {
  id: number;
  product_id: number;
  position: number;
  created_at: string;
  updated_at: string;
  alt: string;
  width: number;
  height: number;
  src: string;
  variant_ids: number[];
  admin_graphql_api_id: string;
}

export interface ShopifyOrder {
  id: number;
  email: string;
  closed_at: string;
  created_at: string;
  updated_at: string;
  number: number;
  note: string;
  token: string;
  gateway: string;
  test: boolean;
  total_price: string;
  subtotal_price: string;
  total_weight: number;
  total_tax: string;
  taxes_included: boolean;
  currency: string;
  financial_status: string;
  confirmed: boolean;
  total_discounts: string;
  total_line_items_price: string;
  line_items: ShopifyLineItem[];
  fulfillment_status: string;
  billing_address: ShopifyAddress;
  shipping_address: ShopifyAddress;
  customer: ShopifyCustomer;
  admin_graphql_api_id: string;
}

export interface ShopifyLineItem {
  id: number;
  variant_id: number;
  title: string;
  quantity: number;
  sku: string;
  variant_title: string;
  vendor: number;
  fulfillment_service: string;
  product_id: number;
  requires_shipping: boolean;
  taxable: boolean;
  gift_card: boolean;
  name: string;
  variant_inventory_management: string;
  properties: any[];
  product_exists: boolean;
  fulfillable_quantity: number;
  grams: number;
  price: string;
  total_discount: string;
  fulfillment_status: string;
  admin_graphql_api_id: string;
}

export interface ShopifyAddress {
  first_name: string;
  address1: string;
  phone: string;
  city: string;
  zip: string;
  province: string;
  country: string;
  last_name: string;
  address2: string;
  company: string;
  latitude: number;
  longitude: number;
  name: string;
  country_code: string;
  province_code: string;
}

export interface ShopifyCustomer {
  id: number;
  email: string;
  accepts_marketing: boolean;
  created_at: string;
  updated_at: string;
  first_name: string;
  last_name: string;
  orders_count: number;
  state: string;
  total_spent: string;
  last_order_id: number;
  note: string;
  verified_email: boolean;
  phone: string;
  tags: string;
}

export class ShopifyAdapter extends BaseEcommerceAdapter {
  readonly platform = 'shopify';
  readonly version = '2023-10';

  private config: ShopifyConfig;
  private apiClient: AxiosInstance;
  private rateLimiter: PlatformRateLimiter;
  private securityManager: SecurityManager;
  private complianceChecker: EcommerceComplianceChecker;

  constructor(config: ShopifyConfig) {
    super(
      {
        webhookSecret: config.webhookSecret,
        oauthStateSecret: config.clientSecret
      },
      {
        requestsPerMinute: 40, // Shopify's limit
        burstLimit: 10
      }
    );

    this.config = {
      ...config,
      apiVersion: config.apiVersion || '2023-10'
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
      maxTransactionAmount: 50000,
      dailyTransactionLimit: 100000,
      weeklyTransactionLimit: 500000,
      monthlyTransactionLimit: 2000000,
      highRiskCountries: ['IR', 'KP', 'SY', 'CU'],
      merchantCategories: []
    });

    this.initializeApiClient();
  }

  /**
   * Initialize API client with authentication
   */
  private initializeApiClient(): void {
    this.apiClient = axios.create({
      baseURL: `https://${this.config.shopDomain}/admin/api/${this.config.apiVersion}`,
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': this.config.accessToken || ''
      },
      timeout: 30000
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
          console.warn('Shopify rate limit exceeded');
        }
        return Promise.reject(error);
      }
    );
  }

  /**
   * OAuth2 authentication for Shopify
   */
  async authenticate(credentials: OAuthConfig): Promise<AuthResult> {
    try {
      await this.rateLimiter.checkAuthLimit();

      const tokenResponse = await axios.post(
        this.config.tokenUrl,
        {
          grant_type: 'authorization_code',
          code: (credentials as any).code,
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret
        },
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          }
        }
      );

      const { access_token, refresh_token, expires_in, shop } = tokenResponse.data;

      this.config.accessToken = access_token;
      this.initializeApiClient();
      this.setConnected(true);

      return {
        success: true,
        accessToken: access_token,
        refreshToken: refresh_token,
        expiresAt: new Date(Date.now() + expires_in * 1000),
        merchantId: shop
      };
    } catch (error: any) {
      console.error('Shopify authentication error:', error);
      return {
        success: false,
        error: error.message || 'Authentication failed'
      };
    }
  }

  /**
   * Sync products from Shopify
   */
  async syncProducts(query?: ProductQuery): Promise<Product[]> {
    try {
      await this.rateLimiter.checkApiLimit();

      const params: any = {
        limit: query?.limit || 250
      };

      if (query?.updatedSince) {
        params.updated_at_min = query.updatedSince.toISOString();
      }

      if (query?.createdSince) {
        params.created_at_min = query.createdSince.toISOString();
      }

      const response = await this.apiClient.get('/products.json', { params });
      const shopifyProducts: ShopifyProduct[] = response.data.products;

      return shopifyProducts.map(this.transformShopifyProduct);
    } catch (error: any) {
      console.error('Error syncing products:', error);
      throw new Error(`Failed to sync products: ${error.message}`);
    }
  }

  /**
   * Sync orders from Shopify
   */
  async syncOrders(query?: OrderQuery): Promise<Order[]> {
    try {
      await this.rateLimiter.checkApiLimit();

      const params: any = {
        limit: query?.limit || 250
      };

      if (query?.updatedSince) {
        params.updated_at_min = query.updatedSince.toISOString();
      }

      if (query?.createdSince) {
        params.created_at_min = query.createdAt?.toISOString();
      }

      if (query?.status) {
        params.status = query.status;
      }

      const response = await this.apiClient.get('/orders.json', { params });
      const shopifyOrders: ShopifyOrder[] = response.data.orders;

      return shopifyOrders.map(this.transformShopifyOrder);
    } catch (error: any) {
      console.error('Error syncing orders:', error);
      throw new Error(`Failed to sync orders: ${error.message}`);
    }
  }

  /**
   * Process payment through Shopify
   */
  async processPayment(paymentData: PaymentData): Promise<PaymentResult> {
    try {
      // Get customer risk profile for compliance
      const customerProfile = await this.complianceChecker.getCustomerRiskProfile(paymentData.customerId);
      
      // Create transaction for compliance check
      const transaction: Transaction = {
        id: paymentData.orderId,
        orderId: paymentData.orderId,
        amount: paymentData.amount,
        currency: paymentData.currency,
        paymentMethod: paymentData.paymentMethod,
        customerId: paymentData.customerId,
        merchantId: this.config.shopDomain,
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

      // Process payment through Shopify's payment gateway
      // Note: Shopify typically handles payments externally (Stripe, PayPal, etc.)
      // This is a simplified implementation

      return {
        success: true,
        transactionId: `shopify_${Date.now()}`,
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
   * Handle Shopify webhooks
   */
  async handleWebhook(payload: WebhookPayload, signature?: string): Promise<WebhookResult> {
    try {
      // Verify webhook signature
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
        case 'orders/create':
          await this.handleOrderCreate(payload.data);
          break;
        case 'orders/updated':
          await this.handleOrderUpdate(payload.data);
          break;
        case 'orders/cancelled':
          await this.handleOrderCancel(payload.data);
          break;
        case 'orders/paid':
          await this.handleOrderPayment(payload.data);
          break;
        case 'products/create':
          await this.handleProductCreate(payload.data);
          break;
        case 'products/update':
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
      // Shopify doesn't have native balance verification
      // This would typically integrate with payment processors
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
  private async handleOrderCreate(orderData: ShopifyOrder): Promise<void> {
    console.log('Order created:', orderData.id);
    // Process new order
  }

  private async handleOrderUpdate(orderData: ShopifyOrder): Promise<void> {
    console.log('Order updated:', orderData.id);
    // Update existing order
  }

  private async handleOrderCancel(orderData: ShopifyOrder): Promise<void> {
    console.log('Order cancelled:', orderData.id);
    // Handle order cancellation
  }

  private async handleOrderPayment(orderData: ShopifyOrder): Promise<void> {
    console.log('Order paid:', orderData.id);
    // Handle payment confirmation
  }

  private async handleProductCreate(productData: ShopifyProduct): Promise<void> {
    console.log('Product created:', productData.id);
    // Process new product
  }

  private async handleProductUpdate(productData: ShopifyProduct): Promise<void> {
    console.log('Product updated:', productData.id);
    // Update existing product
  }

  // Transform Shopify objects to internal format
  private transformShopifyProduct(shopifyProduct: ShopifyProduct): Product {
    return {
      id: shopifyProduct.id.toString(),
      title: shopifyProduct.title,
      description: shopifyProduct.body_html || '',
      price: parseFloat(shopifyProduct.variants[0]?.price || '0'),
      currency: 'USD', // Default currency
      inventory: shopifyProduct.variants[0]?.inventory_quantity || 0,
      sku: shopifyProduct.variants[0]?.sku || '',
      images: shopifyProduct.images.map(img => img.src),
      variants: shopifyProduct.variants.map(variant => ({
        id: variant.id.toString(),
        title: variant.title,
        price: parseFloat(variant.price),
        inventory: variant.inventory_quantity,
        sku: variant.sku,
        attributes: {
          option1: variant.option1 || '',
          option2: variant.option2 || '',
          option3: variant.option3 || ''
        }
      })),
      categories: [shopifyProduct.product_type].filter(Boolean),
      tags: shopifyProduct.tags ? shopifyProduct.tags.split(',').map(tag => tag.trim()) : [],
      createdAt: new Date(shopifyProduct.created_at),
      updatedAt: new Date(shopifyProduct.updated_at)
    };
  }

  private transformShopifyOrder(shopifyOrder: ShopifyOrder): Order {
    return {
      id: shopifyOrder.id.toString(),
      orderNumber: shopifyOrder.number.toString(),
      customerId: shopifyOrder.customer?.id?.toString() || '',
      customerEmail: shopifyOrder.email,
      items: shopifyOrder.line_items.map(item => ({
        id: item.id.toString(),
        productId: item.product_id.toString(),
        variantId: item.variant_id.toString(),
        title: item.title,
        quantity: item.quantity,
        price: parseFloat(item.price),
        total: parseFloat(item.price) * item.quantity,
        sku: item.sku
      })),
      subtotal: parseFloat(shopifyOrder.subtotal_price || '0'),
      tax: parseFloat(shopifyOrder.total_tax || '0'),
      shipping: 0, // Not provided in order object
      total: parseFloat(shopifyOrder.total_price || '0'),
      currency: shopifyOrder.currency,
      status: this.mapShopifyOrderStatus(shopifyOrder.financial_status),
      paymentStatus: this.mapShopifyPaymentStatus(shopifyOrder.financial_status),
      fulfillmentStatus: this.mapShopifyFulfillmentStatus(shopifyOrder.fulfillment_status),
      createdAt: new Date(shopifyOrder.created_at),
      updatedAt: new Date(shopifyOrder.updated_at),
      shippingAddress: this.transformShopifyAddress(shopifyOrder.shipping_address),
      billingAddress: this.transformShopifyAddress(shopifyOrder.billing_address),
      paymentMethod: shopifyOrder.gateway || 'unknown'
    };
  }

  private transformShopifyAddress(shopifyAddress: ShopifyAddress | null) {
    if (!shopifyAddress) {
      return {
        firstName: '',
        lastName: '',
        address1: '',
        city: '',
        country: '',
        zip: ''
      };
    }

    return {
      firstName: shopifyAddress.first_name || '',
      lastName: shopifyAddress.last_name || '',
      address1: shopifyAddress.address1 || '',
      address2: shopifyAddress.address2 || '',
      city: shopifyAddress.city || '',
      province: shopifyAddress.province || '',
      country: shopifyAddress.country || '',
      zip: shopifyAddress.zip || '',
      phone: shopifyAddress.phone || ''
    };
  }

  private mapShopifyOrderStatus(financialStatus: string): any {
    switch (financialStatus) {
      case 'paid':
        return 'processing';
      case 'pending':
        return 'pending';
      case 'refunded':
        return 'refunded';
      case 'voided':
        return 'cancelled';
      default:
        return 'pending';
    }
  }

  private mapShopifyPaymentStatus(financialStatus: string): any {
    switch (financialStatus) {
      case 'paid':
        return 'captured';
      case 'pending':
        return 'pending';
      case 'refunded':
        return 'refunded';
      case 'voided':
        return 'failed';
      default:
        return 'pending';
    }
  }

  private mapShopifyFulfillmentStatus(fulfillmentStatus: string | null): any {
    if (!fulfillmentStatus) {
      return 'unfulfilled';
    }

    switch (fulfillmentStatus) {
      case 'fulfilled':
        return 'fulfilled';
      case 'partial':
        return 'partial';
      default:
        return 'unfulfilled';
    }
  }
}
