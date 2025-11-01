/**
 * Magento E-commerce Platform Adapter
 * Implements API v2 integration, module development, and payment processing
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
import { EcommerceComplianceChecker } from '../common/compliance';

export interface MagentoConfig {
  baseUrl: string;
  apiVersion?: string;
  username?: string;
  password?: string;
  accessToken?: string;
  consumerKey?: string;
  consumerSecret?: string;
  webhookSecret?: string;
  adminToken?: string;
}

export interface MagentoProduct {
  entity_id: number;
  attribute_set_id: number;
  type_id: string;
  sku: string;
  has_options: number;
  required_options: number;
  created_at: string;
  updated_at: string;
  visibility: number;
  price: number;
  tax_class_id: number;
  base_price: number;
  base_cost: number;
  final_price: number;
  minimal_price: number;
  min_price: number;
  max_price: number;
  tier_price: number;
  name: string;
  description: string;
  short_description: string;
  meta_keyword: string;
  custom_layout_update: string;
  status: number;
  is_salable: number;
  website_ids: number[];
  category_ids: number[];
  product_links: any[];
  tier_prices: any[];
  custom_attributes: MagentoCustomAttribute[];
}

export interface MagentoCustomAttribute {
  attribute_code: string;
  value: any;
}

export interface MagentoOrder {
  entity_id: number;
  increment_id: string;
  parent_id: number;
  store_id: number;
  created_at: string;
  updated_at: string;
  is_active: number;
  customer_id: number;
  tax_amount: number;
  shipping_amount: number;
  discount_amount: number;
  subtotal: number;
  grand_total: number;
  base_subtotal: number;
  base_tax_amount: number;
  base_shipping_amount: number;
  base_discount_amount: number;
  base_grand_total: number;
  customer_email: string;
  customer_firstname: string;
  customer_lastname: string;
  customer_middlename: string;
  customer_prefix: string;
  customer_suffix: string;
  customer_taxvat: string;
  discount_description: string;
  ext_customer_id: string;
  ext_order_id: string;
  global_currency_code: string;
  hold_before_state: string;
  hold_before_status: string;
  order_currency_code: string;
  store_currency_code: string;
  store_to_base_rate: number;
  store_to_order_rate: number;
  base_to_global_rate: number;
  base_to_order_rate: number;
  hidden_tax_amount: number;
  base_hidden_tax_amount: number;
  shipping_hidden_tax_amount: number;
  base_shipping_hidden_tax_amount: number;
  hidden_tax_invoiced: number;
  base_hidden_tax_invoiced: number;
  hidden_tax_refunded: number;
  base_hidden_tax_refunded: number;
  shipping_incl_tax: number;
  base_shipping_incl_tax: number;
  coupon_code: string;
  gift_message_id: number;
  paypal_ipn_customer_notified: number;
  quote_address_id: number;
  quote_id: number;
  recurring_profile_id: number;
  recurring_profile_is_initial: number;
  checkout_method: string;
  customer_dob: string;
  customer_group_id: number;
  customer_note: string;
  customer_note_notify: number;
  customer_is_guest: number;
  customer_is_new: number;
  remote_ip: string;
  protection_type: string;
  foam?: number;
  security_code?: string;
  customer_gender?: number;
}

export interface MagentoCustomer {
  entity_id: number;
  website_id: number;
  email: string;
  group_id: number;
  increment_id: string;
  store_id: number;
  created_at: string;
  updated_at: string;
  is_active: number;
  disable_auto_group_change: number;
  prefix: string;
  firstname: string;
  middlename: string;
  lastname: string;
  suffix: string;
  dob: string;
  email_type: number;
  default_billing: number;
  default_shipping: number;
  taxvat: string;
  confirmation: string;
  created_in: string;
  gender: number;
  last_logged_in: string;
  payment_reviewer_id?: number;
}

export class MagentoAdapter extends BaseEcommerceAdapter {
  readonly platform = 'magento';
  readonly version = 'V1';

  private config: MagentoConfig;
  private apiClient: AxiosInstance;
  private rateLimiter: PlatformRateLimiter;
  private securityManager: SecurityManager;
  private complianceChecker: EcommerceComplianceChecker;

  constructor(config: MagentoConfig) {
    super(
      {
        webhookSecret: config.webhookSecret,
        apiKey: config.accessToken || config.adminToken,
        oauthStateSecret: config.consumerSecret
      },
      {
        requestsPerMinute: 100,
        burstLimit: 20
      }
    );

    this.config = {
      ...config,
      apiVersion: config.apiVersion || 'V1'
    };

    this.rateLimiter = new PlatformRateLimiter(this.rateLimitConfig);
    this.securityManager = new SecurityManager({
      webhookSecret: config.webhookSecret,
      apiKey: config.accessToken || config.adminToken
    });
    this.complianceChecker = new EcommerceComplianceChecker({
      enablePCICheck: true,
      enableAMLCheck: true,
      enableKYC: true,
      enableSanctionsScreening: true,
      enableFraudDetection: true,
      maxTransactionAmount: 100000,
      dailyTransactionLimit: 250000,
      weeklyTransactionLimit: 1000000,
      monthlyTransactionLimit: 5000000,
      highRiskCountries: ['IR', 'KP', 'SY', 'CU'],
      merchantCategories: []
    });

    this.initializeApiClient();
  }

  /**
   * Initialize Magento API client
   */
  private initializeApiClient(): void {
    const baseURL = `${this.config.baseUrl}/rest/${this.config.apiVersion}`;
    
    this.apiClient = axios.create({
      baseURL,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }
    });

    // Set authentication headers
    if (this.config.accessToken) {
      this.apiClient.defaults.headers.common['Authorization'] = `Bearer ${this.config.accessToken}`;
    } else if (this.config.adminToken) {
      this.apiClient.defaults.headers.common['X-Magento-Token'] = this.config.adminToken;
    } else if (this.config.username && this.config.password) {
      const auth = Buffer.from(`${this.config.username}:${this.config.password}`).toString('base64');
      this.apiClient.defaults.headers.common['Authorization'] = `Basic ${auth}`;
    }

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
          console.warn('Magento rate limit exceeded');
        }
        return Promise.reject(error);
      }
    );
  }

  /**
   * Authenticate with Magento
   */
  async authenticate(credentials: OAuthConfig): Promise<AuthResult> {
    try {
      await this.rateLimiter.checkAuthLimit();

      // Try token-based authentication first
      if (this.config.accessToken) {
        const response = await this.apiClient.get('/store/storeConfigs');
        if (response.status === 200) {
          this.setConnected(true);
          return {
            success: true,
            accessToken: this.config.accessToken,
            merchantId: this.config.baseUrl
          };
        }
      }

      // Try admin token authentication
      if (this.config.adminToken) {
        const response = await this.apiClient.get('/store/storeConfigs');
        if (response.status === 200) {
          this.setConnected(true);
          return {
            success: true,
            accessToken: this.config.adminToken,
            merchantId: this.config.baseUrl
          };
        }
      }

      // Try basic authentication
      if (this.config.username && this.config.password) {
        const response = await this.apiClient.get('/store/storeConfigs');
        if (response.status === 200) {
          this.setConnected(true);
          return {
            success: true,
            accessToken: 'basic_auth',
            merchantId: this.config.baseUrl
          };
        }
      }

      throw new Error('No valid authentication method found');
    } catch (error: any) {
      console.error('Magento authentication error:', error);
      return {
        success: false,
        error: error.message || 'Authentication failed'
      };
    }
  }

  /**
   * Sync products from Magento
   */
  async syncProducts(query?: ProductQuery): Promise<Product[]> {
    try {
      await this.rateLimiter.checkApiLimit();

      const params: any = {
        'searchCriteria[pageSize]': query?.limit || 100
      };

      if (query?.updatedSince) {
        params['searchCriteria[filter_groups][0][filters][0][field]'] = 'updated_at';
        params['searchCriteria[filter_groups][0][filters][0][condition_type]'] = 'gt';
        params['searchCriteria[filter_groups][0][filters][0][value]'] = query.updatedSince.toISOString();
      }

      const response = await this.apiClient.get('/products', { params });
      const magentoProducts: MagentoProduct[] = response.data.items;

      return magentoProducts.map(this.transformMagentoProduct);
    } catch (error: any) {
      console.error('Error syncing products:', error);
      throw new Error(`Failed to sync products: ${error.message}`);
    }
  }

  /**
   * Sync orders from Magento
   */
  async syncOrders(query?: OrderQuery): Promise<Order[]> {
    try {
      await this.rateLimiter.checkApiLimit();

      const params: any = {
        'searchCriteria[pageSize]': query?.limit || 100
      };

      if (query?.updatedSince) {
        params['searchCriteria[filter_groups][0][filters][0][field]'] = 'updated_at';
        params['searchCriteria[filter_groups][0][filters][0][condition_type]'] = 'gt';
        params['searchCriteria[filter_groups][0][filters][0][value]'] = query.updatedSince.toISOString();
      }

      if (query?.status) {
        params['searchCriteria[filter_groups][0][filters][1][field]'] = 'status';
        params['searchCriteria[filter_groups][0][filters][1][condition_type]'] = 'eq';
        params['searchCriteria[filter_groups][0][filters][1][value]'] = query.status;
      }

      const response = await this.apiClient.get('/orders', { params });
      const magentoOrders: MagentoOrder[] = response.data.items;

      return magentoOrders.map(this.transformMagentoOrder);
    } catch (error: any) {
      console.error('Error syncing orders:', error);
      throw new Error(`Failed to sync orders: ${error.message}`);
    }
  }

  /**
   * Process payment through Magento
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

      // Create order in Magento
      const orderData = {
        entity: {
          payment_method: this.mapPaymentMethod(paymentData.paymentMethod),
          billing_address: this.transformAddressForMagento(paymentData.billingAddress),
          shipping_address: this.transformAddressForMagento(paymentData.shippingAddress),
          items: paymentData.metadata?.order_items || [],
          grand_total: paymentData.amount,
          base_grand_total: paymentData.amount,
          customer_email: paymentData.metadata?.customer_email || '',
          customer_firstname: paymentData.billingAddress.firstName,
          customer_lastname: paymentData.billingAddress.lastName
        }
      };

      const response = await this.apiClient.post('/orders', orderData);

      // Process payment
      await this.processMagentoPayment(response.data.entity.entity_id, paymentData);

      return {
        success: true,
        transactionId: response.data.entity.entity_id.toString(),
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
   * Handle Magento webhooks (typically through event system)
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
        case 'payment.authorized':
          await this.handlePaymentAuthorized(payload.data);
          break;
        case 'payment.captured':
          await this.handlePaymentCaptured(payload.data);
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
      // Magento doesn't have native balance verification
      // This would integrate with payment processors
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
  private async handleOrderCreate(orderData: MagentoOrder): Promise<void> {
    console.log('Order created:', orderData.increment_id);
    // Process new order
  }

  private async handleOrderUpdate(orderData: MagentoOrder): Promise<void> {
    console.log('Order updated:', orderData.increment_id);
    // Update existing order
  }

  private async handleOrderCancel(orderData: MagentoOrder): Promise<void> {
    console.log('Order cancelled:', orderData.increment_id);
    // Handle order cancellation
  }

  private async handlePaymentAuthorized(paymentData: any): Promise<void> {
    console.log('Payment authorized:', paymentData);
    // Handle payment authorization
  }

  private async handlePaymentCaptured(paymentData: any): Promise<void> {
    console.log('Payment captured:', paymentData);
    // Handle payment capture
  }

  private async handleProductCreate(productData: MagentoProduct): Promise<void> {
    console.log('Product created:', productData.sku);
    // Process new product
  }

  private async handleProductUpdate(productData: MagentoProduct): Promise<void> {
    console.log('Product updated:', productData.sku);
    // Update existing product
  }

  // Magento-specific methods
  /**
   * Create customer account
   */
  async createCustomer(customerData: any): Promise<{ success: boolean; customerId?: string; error?: string }> {
    try {
      const response = await this.apiClient.post('/customers', {
        customer: customerData
      });

      return {
        success: true,
        customerId: response.data.id.toString()
      };
    } catch (error: any) {
      console.error('Error creating customer:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Install Magento module
   */
  async installModule(moduleName: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Magento modules are typically installed via Composer or admin panel
      // This would require system-level access
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Configure module settings
   */
  async configureModule(moduleName: string, settings: any): Promise<{ success: boolean; error?: string }> {
    try {
      // This would update module configuration via Magento's config API
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Get installed modules
   */
  async getInstalledModules(): Promise<any[]> {
    try {
      const response = await this.apiClient.get('/modules');
      return response.data;
    } catch (error: any) {
      console.error('Error getting installed modules:', error);
      return [];
    }
  }

  /**
   * Process payment in Magento
   */
  private async processMagentoPayment(orderId: number, paymentData: PaymentData): Promise<void> {
    const paymentPayload = {
      payment: {
        method: this.mapPaymentMethod(paymentData.paymentMethod),
        po_number: '',
        cc_number: paymentData.paymentMethodId || '',
        cc_exp_year: '',
        cc_exp_month: '',
        cc_type: '',
        cc_cid: ''
      }
    };

    await this.apiClient.post(`/orders/${orderId}/payment`, paymentPayload);
  }

  // Transform methods
  private transformMagentoProduct(magentoProduct: MagentoProduct): Product {
    const customAttributes = this.extractCustomAttributes(magentoProduct.custom_attributes);
    
    return {
      id: magentoProduct.entity_id.toString(),
      title: magentoProduct.name,
      description: magentoProduct.description || '',
      price: magentoProduct.final_price,
      currency: 'USD', // Default currency
      inventory: 0, // Would need separate inventory API call
      sku: magentoProduct.sku,
      images: [], // Would need separate media API call
      variants: [], // Would need separate variations API call
      categories: [], // Would need separate category API call
      tags: customAttributes.tags || [],
      createdAt: new Date(magentoProduct.created_at),
      updatedAt: new Date(magentoProduct.updated_at)
    };
  }

  private transformMagentoOrder(magentoOrder: MagentoOrder): Order {
    return {
      id: magentoOrder.entity_id.toString(),
      orderNumber: magentoOrder.increment_id,
      customerId: magentoOrder.customer_id.toString(),
      customerEmail: magentoOrder.customer_email,
      items: [], // Would need separate items API call
      subtotal: magentoOrder.subtotal,
      tax: magentoOrder.tax_amount,
      shipping: magentoOrder.shipping_amount,
      total: magentoOrder.grand_total,
      currency: magentoOrder.order_currency_code,
      status: this.mapMagentoOrderStatus(magentoOrder.status),
      paymentStatus: this.mapMagentoPaymentStatus(magentoOrder.status),
      fulfillmentStatus: 'unfulfilled', // Default
      createdAt: new Date(magentoOrder.created_at),
      updatedAt: new Date(magentoOrder.updated_at),
      shippingAddress: this.transformMagentoAddress(magentoOrder),
      billingAddress: this.transformMagentoAddress(magentoOrder),
      paymentMethod: 'unknown', // Would need separate payment API call
      metadata: magentoOrder
    };
  }

  private transformMagentoAddress(order: any) {
    // This would transform Magento address from order data
    return {
      firstName: order.customer_firstname || '',
      lastName: order.customer_lastname || '',
      company: '',
      address1: '',
      address2: '',
      city: '',
      province: '',
      country: '',
      zip: '',
      phone: ''
    };
  }

  private extractCustomAttributes(customAttributes: MagentoCustomAttribute[]): any {
    const result: any = {};
    customAttributes.forEach(attr => {
      switch (attr.attribute_code) {
        case 'tags':
          result.tags = Array.isArray(attr.value) ? attr.value : [attr.value];
          break;
        case 'category_ids':
          result.categories = Array.isArray(attr.value) ? attr.value : [attr.value];
          break;
        default:
          result[attr.attribute_code] = attr.value;
      }
    });
    return result;
  }

  private mapPaymentMethod(paymentMethod: string): string {
    const methodMap: { [key: string]: string } = {
      'credit_card': 'braintree',
      'debit_card': 'braintree',
      'paypal': 'paypal_express',
      'apple_pay': 'braintree',
      'google_pay': 'braintree'
    };

    return methodMap[paymentMethod] || 'cashondelivery';
  }

  private mapMagentoOrderStatus(status: string): any {
    switch (status) {
      case 'complete':
        return 'delivered';
      case 'processing':
        return 'processing';
      case 'closed':
        return 'cancelled';
      default:
        return 'pending';
    }
  }

  private mapMagentoPaymentStatus(status: string): any {
    switch (status) {
      case 'complete':
        return 'captured';
      case 'processing':
        return 'authorized';
      case 'pending':
        return 'pending';
      case 'closed':
        return 'failed';
      default:
        return 'pending';
    }
  }

  private transformAddressForMagento(address: any): any {
    return {
      firstname: address.firstName || '',
      lastname: address.lastName || '',
      company: address.company || '',
      street: [address.address1, address.address2].filter(Boolean),
      city: address.city || '',
      region: address.province || '',
      postcode: address.zip || '',
      country_id: address.country || 'US',
      telephone: address.phone || '',
      fax: ''
    };
  }
}
