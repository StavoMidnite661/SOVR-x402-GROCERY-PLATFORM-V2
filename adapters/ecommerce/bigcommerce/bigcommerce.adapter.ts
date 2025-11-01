/**
 * BigCommerce E-commerce Platform Adapter
 * Implements OAuth2 integration, webhook management, and catalog sync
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

export interface BigCommerceConfig extends OAuthConfig {
  storeHash: string;
  accessToken?: string;
  clientSecret: string;
  webhookSecret?: string;
  apiVersion?: string;
}

export interface BigCommerceProduct {
  id: number;
  date_modified: string;
  date_created: string;
  description: string;
  description_summary: string;
  description_supplemental: string;
  details_separator: string;
  condition_id: number;
  display_add_to_cart_list: number;
  is_preorder: boolean;
  preorder_message: string;
  preorder_avail_date: string;
  total_sold: number;
  weight: number;
  width: number;
  height: number;
  depth: number;
  seo_url: string;
  search_keywords: string;
  availability: string;
  availability_description: string;
  minimum_price: number;
  maximum_price: number;
  price: number;
  base_price: number;
  sale_price: number;
  retail_price: number;
  base_retail_price: number;
  map_price: number;
  sku: string;
  custom_url: string;
  custom_fields: BigCommerceCustomField[];
  variants: BigCommerceVariant[];
  images: BigCommerceImage[];
  videos: BigCommerceVideo[];
  constrained_group_ids: number[];
  components: any[];
  options: BigCommerceOption[];
  option_set_display: string;
  option_set_id: number;
  inventory_tracking: string;
  inventory_level: number;
  inventory_warning_level: number;
  inventory_data: any[];
  out_of_stock_message: string
  out_of_stock_behavior: string;
  should_track_inventory: boolean;
  tax_exempt: number;
  tax_class_id: number;
  sku_id: number;
  custom_url: string;
  name: string;
  configurable_fields: any[];
  open_graph_type: string;
  open_graph_title: string;
  open_graph_description: string;
  open_graph_use_offer: number;
  open_graph_use_product_name: number;
  open_graph_use_manufacture_info: number;
  open_graph_image_url: string;
  open_graph_image_width: number;
  open_graph_image_height: number;
  open_graph_image_alt: number;
  upc: string;
  type: string;
  parent_id_list: number[];
  meta_title: string;
  meta_description: string;
  date_sale_price_from: string;
  date_sale_price_to: string;
  availability_zone: string;
  global_trade_item_number: string;
  cleaning_action_id: number;
  age_group_id: number;
  allergen_id: number;
  hazard_material_id: number
  bundle_id: number;
  articles: any[];
  brand_id: number;
  gift_wrapping_options_type: number;
  gift_wrapping_options_list: number[];
  manufacturer_id: number;
  measure_unit: string;
  box_length: number;
  box_width: number;
  box_height: number;
  shipping_zone_ids: number[];
  availability_v2: {
    status: string;
    always_available: boolean;
  };
  custom_fields_available_on_product_list: boolean;
  custom_fields: BigCommerceCustomField[];
  category_index: {
    [key: string]: number;
  };
  sku_model: any;
  price_range: {
    min: number;
    max: number;
    sale_min: number;
    sale_max: number;
  };
  calculated_price: number;
  calculated_sale_price: number;
  base_image_url: string;
  primary_image_id: number;
  primary_videos_id: number;
  elevation: number;
  sorting_type: string;
  search_keywords_boosted: any;
}

export interface BigCommerceCustomField {
  id: number;
  product_id: number;
  name: string;
  value: string;
}

export interface BigCommerceVariant {
  id: number;
  product_id: number;
  sku: string;
  sku_id: number;
  inventory_level: number;
  inventory_warning_level: number;
  inventory_tracking: string;
  cost_price: number;
  price: number;
  calculated_price: number;
  sale_price: number;
  retail_price: number;
  map_price: number;
  weight: number;
  width: number;
  height: number;
  depth: number;
  is_free_shipping: number;
  fixed_cost_shipping_price: number;
  purchasing_disabled: number;
  purchasing_message: string;
  stock_level: number;
  out_of_stock_message: string
  out_of_stock_behavior: string;
  overflow_level: number;
  date_created: string;
  date_modified: string;
  base_prices: any[];
  option_values: BigCommerceOptionValue[];
  image_url: string;
  option_vi: number;
  option_qty: number;
  choice_set_id: number;
  choice_id: number;
  calculated_price: number;
  calculated_sale_price: number;
}

export interface BigCommerceOption {
  id: number;
  product_id: number;
  display_name: string;
  type: string;
  sort_order: number;
  required: boolean;
  config: any;
  values: BigCommerceOptionValue[];
}

export interface BigCommerceOptionValue {
  id: number;
  option_id: number;
  label: string;
  sort_order: number;
  value_data: any;
  adjusters: any;
  image_url: string;
  custom_url: string;
}

export interface BigCommerceImage {
  id: number;
  url_standard: string;
  url_zoom: string;
  url_thumbnail: string;
  url_tiny: string;
  is_thumbnail: number;
  sort_order: number;
  description: string;
  date_modified: string;
  image_file: string;
  alt: string;
}

export interface BigCommerceVideo {
  id: number;
  product_id: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
  title: string;
  description: string;
  type: string;
  length: string;
  duration: number;
  duration_unit: string;
}

export interface BigCommerceOrder {
  id: number;
  date_modified: string;
  date_shipped: string;
  cart_id: string;
  customer_id: number;
  customer_group_id: number;
  email: string;
  currency_id: number;
  currency_code: string;
  currency_exchange_rate: string;
  order_affiliate_id: string;
  order_source: string;
  staff_notes: string;
  customer_message: string;
  discount_amount: number;
  coupon_discount: number;
  gift_certificate_amount: number;
  first_name: string;
  last_name: string;
  address_type: string;
  company: string;
  street_1: string;
  street_2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  country_iso2: string;
  state_iso2: string;
  phone: string;
  email_id: number;
  billing_address: BigCommerceAddress;
  shipping_addresses: BigCommerceShippingAddress[];
  products: BigCommerceOrderProduct[];
  shipping_address_count: number;
  is_deleted: boolean;
  is_email_opt_in: boolean;
  credit_card_types_accepted: any[];
  locale: string;
  channel_id: number;
  external_id: string;
  external_source: string;
  channel_name: string;
  phone_numbers: {
    billing: string;
    shipping: string;
  };
  customer_locale: string;
  ip_address: string;
  geoip_country: string;
  geoip_country_iso2: string;
  handling_cost_ex_tax: number;
  handling_cost_inc_tax: number;
  shipping_cost_ex_tax: number;
  shipping_cost_inc_tax: number;
  subtotal_ex_tax: number;
  subtotal_inc_tax: number;
  subtotal_tax: number;
  tax_included: boolean;
  base_subtotal: number;
  base_subtotal_tax: number;
  base_shipping_cost: number;
  base_shipping_cost_tax: number;
  base_shipping_cost_tax_class_id: number;
  base_handling_cost: number;
  base_handling_cost_tax: number;
  base_handling_cost_tax_class_id: number;
  base_local_tax: number;
  base_local_tax_id: number;
  base_shipping_local_tax: number;
  base_shipping_local_tax_id: number;
  base_local_tax: number;
  base_handling_local_tax: number;
  base_local_tax: number;
  base_gift_certificate_cost: number;
  shipping_cost_tax: number;
  shipping_cost_tax_class_id: number;
  shipping_cost_tax_class_id: number;
  handling_cost_tax: number;
  handling_cost_tax_class_id: number;
  local_tax: number;
  local_tax_id: number;
  shipping_local_tax: number;
  shipping_local_tax_id: number;
  total_local_tax: number;
  local_tax: number;
  total_local_tax: number;
  order_is_digital: boolean;
  set_paid: boolean;
  ip_address_v6: string;
  gift_certificates: any[];
  mobile_device_id: string;
  is_customer_active: boolean;
  channel_type: string;
  form_fields: any[];
  is_deleted_customer: boolean;
  customer_type: string;
  custom_status: string;
  custom_status_label: string;
  order_is_complete: boolean;
  discount_amount_local: number;
  discount_amount_local: number;
  discount_amount_local: number;
  discount_amount_local: number;
  coupon_discount_local: number;
  coupon_discount_local: number;
  gift_certificate_amount_local: number;
  gift_certificate_amount_local: number;
  shipping_address_count_local: number;
  shipping_cost_tax_local: number;
  shipping_cost_tax_class_id_local: number;
  handling_cost_tax_local: number;
  handling_cost_tax_class_id_local: number;
  total_local_tax: number;
  local_tax: number;
  local_tax_id: number;
  shipping_local_tax: number;
  shipping_local_tax_id: number;
  total_local_tax: number;
  local_tax: number;
  order_costs_local_currency: number;
  order_costs_local_currency: number;
  payment_dialog_type: string;
  local_subtotal: number;
  local_subtotal_local_tax: number;
  local_shipping_cost: number;
  local_shipping_cost_local_tax: number;
  local_handling_cost: number;
  local_handling_cost_local_tax: number;
  custom_fields_local: any[];
  is_email_opt_in_local: boolean;
  customer_locale_local: string;
}

export interface BigCommerceAddress {
  first_name: string;
  last_name: string;
  company: string;
  street_1: string;
  street_2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  country_iso2: string;
  state_iso2: string;
  phone: string;
  email: string;
  address_type: string;
}

export interface BigCommerceShippingAddress {
  first_name: string;
  last_name: string;
  company: string;
  street_1: string;
  street_2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  country_iso2: string;
  state_iso2: string;
  phone: string;
  email: string;
  address_type: string;
  company_id: number;
  form_fields: any[];
}

export interface BigCommerceOrderProduct {
  id: number;
  order_id: number;
  product_id: number;
  variant_id: number;
  name: string;
  quantity_shipped: number;
  quantity: number;
  quantity_refunded: number;
  quantity_returned: number;
  original_quantity: number;
  sku: string;
  upc: string;
  type: string;
  base_price: number;
  base_cost_price: number;
  price_ex_tax: number;
  price_inc_tax: number;
  price_tax: number;
  base_total: number;
  base_total_inc_tax: number;
  total_ex_tax: number;
  total_inc_tax: number;
  total_tax: number;
  weight: number;
  width: number;
  height: number;
  depth: number;
  base_shipping: number;
  base_shipping_tax: number;
  shipping_cost_inc_tax: number;
  shipping_cost_ex_tax: number;
  gift_wrapping: string;
  image_url: string;
  data_url: string;
  configurable_fields: any[];
  original_cost_price: number;
  url: string;
  order_address_id: number;
  bundle_parent_sku: string;
  applied_discounts: any[];
  parent_case: number;
  hide_bundled_siblings: number;
  is_bundled_product: boolean;
  returning_linear_reference: number;
  warranty: string;
  parcel_length: number;
  parcel_width: number;
  parcel_height: number;
  is_wrap: number;
  wraps_count: number;
  total_ex_tax_local: number;
  total_inc_tax_local: number;
  total_tax_local: number;
  total_local_tax: number;
  price_ex_tax_local: number;
  price_inc_tax_local: number;
  price_tax_local: number;
  base_total_local: number;
  base_total_inc_tax_local: number;
  base_shipping_cost_local_tax: number;
  base_shipping_cost_local_tax: number;
  shipping_cost_tax_local: number;
  shipping_cost_tax_class_id_local: number;
  shipping_cost_ex_tax_local: number;
  shipping_cost_inc_tax_local: number;
}

export class BigCommerceAdapter extends BaseEcommerceAdapter {
  readonly platform = 'bigcommerce';
  readonly version = 'v3';

  private config: BigCommerceConfig;
  private apiClient: AxiosInstance;
  private rateLimiter: PlatformRateLimiter;
  private securityManager: SecurityManager;
  private complianceChecker: EcommerceComplianceChecker;

  constructor(config: BigCommerceConfig) {
    super(
      {
        webhookSecret: config.webhookSecret,
        apiKey: config.accessToken,
        oauthStateSecret: config.clientSecret
      },
      {
        requestsPerMinute: 80, // BigCommerce's limit
        burstLimit: 20
      }
    );

    this.config = {
      ...config,
      apiVersion: config.apiVersion || 'v3'
    };

    this.rateLimiter = new PlatformRateLimiter(this.rateLimitConfig);
    this.securityManager = new SecurityManager({
      webhookSecret: config.webhookSecret,
      apiKey: config.accessToken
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
   * Initialize BigCommerce API client
   */
  private initializeApiClient(): void {
    if (!this.config.accessToken) {
      return;
    }

    this.apiClient = axios.create({
      baseURL: `https://api.bigcommerce.com/stores/${this.config.storeHash}/${this.config.apiVersion}`,
      timeout: 30000,
      headers: {
        'X-Auth-Token': this.config.accessToken,
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      }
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
          console.warn('BigCommerce rate limit exceeded');
        }
        return Promise.reject(error);
      }
    );
  }

  /**
   * Authenticate with BigCommerce using OAuth2
   */
  async authenticate(credentials: OAuthConfig): Promise<AuthResult> {
    try {
      await this.rateLimiter.checkAuthLimit();

      // Exchange authorization code for tokens
      const tokenResponse = await axios.post(
        'https://login.bigcommerce.com/oauth2/token',
        {
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          code: (credentials as any).code,
          scope: (credentials as any).scope,
          grant_type: 'authorization_code',
          redirect_uri: this.config.redirectUri
        },
        {
          headers: {
            'Content-Type': 'application/json'
          },
          timeout: 10000
        }
      );

      const { access_token, scope, context } = tokenResponse.data;
      
      this.config.accessToken = access_token;
      this.initializeApiClient();
      this.setConnected(true);

      return {
        success: true,
        accessToken: access_token,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
        merchantId: context.split('/')[1], // Extract store hash from context
        shopId: this.config.storeHash
      };
    } catch (error: any) {
      console.error('BigCommerce authentication error:', error);
      return {
        success: false,
        error: error.message || 'Authentication failed'
      };
    }
  }

  /**
   * Refresh BigCommerce access token
   */
  async refreshToken(refreshToken: string): Promise<AuthResult> {
    try {
      await this.rateLimiter.checkAuthLimit();

      const tokenResponse = await axios.post(
        'https://login.bigcommerce.com/oauth2/token',
        {
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token'
        },
        {
          headers: {
            'Content-Type': 'application/json'
          },
          timeout: 10000
        }
      );

      const { access_token, refresh_token, scope, context } = tokenResponse.data;
      
      this.config.accessToken = access_token;
      this.initializeApiClient();

      return {
        success: true,
        accessToken: access_token,
        refreshToken: refresh_token,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
        merchantId: context.split('/')[1]
      };
    } catch (error: any) {
      console.error('BigCommerce token refresh error:', error);
      return {
        success: false,
        error: error.message || 'Token refresh failed'
      };
    }
  }

  /**
   * Sync products from BigCommerce
   */
  async syncProducts(query?: ProductQuery): Promise<Product[]> {
    try {
      await this.rateLimiter.checkApiLimit();

      const params: any = {
        limit: query?.limit || 250
      };

      if (query?.updatedSince) {
        params.min_date_modified = query.updatedSince.toISOString();
      }

      if (query?.category) {
        params.category = query.category;
      }

      const response = await this.apiClient.get('/catalog/products', { params });
      const bcProducts: BigCommerceProduct[] = response.data.data;

      return bcProducts.map(this.transformBigCommerceProduct);
    } catch (error: any) {
      console.error('Error syncing products:', error);
      throw new Error(`Failed to sync products: ${error.message}`);
    }
  }

  /**
   * Sync orders from BigCommerce
   */
  async syncOrders(query?: OrderQuery): Promise<Order[]> {
    try {
      await this.rateLimiter.checkApiLimit();

      const params: any = {
        limit: query?.limit || 250
      };

      if (query?.updatedSince) {
        params.min_date_modified = query.updatedSince.toISOString();
      }

      if (query?.status) {
        params.status = query.status;
      }

      if (query?.customerId) {
        params.customer_id = query.customerId;
      }

      const response = await this.apiClient.get('/orders', { params });
      const bcOrders: BigCommerceOrder[] = response.data.data;

      return bcOrders.map(this.transformBigCommerceOrder);
    } catch (error: any) {
      console.error('Error syncing orders:', error);
      throw new Error(`Failed to sync orders: ${error.message}`);
    }
  }

  /**
   * Process payment through BigCommerce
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
        merchantId: this.config.storeHash,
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

      // BigCommerce typically processes payments externally
      // This would integrate with payment gateways like Square, Stripe, PayPal, etc.
      // For now, returning a mock successful response

      return {
        success: true,
        transactionId: `bc_${Date.now()}`,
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
   * Handle BigCommerce webhooks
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
      // BigCommerce doesn't have native balance verification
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
  private async handleOrderCreate(orderData: BigCommerceOrder): Promise<void> {
    console.log('Order created:', orderData.id);
    // Process new order
  }

  private async handleOrderUpdate(orderData: BigCommerceOrder): Promise<void> {
    console.log('Order updated:', orderData.id);
    // Update existing order
  }

  private async handleOrderCancel(orderData: BigCommerceOrder): Promise<void> {
    console.log('Order cancelled:', orderData.id);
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

  private async handleProductCreate(productData: BigCommerceProduct): Promise<void> {
    console.log('Product created:', productData.id);
    // Process new product
  }

  private async handleProductUpdate(productData: BigCommerceProduct): Promise<void> {
    console.log('Product updated:', productData.id);
    // Update existing product
  }

  // BigCommerce-specific methods
  /**
   * Manage webhooks
   */
  async registerWebhook(endpoint: string, events: string[]): Promise<boolean> {
    try {
      for (const event of events) {
        await this.apiClient.post('/hooks', {
          scope: event,
          destination: endpoint,
          is_active: true
        });
      }
      return true;
    } catch (error: any) {
      console.error('Error registering webhook:', error);
      return false;
    }
  }

  async unregisterWebhook(webhookId: string): Promise<boolean> {
    try {
      await this.apiClient.delete(`/hooks/${webhookId}`);
      return true;
    } catch (error: any) {
      console.error('Error unregistering webhook:', error);
      return false;
    }
  }

  async listWebhooks(): Promise<any[]> {
    try {
      const response = await this.apiClient.get('/hooks');
      return response.data.data;
    } catch (error: any) {
      console.error('Error listing webhooks:', error);
      return [];
    }
  }

  /**
   * Sync catalog data
   */
  async syncCatalog(): Promise<{ products: number; categories: number; brands: number }> {
    try {
      const [productsResponse, categoriesResponse, brandsResponse] = await Promise.all([
        this.apiClient.get('/catalog/products?limit=250'),
        this.apiClient.get('/catalog/categories?limit=250'),
        this.apiClient.get('/catalog/brands?limit=250')
      ]);

      return {
        products: productsResponse.data.meta.pagination.total,
        categories: categoriesResponse.data.meta.pagination.total,
        brands: brandsResponse.data.meta.pagination.total
      };
    } catch (error: any) {
      console.error('Error syncing catalog:', error);
      throw error;
    }
  }

  /**
   * Update inventory
   */
  async updateInventory(productId: number, variantId: number, quantity: number): Promise<boolean> {
    try {
      await this.apiClient.put(`/catalog/products/${productId}/variants/${variantId}`, {
        inventory_level: quantity
      });
      return true;
    } catch (error: any) {
      console.error('Error updating inventory:', error);
      return false;
    }
  }

  // Transform BigCommerce objects to internal format
  private transformBigCommerceProduct(bcProduct: BigCommerceProduct): Product {
    return {
      id: bcProduct.id.toString(),
      title: bcProduct.name,
      description: bcProduct.description || '',
      price: bcProduct.price,
      currency: 'USD', // Default currency
      inventory: bcProduct.inventory_level || 0,
      sku: bcProduct.sku,
      images: bcProduct.images.map(img => img.url_standard),
      variants: bcProduct.variants.map(variant => ({
        id: variant.id.toString(),
        title: variant.sku || '',
        price: variant.price,
        inventory: variant.inventory_level,
        sku: variant.sku,
        attributes: this.extractVariantAttributes(variant)
      })),
      categories: Object.keys(bcProduct.category_index || {}),
      tags: bcProduct.custom_fields?.filter(field => field.name === 'tags').map(field => field.value) || [],
      createdAt: new Date(bcProduct.date_created),
      updatedAt: new Date(bcProduct.date_modified),
      metadata: bcProduct
    };
  }

  private transformBigCommerceOrder(bcOrder: BigCommerceOrder): Order {
    return {
      id: bcOrder.id.toString(),
      orderNumber: bcOrder.id.toString(),
      customerId: bcOrder.customer_id?.toString() || '',
      customerEmail: bcOrder.email,
      items: bcOrder.products.map(product => ({
        id: product.id.toString(),
        productId: product.product_id.toString(),
        variantId: product.variant_id?.toString(),
        title: product.name,
        quantity: product.quantity,
        price: product.price_ex_tax,
        total: product.total_ex_tax,
        sku: product.sku
      })),
      subtotal: bcOrder.subtotal_ex_tax,
      tax: bcOrder.subtotal_tax,
      shipping: bcOrder.shipping_cost_ex_tax,
      total: bcOrder.base_subtotal,
      currency: bcOrder.currency_code,
      status: this.mapBigCommerceOrderStatus(bcOrder.status),
      paymentStatus: this.mapBigCommercePaymentStatus(bcOrder.status),
      fulfillmentStatus: 'unfulfilled', // Default
      createdAt: new Date(bcOrder.date_modified),
      updatedAt: new Date(bcOrder.date_modified),
      shippingAddress: this.transformBigCommerceAddress(bcOrder.shipping_addresses[0]),
      billingAddress: this.transformBigCommerceAddress(bcOrder.billing_address),
      paymentMethod: 'unknown' // BigCommerce doesn't provide payment method in order data
    };
  }

  private transformBigCommerceAddress(address: BigCommerceAddress | BigCommerceShippingAddress) {
    return {
      firstName: address.first_name || '',
      lastName: address.last_name || '',
      company: address.company || '',
      address1: address.street_1 || '',
      address2: address.street_2 || '',
      city: address.city || '',
      province: address.state || '',
      country: address.country || '',
      zip: address.zip || '',
      phone: address.phone || ''
    };
  }

  private extractVariantAttributes(variant: BigCommerceVariant): Record<string, string> {
    const attributes: Record<string, string> = {};
    variant.option_values?.forEach(optionValue => {
      attributes[`option_${optionValue.option_id}`] = optionValue.label;
    });
    return attributes;
  }

  private mapBigCommerceOrderStatus(status: string): any {
    switch (status) {
      case 'completed':
        return 'delivered';
      case 'awaiting_payment':
        return 'pending';
      case 'awaiting_shipment':
        return 'processing';
      case 'shipped':
        return 'shipped';
      case 'partially_shipped':
        return 'partial';
      case 'cancelled':
        return 'cancelled';
      case 'refunded':
        return 'refunded';
      default:
        return 'pending';
    }
  }

  private mapBigCommercePaymentStatus(status: string): any {
    switch (status) {
      case 'completed':
        return 'captured';
      case 'awaiting_payment':
        return 'pending';
      case 'void':
        return 'failed';
      case 'partially_refunded':
        return 'partially_refunded';
      case 'refunded':
        return 'refunded';
      default:
        return 'pending';
    }
  }
}
