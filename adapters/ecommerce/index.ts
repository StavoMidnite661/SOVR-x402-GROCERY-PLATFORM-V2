/**
 * E-commerce Platform Adapters
 * Universal adapters for plug-and-play integration with major e-commerce platforms
 */

import { ShopifyAdapter } from './shopify/shopify.adapter';
import { ShopifyOAuthHandler } from './shopify/oauth';
import { ShopifyWebhookHandler } from './shopify/webhooks';
import { WooCommerceAdapter } from './woocommerce/woocommerce.adapter';
import { MagentoAdapter } from './magento/magento.adapter';
import { BigCommerceAdapter } from './bigcommerce/bigcommerce.adapter';
import { BigCommerceOAuthHandler } from './bigcommerce/oauth2';
import { BigCommerceWebhookManager } from './bigcommerce/webhook-management';
import { EcommerceAdapter } from './base/adapter.interface';
import { EcommerceRateLimiter, PlatformRateLimiter } from './common/rate-limiter';
import { SecurityManager } from './common/security';
import { EcommerceComplianceChecker } from './common/compliance';
import {
  ShopifyConfig,
  WooCommerceConfig,
  MagentoConfig,
  BigCommerceConfig
} from './types';

export * from './base/types';
export * from './shopify/shopify.adapter';
export * from './shopify/oauth';
export * from './shopify/webhooks';
export * from './woocommerce/woocommerce.adapter';
export * from './magento/magento.adapter';
export * from './bigcommerce/bigcommerce.adapter';
export * from './bigcommerce/oauth2';
export * from './bigcommerce/webhook-management';
export * from './common/rate-limiter';
export * from './common/security';
export * from './common/compliance';

/**
 * E-commerce Adapter Factory
 * Creates and configures adapters for different platforms
 */
export class EcommerceAdapterFactory {
  /**
   * Create Shopify adapter
   */
  static createShopifyAdapter(config: ShopifyConfig): ShopifyAdapter {
    return new ShopifyAdapter(config);
  }

  /**
   * Create WooCommerce adapter
   */
  static createWooCommerceAdapter(config: WooCommerceConfig): WooCommerceAdapter {
    return new WooCommerceAdapter(config);
  }

  /**
   * Create Magento adapter
   */
  static createMagentoAdapter(config: MagentoConfig): MagentoAdapter {
    return new MagentoAdapter(config);
  }

  /**
   * Create BigCommerce adapter
   */
  static createBigCommerceAdapter(config: BigCommerceConfig): BigCommerceAdapter {
    return new BigCommerceAdapter(config);
  }

  /**
   * Create adapter by platform type
   */
  static createAdapter(
    platform: 'shopify' | 'woocommerce' | 'magento' | 'bigcommerce',
    config: ShopifyConfig | WooCommerceConfig | MagentoConfig | BigCommerceConfig
  ): EcommerceAdapter {
    switch (platform) {
      case 'shopify':
        return new ShopifyAdapter(config as ShopifyConfig);
      case 'woocommerce':
        return new WooCommerceAdapter(config as WooCommerceConfig);
      case 'magento':
        return new MagentoAdapter(config as MagentoConfig);
      case 'bigcommerce':
        return new BigCommerceAdapter(config as BigCommerceConfig);
      default:
        throw new Error(`Unsupported platform: ${platform}`);
    }
  }

  /**
   * Create OAuth handler for Shopify
   */
  static createShopifyOAuthHandler(config: ShopifyConfig): ShopifyOAuthHandler {
    return new ShopifyOAuthHandler(config);
  }

  /**
   * Create OAuth handler for BigCommerce
   */
  static createBigCommerceOAuthHandler(config: BigCommerceConfig): BigCommerceOAuthHandler {
    return new BigCommerceOAuthHandler(config);
  }

  /**
   * Create webhook handler for Shopify
   */
  static createShopifyWebhookHandler(webhookSecret: string, apiVersion: string = '2023-10'): ShopifyWebhookHandler {
    return new ShopifyWebhookHandler(webhookSecret, apiVersion);
  }

  /**
   * Create webhook manager for BigCommerce
   */
  static createBigCommerceWebhookManager(
    webhookSecret: string,
    storeHash: string,
    accessToken: string
  ): BigCommerceWebhookManager {
    return new BigCommerceWebhookManager(webhookSecret, storeHash, accessToken);
  }

  /**
   * Create platform rate limiter
   */
  static createPlatformRateLimiter(
    requestsPerMinute: number = 100,
    burstLimit: number = 20
  ): PlatformRateLimiter {
    return new PlatformRateLimiter({ requestsPerMinute, burstLimit });
  }

  /**
   * Create security manager
   */
  static createSecurityManager(options: {
    encryptionKey?: string;
    webhookSecret?: string;
    oauthStateSecret?: string;
    enableEncryption?: boolean;
    enableSignatureVerification?: boolean;
  }): SecurityManager {
    return new SecurityManager(options);
  }

