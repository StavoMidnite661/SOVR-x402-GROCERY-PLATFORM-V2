/**
 * Common types for E-commerce Platform Adapters
 */

export interface BaseAdapter {
  platform: string;
  authenticate(): Promise<AuthResult>;
  syncProducts(query?: ProductQuery): Promise<Product[]>;
  syncOrders(query?: OrderQuery): Promise<Order[]>;
  processPayment(paymentData: PaymentData): Promise<PaymentResult>;
  handleWebhook(payload: WebhookPayload, signature?: string): Promise<WebhookResult>;
  verifyBalance(accountId: string): Promise<BalanceVerification>;
  performComplianceCheck(transaction: Transaction): Promise<ComplianceResult>;
}

export interface AuthResult {
  success: boolean;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: Date;
  merchantId?: string;
  shopId?: string;
  error?: string;
}

export interface Product {
  id: string;
  title: string;
  description: string;
  price: number;
  currency: string;
  inventory: number;
  sku?: string;
  images: string[];
  variants?: ProductVariant[];
  categories?: string[];
  tags?: string[];
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, any>;
}

export interface ProductVariant {
  id: string;
  title: string;
  price: number;
  inventory: number;
  sku?: string;
  attributes: Record<string, string>;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerEmail: string;
  items: OrderItem[];
  subtotal: number;
  tax: number;
  shipping: number;
  total: number;
  currency: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  createdAt: Date;
  updatedAt: Date;
  shippingAddress: Address;
  billingAddress: Address;
  paymentMethod: string;
  transactionId?: string;
  metadata?: Record<string, any>;
}

export interface OrderItem {
  id: string;
  productId: string;
  variantId?: string;
  title: string;
  quantity: number;
  price: number;
  total: number;
  sku?: string;
}

export interface PaymentData {
  orderId: string;
  amount: number;
  currency: string;
  paymentMethod: 'credit_card' | 'debit_card' | 'paypal' | 'apple_pay' | 'google_pay' | 'crypto';
  paymentMethodId?: string;
  customerId?: string;
  billingAddress: Address;
  shippingAddress: Address;
  metadata?: Record<string, any>;
}

export interface PaymentResult {
  success: boolean;
  transactionId?: string;
  paymentStatus: PaymentStatus;
  authorizationCode?: string;
  message?: string;
  error?: string;
  refunds?: Refund[];
  metadata?: Record<string, any>;
}

export interface Refund {
  id: string;
  amount: number;
  currency: string;
  reason: string;
  status: RefundStatus;
  createdAt: Date;
  processedAt?: Date;
}

export interface WebhookPayload {
  id: string;
  type: WebhookType;
  platform: string;
  data: any;
  createdAt: Date;
  merchantId: string;
}

export interface WebhookResult {
  success: boolean;
  processed: boolean;
  message?: string;
  error?: string;
}

export interface BalanceVerification {
  accountId: string;
  verified: boolean;
  availableBalance: number;
  pendingBalance: number;
  currency: string;
  lastVerifiedAt: Date;
  error?: string;
}

export interface Transaction {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  customerId: string;
  merchantId: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface ComplianceResult {
  passed: boolean;
  riskScore: number;
  checks: ComplianceCheck[];
  recommendation: 'approve' | 'review' | 'decline';
  message?: string;
  details?: Record<string, any>;
}

export interface ComplianceCheck {
  name: string;
  passed: boolean;
  score: number;
  details?: string;
  timestamp: Date;
}

export interface Address {
  firstName: string;
  lastName: string;
  company?: string;
  address1: string;
  address2?: string;
  city: string;
  province?: string;
  country: string;
  zip: string;
  phone?: string;
}

export enum OrderStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  SHIPPED = 'shipped',
  DELIVERED = 'delivered',
  CANCELLED = 'cancelled',
  REFUNDED = 'refunded'
}

export enum PaymentStatus {
  PENDING = 'pending',
  AUTHORIZED = 'authorized',
  CAPTURED = 'captured',
  FAILED = 'failed',
  REFUNDED = 'refunded',
  PARTIALLY_REFUNDED = 'partially_refunded'
}

export enum FulfillmentStatus {
  UNFULFILLED = 'unfulfilled',
  PARTIAL = 'partial',
  FULFILLED = 'fulfilled'
}

export enum RefundStatus {
  PENDING = 'pending',
  PROCESSED = 'processed',
  FAILED = 'failed'
}

export enum WebhookType {
  ORDER_CREATED = 'order.created',
  ORDER_UPDATED = 'order.updated',
  ORDER_CANCELLED = 'order.cancelled',
  PAYMENT_AUTHORIZED = 'payment.authorized',
  PAYMENT_CAPTURED = 'payment.captured',
  PAYMENT_FAILED = 'payment.failed',
  PAYMENT_REFUNDED = 'payment.refunded',
  PRODUCT_CREATED = 'product.created',
  PRODUCT_UPDATED = 'product.updated',
  PRODUCT_DELETED = 'product.deleted',
  CUSTOMER_CREATED = 'customer.created',
  CUSTOMER_UPDATED = 'customer.updated'
}

export interface ProductQuery {
  limit?: number;
  offset?: number;
  category?: string;
  status?: string;
  updatedSince?: Date;
  createdSince?: Date;
}

export interface OrderQuery {
  limit?: number;
  offset?: number;
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  updatedSince?: Date;
  createdSince?: Date;
  customerId?: string;
}

export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
  authUrl: string;
  tokenUrl: string;
}

export interface RateLimitConfig {
  requestsPerMinute: number;
  burstLimit: number;
  retryAfter?: number;
}

export interface SecurityConfig {
  apiKey?: string;
  webhookSecret?: string;
  oauthStateSecret?: string;
  encryptionKey?: string;
}
