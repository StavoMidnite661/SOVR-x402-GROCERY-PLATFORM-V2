/**
 * Shopify Webhook Handler
 * Manages webhook verification, processing, and delivery
 */

import crypto from 'crypto';
import { WebhookPayload, WebhookResult } from '../base/types';

export interface ShopifyWebhookData {
  id: number;
  [key: string]: any;
}

export interface ShopifyWebhookHeaders {
  'X-Shopify-Topic': string;
  'X-Shopify-Shop-Domain': string;
  'X-Shopify-Webhook-Id': string;
  'X-Shopify-Webhook-Signature': string;
  'X-Shopify-Webhook-Timestamp': string;
  'X-Shopify-Api-Version': string;
}

export class ShopifyWebhookHandler {
  private webhookSecret: string;
  private apiVersion: string;

  constructor(webhookSecret: string, apiVersion: string = '2023-10') {
    this.webhookSecret = webhookSecret;
    this.apiVersion = apiVersion;
  }

  /**
   * Verify Shopify webhook signature
   */
  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    try {
      const computedSignature = crypto
        .createHmac('sha256', this.webhookSecret)
        .update(rawBody, 'utf8')
        .digest('base64');

      return crypto.timingSafeEqual(
        Buffer.from(signature),
        Buffer.from(computedSignature)
      );
    } catch (error) {
      console.error('Error verifying webhook signature:', error);
      return false;
    }
  }

  /**
   * Verify webhook timestamp to prevent replay attacks
   */
  verifyWebhookTimestamp(timestamp: string, toleranceMinutes: number = 5): boolean {
    try {
      const webhookTime = parseInt(timestamp, 10);
      const currentTime = Math.floor(Date.now() / 1000);
      const timeDifference = Math.abs(currentTime - webhookTime);
      const toleranceSeconds = toleranceMinutes * 60;

      return timeDifference <= toleranceSeconds;
    } catch (error) {
      console.error('Error verifying webhook timestamp:', error);
      return false;
    }
  }

  /**
   * Process webhook payload
   */
  async processWebhook(
    headers: ShopifyWebhookHeaders,
    rawBody: string
  ): Promise<WebhookResult> {
    try {
      // Verify signature
      const signature = headers['X-Shopify-Webhook-Signature'];
      if (!this.verifyWebhookSignature(rawBody, signature)) {
        return {
          success: false,
          processed: false,
          error: 'Invalid webhook signature'
        };
      }

      // Verify timestamp
      const timestamp = headers['X-Shopify-Webhook-Timestamp'];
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
        id: headers['X-Shopify-Webhook-Id'],
        type: this.mapShopifyTopicToWebhookType(headers['X-Shopify-Topic']),
        platform: 'shopify',
        data,
        createdAt: new Date(parseInt(timestamp, 10) * 1000),
        merchantId: headers['X-Shopify-Shop-Domain']
      };

      // Process webhook based on type
      const processResult = await this.handleWebhookType(webhookPayload);

      return {
        success: true,
        processed: true,
        message: `Webhook ${headers['X-Shopify-Topic']} processed successfully`,
        ...processResult
      };
    } catch (error: any) {
      console.error('Error processing Shopify webhook:', error);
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
      
      case 'order.cancelled':
        return await this.handleOrderCancel(payload.data);
      
      case 'order.paid':
        return await this.handleOrderPayment(payload.data);
      
      case 'order.refunded':
        return await this.handleOrderRefund(payload.data);
      
      case 'product.created':
        return await this.handleProductCreate(payload.data);
      
      case 'product.updated':
        return await this.handleProductUpdate(payload.data);
      
      case 'product.deleted':
        return await this.handleProductDelete(payload.data);
      
      case 'customer.created':
        return await this.handleCustomerCreate(payload.data);
      
      case 'customer.updated':
        return await this.handleCustomerUpdate(payload.data);
      
      case 'fulfillment.created':
        return await this.handleFulfillmentCreate(payload.data);
      
      case 'inventory.updated':
        return await this.handleInventoryUpdate(payload.data);
      
      default:
        console.log(`Unhandled webhook type: ${payload.type}`);
        return {};
    }
  }

  /**
   * Handle order creation webhook
   */
  private async handleOrderCreate(orderData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing order creation:', orderData.id);
    
    // Validate order data
    if (!orderData.id || !orderData.email) {
      throw new Error('Invalid order data');
    }

    // Store order for processing
    // This would typically save to database or trigger order processing workflow
    
    return {
      message: `Order ${orderData.id} created successfully`
    };
  }

  /**
   * Handle order update webhook
   */
  private async handleOrderUpdate(orderData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing order update:', orderData.id);
    
    // Update order in system
    // This would typically update order status, payment info, etc.
    
    return {
      message: `Order ${orderData.id} updated successfully`
    };
  }

  /**
   * Handle order cancellation webhook
   */
  private async handleOrderCancel(orderData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing order cancellation:', orderData.id);
    
    // Cancel order and handle refunds if needed
    // This would typically trigger cancellation workflow
    
    return {
      message: `Order ${orderData.id} cancelled successfully`
    };
  }

  /**
   * Handle order payment webhook
   */
  private async handleOrderPayment(orderData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing order payment:', orderData.id);
    
    // Update payment status
    // This would typically confirm payment and trigger fulfillment
    
    return {
      message: `Order ${orderData.id} payment processed successfully`
    };
  }

  /**
   * Handle order refund webhook
   */
  private async handleOrderRefund(orderData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing order refund:', orderData.id);
    
    // Handle refund processing
    // This would typically update financial records and inventory
    
    return {
      message: `Order ${orderData.id} refund processed successfully`
    };
  }

  /**
   * Handle product creation webhook
   */
  private async handleProductCreate(productData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing product creation:', productData.id);
    
    // Add new product to catalog
    // This would typically sync product to external systems
    
    return {
      message: `Product ${productData.id} created successfully`
    };
  }

  /**
   * Handle product update webhook
   */
  private async handleProductUpdate(productData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing product update:', productData.id);
    
    // Update product information
    // This would typically sync changes to external systems
    
    return {
      message: `Product ${productData.id} updated successfully`
    };
  }

  /**
   * Handle product deletion webhook
   */
  private async handleProductDelete(productData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing product deletion:', productData.id);
    
    // Remove product from catalog
    // This would typically remove from external systems
    
    return {
      message: `Product ${productData.id} deleted successfully`
    };
  }

  /**
   * Handle customer creation webhook
   */
  private async handleCustomerCreate(customerData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing customer creation:', customerData.id);
    
    // Add new customer to CRM
    // This would typically sync customer data
    
    return {
      message: `Customer ${customerData.id} created successfully`
    };
  }

  /**
   * Handle customer update webhook
   */
  private async handleCustomerUpdate(customerData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing customer update:', customerData.id);
    
    // Update customer information
    // This would typically sync changes
    
    return {
      message: `Customer ${customerData.id} updated successfully`
    };
  }

  /**
   * Handle fulfillment creation webhook
   */
  private async handleFulfillmentCreate(fulfillmentData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing fulfillment creation:', fulfillmentData.id);
    
    // Update fulfillment status
    // This would typically trigger shipping notifications
    
    return {
      message: `Fulfillment ${fulfillmentData.id} created successfully`
    };
  }

  /**
   * Handle inventory update webhook
   */
  private async handleInventoryUpdate(inventoryData: ShopifyWebhookData): Promise<Partial<WebhookResult>> {
    console.log('Processing inventory update:', inventoryData);
    
    // Update inventory levels
    // This would typically sync inventory across systems
    
    return {
      message: 'Inventory updated successfully'
    };
  }

  /**
   * Map Shopify webhook topic to internal webhook type
   */
  private mapShopifyTopicToWebhookType(topic: string): string {
    const topicMap: { [key: string]: string } = {
      'orders/create': 'order.created',
      'orders/updated': 'order.updated',
      'orders/paid': 'order.paid',
      'orders/cancelled': 'order.cancelled',
      'orders/refunded': 'order.refunded',
      'products/create': 'product.created',
      'products/update': 'product.updated',
      'products/delete': 'product.deleted',
      'customers/create': 'customer.created',
      'customers/update': 'customer.updated',
      'fulfillments/create': 'fulfillment.created',
      'inventory_levels/update': 'inventory.updated'
    };

    return topicMap[topic] || topic;
  }

  /**
   * Generate webhook delivery retry logic
   */
  generateRetrySchedule(): number[] {
    // Exponential backoff: 1s, 2s, 4s, 8s, 16s, 32s, 64s, then give up
    return [1000, 2000, 4000, 8000, 16000, 32000, 64000];
  }

  /**
   * Check if webhook should be retried based on error
   */
  shouldRetry(error: any, attempt: number): boolean {
    // Retry on server errors (5xx) and network issues
    if (error.response?.status >= 500) {
      return attempt < 8; // Max 8 attempts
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
  createTestWebhookPayload(topic: string, shopDomain: string, data: any): {
    headers: ShopifyWebhookHeaders;
    body: string;
  } {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const webhookId = crypto.randomBytes(16).toString('hex');
    const body = JSON.stringify(data);

    const headers: ShopifyWebhookHeaders = {
      'X-Shopify-Topic': topic,
      'X-Shopify-Shop-Domain': shopDomain,
      'X-Shopify-Webhook-Id': webhookId,
      'X-Shopify-Webhook-Signature': crypto
        .createHmac('sha256', this.webhookSecret)
        .update(body, 'utf8')
        .digest('base64'),
      'X-Shopify-Webhook-Timestamp': timestamp,
      'X-Shopify-Api-Version': this.apiVersion
    };

    return { headers, body };
  }
}
