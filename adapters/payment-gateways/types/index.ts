/**
 * Payment Gateway Types and Interfaces
 * Comprehensive type definitions for payment gateway adapters
 */

export interface BasePaymentRequest {
  amount: number;
  currency: string;
  orderId: string;
  customerId?: string;
  description?: string;
  metadata?: Record<string, any>;
  idempotencyKey?: string;
}

export interface PaymentResponse {
  id: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  fees: number;
  netAmount: number;
  processedAt: Date;
  gatewayResponse: any;
  error?: PaymentError;
}

export interface RefundRequest {
  paymentId: string;
  amount: number;
  currency: string;
  reason?: string;
  metadata?: Record<string, any>;
}

export interface RefundResponse {
  id: string;
  paymentId: string;
  status: RefundStatus;
  amount: number;
  currency: string;
  processedAt: Date;
  gatewayResponse: any;
  error?: PaymentError;
}

export interface BalanceInfo {
  currency: string;
  available: number;
  pending: number;
  reserved: number;
  lastUpdated: Date;
}

export interface SettlementInfo {
  id: string;
  status: SettlementStatus;
  amount: number;
  currency: string;
  scheduledDate: Date;
  processedDate?: Date;
  gatewaySettlementId: string;
}

export interface ChargebackInfo {
  id: string;
  paymentId: string;
  amount: number;
  currency: string;
  reason: string;
  status: ChargebackStatus;
  openedDate: Date;
  closedDate?: Date;
  evidence?: string;
}

export interface WebhookEvent {
  id: string;
  type: WebhookEventType;
  data: any;
  createdAt: Date;
  processed: boolean;
  processedAt?: Date;
}

export interface OAuthCredentials {
  clientId: string;
  clientSecret: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: Date;
  merchantId?: string;
}

export interface AccountInfo {
  id: string;
  type: AccountType;
  status: AccountStatus;
  country: string;
  currency: string;
  capabilities: string[];
  requirements: AccountRequirement[];
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
}

export interface PCIComplianceData {
  tokenized: boolean;
  encrypted: boolean;
  compliantLevel: PCILevel;
  certificateExpiry: Date;
  lastAudit: Date;
  vulnerabilities: string[];
}

export interface MultiCurrencyConfig {
  supported: boolean;
  rates: Record<string, number>;
  baseCurrency: string;
  lastUpdated: Date;
}

export interface SettlementEngineConfig {
  endpoint: string;
  apiKey: string;
  timeout: number;
  retryAttempts: number;
}

// Enums
export enum PaymentStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
  REFUNDED = 'refunded',
  PARTIALLY_REFUNDED = 'partially_refunded'
}

export enum RefundStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed'
}

export enum SettlementStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  SETTLED = 'settled',
  FAILED = 'failed',
  CANCELLED = 'cancelled'
}

export enum ChargebackStatus {
  OPEN = 'open',
  WON = 'won',
  LOST = 'lost',
  UNDER_REVIEW = 'under_review'
}

export enum WebhookEventType {
  PAYMENT_SUCCEEDED = 'payment.succeeded',
  PAYMENT_FAILED = 'payment.failed',
  REFUND_SUCCEEDED = 'refund.succeeded',
  REFUND_FAILED = 'refund.failed',
  CHARGEBACK_OPENED = 'chargeback.opened',
  CHARGEBACK_WON = 'chargeback.won',
  CHARGEBACK_LOST = 'chargeback.lost',
  ACCOUNT_UPDATED = 'account.updated',
  SETTLEMENT_COMPLETED = 'settlement.completed'
}

export enum AccountType {
  STANDARD = 'standard',
  EXPRESS = 'express',
  CUSTOM = 'custom',
  BUSINESS = 'business',
  ENTERPRISE = 'enterprise'
}

export enum AccountStatus {
  PENDING = 'pending',
  ACTIVE = 'active',
  RESTRICTED = 'restricted',
  SUSPENDED = 'suspended',
  REJECTED = 'rejected'
}

export enum PCILevel {
  SAQ_A = 'SAQ A',
  SAQ_A_EP = 'SAQ A-EP',
  SAQ_B = 'SAQ B',
  SAQ_B_IPS = 'SAQ B-IP',
  SAQ_C = 'SAQ C',
  SAQ_C_VT = 'SAQ C-VT',
  SAQ_P2PE = 'SAQ P2PE',
  SAQ_D = 'SAQ D'
}

export interface AccountRequirement {
  field: string;
  description: string;
  status: 'pending' | 'complete' | 'error';
  error?: string;
}

export interface PaymentError {
  code: string;
  message: string;
  details?: any;
  type: 'card_error' | 'validation_error' | 'api_error' | 'authentication_error';
}

// Configuration interfaces
export interface GatewayConfig {
  environment: 'sandbox' | 'production';
  apiVersion: string;
  timeout: number;
  retryAttempts: number;
  retryDelay: number;
  encryption: EncryptionConfig;
  logging: LoggingConfig;
}

export interface EncryptionConfig {
  enabled: boolean;
  algorithm: string;
  keyRotation: number; // days
  keyVersion: string;
}

export interface LoggingConfig {
  enabled: boolean;
  level: 'error' | 'warn' | 'info' | 'debug';
  redactSensitive: boolean;
  persistence: boolean;
}