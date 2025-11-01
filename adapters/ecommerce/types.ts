/**
 * Platform-specific configuration types for E-commerce Adapters
 */

import { OAuthConfig } from './base/types';

/**
 * Shopify configuration
 */
export interface ShopifyConfig extends OAuthConfig {
  shopDomain: string;
  apiVersion?: string;
  webhookSecret: string;
  accessToken?: string;
}

/**
 * WooCommerce configuration
 */
export interface WooCommerceConfig {
  baseUrl: string;
  consumerKey: string;
  consumerSecret: string;
  wpApiUrl?: string;
  webhookSecret?: string;
  version?: string;
  sslVerify?: boolean;
}

/**
 * Magento configuration
 */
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

/**
 * BigCommerce configuration
 */
export interface BigCommerceConfig extends OAuthConfig {
  storeHash: string;
  accessToken?: string;
  clientSecret: string;
  webhookSecret?: string;
  apiVersion?: string;
}

/**
 * Common adapter configuration options
 */
export interface AdapterConfig {
  platform: 'shopify' | 'woocommerce' | 'magento' | 'bigcommerce';
  config: ShopifyConfig | WooCommerceConfig | MagentoConfig | BigCommerceConfig;
  rateLimiting?: {
    requestsPerMinute: number;
    burstLimit: number;
  };
  security?: {
    enableEncryption: boolean;
    enableSignatureVerification: boolean;
    webhookSecret: string;
    oauthStateSecret?: string;
    encryptionKey?: string;
  };
  compliance?: {
    enablePCICheck: boolean;
    enableAMLCheck: boolean;
    enableKYC: boolean;
    enableSanctionsScreening: boolean;
    enableFraudDetection: boolean;
    maxTransactionAmount: number;
    dailyTransactionLimit: number;
    weeklyTransactionLimit: number;
    monthlyTransactionLimit: number;
    highRiskCountries: string[];
    merchantCategories: string[];
  };
}

/**
 * Webhook configuration
 */
export interface WebhookConfig {
  endpoint: string;
  secret: string;
  events: string[];
  active: boolean;
  headers?: Record<string, string>;
}

/**
 * OAuth configuration for different platforms
 */
export interface PlatformOAuthConfig {
  shopify: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    scopes: string[];
    authUrl: string;
    tokenUrl: string;
  };
  bigcommerce: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    scopes: string[];
    authUrl: string;
    tokenUrl: string;
  };
}

/**
 * Payment gateway configuration
 */
export interface PaymentGatewayConfig {
  stripe?: {
    apiKey: string;
    webhookSecret: string;
  };
  paypal?: {
    clientId: string;
    clientSecret: string;
    environment: 'sandbox' | 'production';
  };
  braintree?: {
    publicKey: string;
    privateKey: string;
    merchantId: string;
  };
}

/**
 * Database configuration
 */
export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  ssl?: boolean;
}

/**
 * Redis configuration for caching and rate limiting
 */
export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
  db?: number;
  ssl?: boolean;
  keyPrefix?: string;
}

/**
 * Logger configuration
 */
export interface LoggerConfig {
  level: 'debug' | 'info' | 'warn' | 'error';
  format: 'json' | 'text';
  outputs: Array<{
    type: 'console' | 'file' | 'database';
    config?: any;
  }>;
}

/**
 * Complete adapter configuration
 */
export interface EcommerceAdapterConfiguration {
  adapters: {
    shopify?: ShopifyConfig;
    woocommerce?: WooCommerceConfig;
    magento?: MagentoConfig;
    bigcommerce?: BigCommerceConfig;
  };
  rateLimit: {
    requestsPerMinute: number;
    burstLimit: number;
  };
  security: {
    webhookSecrets: {
      [platform: string]: string;
    };
    oauthStateSecret: string;
    encryptionKey: string;
  };
  compliance: {
    enablePCICheck: boolean;
    enableAMLCheck: boolean;
    enableKYC: boolean;
    enableSanctionsScreening: boolean;
    enableFraudDetection: boolean;
    maxTransactionAmount: number;
    dailyTransactionLimit: number;
    weeklyTransactionLimit: number;
    monthlyTransactionLimit: number;
    highRiskCountries: string[];
  };
  database: DatabaseConfig;
  redis?: RedisConfig;
  logger: LoggerConfig;
  paymentGateways: PaymentGatewayConfig;
  webhooks: {
    [platform: string]: WebhookConfig;
  };
}
