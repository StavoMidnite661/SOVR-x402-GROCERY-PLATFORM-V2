/**
 * BigCommerce Webhook Management
 * Manages webhook creation, validation, processing, and delivery for BigCommerce
 */

import axios from 'axios';
import crypto from 'crypto';
import { WebhookPayload, WebhookResult } from '../base/types';

export interface BigCommerceWebhook {
  id: number;
  client_id: string;
  created_at: number;
  updated_at: number;
  date_created: string;
  date_modified: string;
  scope: string;
  is_active: boolean;
  destination: string;
  headers: any;
  hash: string;
  source: string;
  name: string;
}

export interface BigCommerceWebhookEvent {
  scope: string;
  store_id: string;
  data: {
    type: string;
    id: number;
    [key: string]: any;
  };
  created_at: number;
  producer: string;
  channel_id?: number;
}

export class BigCommerceWebhookManager {
  private webhookSecret: string;
  private storeHash: string;
  private accessToken: string;
  private apiClient: AxiosInstance;

  constructor(
    webhookSecret: string,
    storeHash: string,
    accessToken: string
  ) {
    this.webhookSecret = webhookSecret;
    this.storeHash = storeHash;
    this.accessToken = accessToken;

    this.apiClient = axios.create({
      baseURL: `https://api.bigcommerce.com/stores/${storeHash}/v3`,
      headers: {
        'X-Auth-Token': accessToken,
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      timeout: 30000
    });
  }

  /**
   * Create a webhook
   */
  async createWebhook(
    scope: string,
    destination: string,
    isActive: boolean = true,
    headers?: any
  ): Promise<BigCommerceWebhook> {
    try {
      const response = await this.apiClient.post('/hooks', {
        scope,
        destination,
        is_active: isActive,
        headers: headers || {}
      });

      return response.data.data;
    } catch (error: any) {
      console.error('Error creating BigCommerce webhook:', error);
      throw new Error(`Failed to create webhook: ${error.message}`);
    }
  }

  /**
   * Create multiple webhooks
   */
  async createWebhooks(
    webhookConfigs: Array<{
      scope: string;
      destination: string;
      isActive?: boolean;
      headers?: any;
    }>
  ): Promise<BigCommerceWebhook[]> {
    try {
      const promises = webhookConfigs.map(config => 
        this.createWebhook(config.scope, config.destination, config.isActive, config.headers)
      );

      return await Promise.all(promises);
    } catch (error: any) {
      console.error('Error creating BigCommerce webhooks:', error);
      throw new Error(`Failed to create webhooks: ${error.message}`);
    }
  }

  /**
   * List all webhooks
   */
  async listWebhooks(): Promise<BigCommerceWebhook[]> {
    try {
      const response = await this.apiClient.get('/hooks');
      return response.data.data;
    } catch (error: any) {
      console.error('Error listing BigCommerce webhooks:', error);
      throw new Error(`Failed to list webhooks: ${error.message}`);
    }
  }

  /**
   * Get webhook by ID
   */
  async getWebhook(webhookId: number): Promise<BigCommerceWebhook> {
    try {
      const response = await this.apiClient.get(`/hooks/${webhookId}`);
      return response.data.data;
    } catch (error: any) {
      console.error('Error getting BigCommerce webhook:', error);
      throw new Error(`Failed to get webhook: ${error.message}`);
    }
  }

  /**
   * Update webhook
   */
  async updateWebhook(
    webhookId: number,
    updates: {
      destination?: string;
      is_active?: boolean;
      headers?: any;
      scope?: string;
    }
  ): Promise<BigCommerceWebhook> {
    try {
      const response = await this.apiClient.put(`/hooks/${webhookId}`, updates);
      return response.data.data;
    } catch (error: any) {
      console.error('Error updating BigCommerce webhook:', error);
      throw new Error(`Failed to update webhook: ${error.message}`);
    }
  }

  /**
   * Delete webhook
   */
  async deleteWebhook(webhookId: number): Promise<boolean> {
    try {
      await this.apiClient.delete(`/hooks/${webhookId}`);
      return true;
    } catch (error: any) {
      console.error('Error deleting BigCommerce webhook:', error);
      throw new Error(`Failed to delete webhook: ${error.message}`);
    }
  }

  /**
   * Delete all webhooks
   */
  async deleteAllWebhooks(): Promise<boolean> {
    try {
      const webhooks = await this.listWebhooks();
      const promises = webhooks.map(webhook => this.deleteWebhook(webhook.id));
      await Promise.all(promises);
      return true;
    } catch (error: any) {
      console.error('Error deleting all BigCommerce webhooks:', error);
      throw new Error(`Failed to delete all webhooks: ${error.message}`);
    }
  }

  /**
   * Activate webhook
   */
  async activateWebhook(webhookId: number): Promise<boolean> {
    try {
      await this.updateWebhook(webhookId, { is_active: true });
      return true;
    } catch (error: any) {
      console.error('Error activating BigCommerce webhook:', error);
      return false;
    }
  }

  /**
   * Deactivate webhook
   */
  async deactivateWebhook(webhookId: number): Promise<boolean> {
    try {
      await this.updateWebhook(webhookId, { is_active: false });
      return true;
    } catch (error: any) {
      console.error('Error deactivating BigCommerce webhook:', error);
      return false;
    }
  }

  /**
   * Verify webhook signature
   */
  verifyWebhookSignature(
    payload: string,
    signature: string,
    secret: string = this.webhookSecret
  ): boolean {
    try {
      const computedSignature = crypto
        .createHmac('sha256', secret)
        .update(payload, 'utf8')
        .digest('hex');

      return crypto.timingSafeEqual(
        Buffer.from(signature, 'hex'),
        Buffer.from(computedSignature, 'hex')
      );
    } catch (error) {
      console.error('Error verifying BigCommerce webhook signature:', error);
      return false;
    }
  }

  /**
   * Verify webhook timestamp
   */
  verifyWebhookTimestamp(timestamp: number, toleranceMinutes: number = 5): boolean {
    const currentTime = Math.floor(Date.now() / 1000);
    const timeDifference = Math.abs(currentTime - timestamp);
    const toleranceSeconds = toleranceMinutes * 60;

    return timeDifference <= toleranceSeconds;
  }

  /**
   * Process webhook payload
   */
  async processWebhook(
    headers: Record<string, string>,
    rawBody: string
  ): Promise<WebhookResult> {
    try {
      // Verify signature
      const signature = headers['X-Bc-Signature'];
      if (!signature || !this.verifyWebhookSignature(rawBody, signature)) {
        return {
          success: false,
          processed: false,
          error: 'Invalid webhook signature'
        };
      }

      // Verify timestamp
      const timestamp = parseInt(headers['X-Bc-Timestamp'], 10);
      if (!this.verifyWebhookTimestamp(timestamp)) {
        return {
          success: false,
          processed: false,
          error: 'Webhook timestamp verification failed'
        };
      }

      // Parse webhook data
      const data = JSON.parse(rawBody);
      const webhookPayload: WebhookPayload = {
        id: `${data.scope}_${data.data.id}`,
        type: this.mapBigCommerceScopeToWebhookType(data.scope),
        platform: 'bigcommerce',
        data: data.data,
        createdAt: new Date(timestamp * 1000),
        merchantId: data.store_id
      };

      // Process webhook based on type
      const processResult = await this.handleWebhookType(webhookPayload);

      return {
        success: true,
        processed: true,
        message: `Webhook ${data.scope} processed successfully`,
        ...processResult
      };
    } catch (error: any) {
      console.error('Error processing BigCommerce webhook:', error);
      return {
        success: false,
        processed: false,
        error: error.message
      };
    }
  }

  /**
   * Handle specific webhook types
   */
  private async handleWebhookType(payload: WebhookPayload): Promise<Partial<WebhookResult>> {
    switch (payload.type) {
      case 'order.created':
        return await this.handleOrderCreate(payload.data);
      
      case 'order.updated':
        return await this.handleOrderUpdate(payload.data);
      
      case 'order.fulfilled':
        return await this.handleOrderFulfilled(payload.data);
      
      case 'order.cancelled':
        return await this.handleOrderCancelled(payload.data);
      
      case 'order.refunded':
        return await this.handleOrderRefunded(payload.data);
      
      case 'product.created':
        return await this.handleProductCreate(payload.data);
      
      case 'product.updated':
        return await this.handleProductUpdate(payload.data);
      
      case 'product.deleted':
        return await this.handleProductDeleted(payload.data);
      
      case 'product.inventory.updated':
        return await this.handleProductInventoryUpdated(payload.data);
      
      case 'customer.created':
        return await this.handleCustomerCreated(payload.data);
      
      case 'customer.updated':
        return await this.handleCustomerUpdated(payload.data);
      
      case 'customer.deleted':
        return await this.handleCustomerDeleted(payload.data);
      
      case 'customer.address.created':
        return await this.handleCustomerAddressCreated(payload.data);
      
      case 'customer.address.updated':
        return await this.handleCustomerAddressUpdated(payload.data);
      
      case 'customer.address.deleted':
        return await this.handleCustomerAddressDeleted(payload.data);
      
      default:
        console.log(`Unhandled webhook type: ${payload.type}`);
        return {};
    }
  }

  /**
   * Handle order creation webhook
   */
  private async handleOrderCreate(orderData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing order creation:', orderData.id);
    
    return {
      message: `Order ${orderData.id} created successfully`
    };
  }

  /**
   * Handle order update webhook
   */
  private async handleOrderUpdate(orderData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing order update:', orderData.id);
    
    return {
      message: `Order ${orderData.id} updated successfully`
    };
  }

  /**
   * Handle order fulfilled webhook
   */
  private async handleOrderFulfilled(orderData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing order fulfilled:', orderData.id);
    
    return {
      message: `Order ${orderData.id} fulfilled successfully`
    };
  }

  /**
   * Handle order cancelled webhook
   */
  private async handleOrderCancelled(orderData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing order cancelled:', orderData.id);
    
    return {
      message: `Order ${orderData.id} cancelled successfully`
    };
  }

  /**
   * Handle order refunded webhook
   */
  private async handleOrderRefunded(orderData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing order refunded:', orderData.id);
    
    return {
      message: `Order ${orderData.id} refunded successfully`
    };
  }

  /**
   * Handle product creation webhook
   */
  private async handleProductCreate(productData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing product creation:', productData.id);
    
    return {
      message: `Product ${productData.id} created successfully`
    };
  }

  /**
   * Handle product update webhook
   */
  private async handleProductUpdate(productData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing product update:', productData.id);
    
    return {
      message: `Product ${productData.id} updated successfully`
    };
  }

  /**
   * Handle product deletion webhook
   */
  private async handleProductDeleted(productData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing product deletion:', productData.id);
    
    return {
      message: `Product ${productData.id} deleted successfully`
    };
  }

  /**
   * Handle product inventory update webhook
   */
  private async handleProductInventoryUpdated(inventoryData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing product inventory update:', inventoryData);
    
    return {
      message: 'Product inventory updated successfully'
    };
  }

  /**
   * Handle customer creation webhook
   */
  private async handleCustomerCreated(customerData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing customer creation:', customerData.id);
    
    return {
      message: `Customer ${customerData.id} created successfully`
    };
  }

  /**
   * Handle customer update webhook
   */
  private async handleCustomerUpdated(customerData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing customer update:', customerData.id);
    
    return {
      message: `Customer ${customerData.id} updated successfully`
    };
  }

  /**
   * Handle customer deletion webhook
   */
  private async handleCustomerDeleted(customerData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing customer deletion:', customerData.id);
    
    return {
      message: `Customer ${customerData.id} deleted successfully`
    };
  }

  /**
   * Handle customer address creation webhook
   */
  private async handleCustomerAddressCreated(addressData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing customer address creation:', addressData.id);
    
    return {
      message: `Customer address ${addressData.id} created successfully`
    };
  }

  /**
   * Handle customer address update webhook
   */
  private async handleCustomerAddressUpdated(addressData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing customer address update:', addressData.id);
    
    return {
      message: `Customer address ${addressData.id} updated successfully`
    };
  }

  /**
   * Handle customer address deletion webhook
   */
  private async handleCustomerAddressDeleted(addressData: any): Promise<Partial<WebhookResult>> {
    console.log('Processing customer address deletion:', addressData.id);
    
    return {
      message: `Customer address ${addressData.id} deleted successfully`
    };
  }

  /**
   * Map BigCommerce scope to internal webhook type
   */
  private mapBigCommerceScopeToWebhookType(scope: string): string {
    const scopeMap: { [key: string]: string } = {
      'store/order/created': 'order.created',
      'store/order/updated': 'order.updated',
      'store/order/fulfilled': 'order.fulfilled',
      'store/order/cancelled': 'order.cancelled',
      'store/order/refunded': 'order.refunded',
      'store/product/created': 'product.created',
      'store/product/updated': 'product.updated',
      'store/product/deleted': 'product.deleted',
      'store/product/inventory/updated': 'product.inventory.updated',
      'store/customer/created': 'customer.created',
      'store/customer/updated': 'customer.updated',
      'store/customer/deleted': 'customer.deleted',
      'store/customer/address/created': 'customer.address.created',
      'store/customer/address/updated': 'customer.address.updated',
      'store/customer/address/deleted': 'customer.address.deleted'
    };

    return scopeMap[scope] || scope;
  }

  /**
   * Get available webhook scopes
   */
  getAvailableScopes(): Array<{ scope: string; description: string }> {
    return [
      { scope: 'store/order/created', description: 'Order created' },
      { scope: 'store/order/updated', description: 'Order updated' },
      { scope: 'store/order/fulfilled', description: 'Order fulfilled' },
      { scope: 'store/order/cancelled', description: 'Order cancelled' },
      { scope: 'store/order/refunded', description: 'Order refunded' },
      { scope: 'store/product/created', description: 'Product created' },
      { scope: 'store/product/updated', description: 'Product updated' },
      { scope: 'store/product/deleted', description: 'Product deleted' },
      { scope: 'store/product/inventory/updated', description: 'Product inventory updated' },
      { scope: 'store/customer/created', description: 'Customer created' },
      { scope: 'store/customer/updated', description: 'Customer updated' },
      { scope: 'store/customer/deleted', description: 'Customer deleted' },
      { scope: 'store/customer/address/created', description: 'Customer address created' },
      { scope: 'store/customer/address/updated', description: 'Customer address updated' },
      { scope: 'store/customer/address/deleted', description: 'Customer address deleted' }
    ];
  }

  /**
   * Generate webhook delivery retry schedule
   */
  generateRetrySchedule(): number[] {
    // BigCommerce uses exponential backoff with custom intervals
    return [1000, 2000, 4000, 8000, 16000, 32000, 64000, 128000];
  }

  /**
   * Check if webhook should be retried based on error
   */
  shouldRetry(error: any, attempt: number): boolean {
    // Retry on server errors (5xx) and network issues
    if (error.response?.status >= 500) {
      return attempt < 8; // Max 8 attempts for BigCommerce
    }

    // Don't retry on client errors (4xx) except 429 (rate limit)
    if (error.response?.status >= 400 && error.response?.status !== 429) {
      return false;
    }

    // Retry on network errors
    if (error.code === 'ECONNRESET' || error.code === 'ETIMEDOUT') {
      return attempt < 8;
    }

    return false;
  }

  /**
   * Create webhook payload for testing
   */
  createTestWebhookPayload(scope: string, storeId: string, data: any): {
    headers: Record<string, string>;
    body: string;
  } {
    const timestamp = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      scope,
      store_id: storeId,
      data,
      created_at: timestamp,
      producer: `stores/${storeId}`
    });

    const signature = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(body, 'utf8')
      .digest('hex');

    const headers = {
      'X-Bc-Signature': signature,
      'X-Bc-Timestamp': timestamp.toString(),
      'Content-Type': 'application/json'
    };

    return { headers, body };
  }
}