  /**
   * Create compliance checker
   */
  static createComplianceChecker(config: {
    enablePCICheck?: boolean;
    enableAMLCheck?: boolean;
    enableKYC?: boolean;
    enableSanctionsScreening?: boolean;
    enableFraudDetection?: boolean;
    maxTransactionAmount?: number;
    dailyTransactionLimit?: number;
    weeklyTransactionLimit?: number;
    monthlyTransactionLimit?: number;
    highRiskCountries?: string[];
    merchantCategories?: string[];
  }): EcommerceComplianceChecker {
    return new EcommerceComplianceChecker({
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
      merchantCategories: [],
      ...config
    });
  }
}

/**
 * E-commerce Adapter Manager
 * Manages multiple adapters and provides unified interface
 */
export class EcommerceAdapterManager {
  private adapters: Map<string, EcommerceAdapter> = new Map();
  private rateLimiters: Map<string, PlatformRateLimiter> = new Map();

  /**
   * Register adapter for a platform
   */
  registerAdapter(platform: string, adapter: EcommerceAdapter): void {
    this.adapters.set(platform, adapter);
  }

  /**
   * Get adapter for a platform
   */
  getAdapter(platform: string): EcommerceAdapter | undefined {
    return this.adapters.get(platform);
  }

  /**
   * Get all registered adapters
   */
  getAllAdapters(): Map<string, EcommerceAdapter> {
    return new Map(this.adapters);
  }

  /**
   * Register rate limiter for a platform
   */
  registerRateLimiter(platform: string, rateLimiter: PlatformRateLimiter): void {
    this.rateLimiters.set(platform, rateLimiter);
  }

  /**
   * Get rate limiter for a platform
   */
  getRateLimiter(platform: string): PlatformRateLimiter | undefined {
    return this.rateLimiters.get(platform);
  }

  /**
   * Sync products from all platforms
   */
  async syncAllProducts(query?: any): Promise<Map<string, any[]>> {
    const results = new Map<string, any[]>();
    const promises: Promise<[string, any[]]>[] = [];

    for (const [platform, adapter] of this.adapters.entries()) {
      promises.push(
        (async () => {
          try {
            const products = await adapter.syncProducts(query);
            return [platform, products];
          } catch (error) {
            console.error(`Error syncing products from ${platform}:`, error);
            return [platform, []];
          }
        })()
      );
    }

    const productResults = await Promise.all(promises);
    productResults.forEach(([platform, products]) => {
      results.set(platform, products);
    });

    return results;
  }

  /**
   * Sync orders from all platforms
   */
  async syncAllOrders(query?: any): Promise<Map<string, any[]>> {
    const results = new Map<string, any[]>();
    const promises: Promise<[string, any[]]>[] = [];

    for (const [platform, adapter] of this.adapters.entries()) {
      promises.push(
        (async () => {
          try {
            const orders = await adapter.syncOrders(query);
            return [platform, orders];
          } catch (error) {
            console.error(`Error syncing orders from ${platform}:`, error);
            return [platform, []];
          }
        })()
      );
    }

    const orderResults = await Promise.all(promises);
    orderResults.forEach(([platform, orders]) => {
      results.set(platform, orders);
    });

    return results;
  }

  /**
   * Check health of all adapters
   */
  async checkAllAdaptersHealth(): Promise<Map<string, { status: string; latency: number }>> {
    const results = new Map<string, { status: string; latency: number }>();
    const promises: Promise<[string, { status: string; latency: number }]>[] = [];

    for (const [platform, adapter] of this.adapters.entries()) {
      promises.push(
        (async () => {
          try {
            const health = await adapter.healthCheck();
            return [platform, health];
          } catch (error) {
            return [platform, { status: 'error', latency: 0 }];
          }
        })()
      );
    }

    const healthResults = await Promise.all(promises);
    healthResults.forEach(([platform, health]) => {
      results.set(platform, health);
    });

    return results;
  }

  /**
   * Unregister adapter
   */
  unregisterAdapter(platform: string): boolean {
    return this.adapters.delete(platform);
  }
}

// Export types for specific platforms
export type {
  ShopifyConfig,
  WooCommerceConfig,
  MagentoConfig,
  BigCommerceConfig
} from './types';

// Export classes for direct usage
export {
  ShopifyAdapter,
  WooCommerceAdapter,
  MagentoAdapter,
  BigCommerceAdapter,
  ShopifyOAuthHandler,
  BigCommerceOAuthHandler,
  ShopifyWebhookHandler,
  BigCommerceWebhookManager,
  EcommerceRateLimiter,
  PlatformRateLimiter,
  SecurityManager,
  EcommerceComplianceChecker
};
