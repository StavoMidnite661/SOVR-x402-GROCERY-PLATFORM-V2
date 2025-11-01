/**
 * Shopify OAuth Handler
 * Manages OAuth2 flow for Shopify app authentication
 */

import crypto from 'crypto';
import axios from 'axios';
import { OAuthConfig } from '../base/types';

export interface ShopifyOAuthConfig extends OAuthConfig {
  shopDomain: string;
  scopes: string[];
  redirectUri: string;
}

export interface ShopifyAuthUrl {
  url: string;
  state: string;
  nonce: string;
}

export interface ShopifyTokenResponse {
  access_token: string;
  scope: string;
}

export class ShopifyOAuthHandler {
  private config: ShopifyOAuthConfig;

  constructor(config: ShopifyOAuthConfig) {
    this.config = config;
  }

  /**
   * Generate Shopify authorization URL
   */
  generateAuthUrl(): ShopifyAuthUrl {
    const state = this.generateSecureState();
    const nonce = crypto.randomBytes(16).toString('hex');
    
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      scope: this.config.scopes.join(','),
      redirect_uri: this.config.redirectUri,
      state: state,
      nonce: nonce,
      // Shopify-specific parameters
      'grant_options[]': 'per-user'
    });

    const authUrl = `${this.config.authUrl}?${params.toString()}`;
    
    return {
      url: authUrl,
      state,
      nonce
    };
  }

  /**
   * Exchange authorization code for access token
   */
  async exchangeCodeForToken(code: string, state: string): Promise<ShopifyTokenResponse> {
    try {
      const response = await axios.post(
        this.config.tokenUrl,
        {
          grant_type: 'authorization_code',
          code,
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret
        },
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          timeout: 10000
        }
      );

      return response.data;
    } catch (error: any) {
      console.error('Shopify token exchange error:', error);
      throw new Error(`Failed to exchange code for token: ${error.message}`);
    }
  }

  /**
   * Refresh access token
   */
  async refreshToken(refreshToken: string): Promise<ShopifyTokenResponse> {
    try {
      const response = await axios.post(
        this.config.tokenUrl,
        {
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret
        },
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          timeout: 10000
        }
      );

      return response.data;
    } catch (error: any) {
      console.error('Shopify token refresh error:', error);
      throw new Error(`Failed to refresh token: ${error.message}`);
    }
  }

  /**
   * Verify OAuth callback parameters
   */
  verifyCallback(params: URLSearchParams): { valid: boolean; error?: string } {
    // Check for error parameter
    if (params.has('error')) {
      const error = params.get('error');
      const errorDescription = params.get('error_description') || '';
      return {
        valid: false,
        error: `${error}: ${errorDescription}`
      };
    }

    // Check required parameters
    if (!params.has('code') || !params.has('state')) {
      return {
        valid: false,
        error: 'Missing required OAuth parameters'
      };
    }

    return { valid: true };
  }

  /**
   * Validate state parameter
   */
  validateState(state: string, expectedState: string): boolean {
    return state === expectedState;
  }

  /**
   * Generate secure state parameter
   */
  private generateSecureState(): string {
    const timestamp = Date.now().toString();
    const randomData = crypto.randomBytes(16).toString('hex');
    const data = `${timestamp}.${randomData}`;
    
    // Sign the state with client secret
    const signature = crypto
      .createHmac('sha256', this.config.clientSecret)
      .update(data)
      .digest('hex');
    
    const statePayload = {
      data,
      signature
    };
    
    return Buffer.from(JSON.stringify(statePayload)).toString('base64');
  }

  /**
   * Parse and validate state parameter
   */
  parseState(state: string): { valid: boolean; timestamp?: number; error?: string } {
    try {
      const decoded = JSON.parse(Buffer.from(state, 'base64').toString('utf8'));
      const { data, signature } = decoded;
      
      // Verify signature
      const expectedSignature = crypto
        .createHmac('sha256', this.config.clientSecret)
        .update(data)
        .digest('hex');
      
      if (signature !== expectedSignature) {
        return { valid: false, error: 'Invalid state signature' };
      }
      
      // Parse timestamp
      const [timestamp] = data.split('.');
      const ts = parseInt(timestamp, 10);
      
      // Check if state is not too old (1 hour)
      if (Date.now() - ts > 3600000) {
        return { valid: false, error: 'State expired' };
      }
      
      return { valid: true, timestamp: ts };
    } catch (error) {
      return { valid: false, error: 'Invalid state format' };
    }
  }

  /**
   * Get required Shopify scopes for the application
   */
  getRequiredScopes(): string[] {
    return [
      'read_products',
      'write_products',
      'read_orders',
      'write_orders',
      'read_customers',
      'write_customers',
      'read_fulfillments',
      'write_fulfillments',
      'read_shipping',
      'write_shipping',
      'read_analytics',
      'read_price_rules',
      'write_price_rules',
      'read_discounts',
      'write_discounts',
      'read_inventory',
      'write_inventory',
      'read_locations'
    ];
  }

  /**
   * Check if scope is granted
   */
  isScopeGranted(grantedScopes: string, requiredScope: string): boolean {
    const scopes = grantedScopes.split(',').map(s => s.trim());
    return scopes.includes(requiredScope);
  }

  /**
   * Validate shop domain format
   */
  validateShopDomain(shopDomain: string): boolean {
    const shopDomainPattern = /^[a-zA-Z0-9][a-zA-Z0-9-]*[a-zA-Z0-9]*\.myshopify\.com$/;
    return shopDomainPattern.test(shopDomain);
  }

  /**
   * Install app on Shopify store
   */
  async installApp(shopDomain: string, accessToken: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Register webhooks
      await this.registerWebhooks(shopDomain, accessToken);
      
      return { success: true };
    } catch (error: any) {
      console.error('App installation error:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Register webhooks for the app
   */
  private async registerWebhooks(shopDomain: string, accessToken: string): Promise<void> {
    const webhookUrl = `${this.config.redirectUri}/webhooks`;
    
    const webhooks = [
      { topic: 'orders/create', address: webhookUrl },
      { topic: 'orders/updated', address: webhookUrl },
      { topic: 'orders/paid', address: webhookUrl },
      { topic: 'orders/cancelled', address: webhookUrl },
      { topic: 'orders/refunded', address: webhookUrl },
      { topic: 'products/create', address: webhookUrl },
      { topic: 'products/update', address: webhookUrl },
      { topic: 'products/delete', address: webhookUrl },
      { topic: 'customers/create', address: webhookUrl },
      { topic: 'customers/update', address: webhookUrl },
      { topic: 'fulfillments/create', address: webhookUrl },
      { topic: 'inventory_levels/update', address: webhookUrl }
    ];

    for (const webhook of webhooks) {
      try {
        await axios.post(
          `https://${shopDomain}/admin/api/${this.config.apiVersion}/webhooks.json`,
          {
            webhook: {
              topic: webhook.topic,
              address: webhook.address,
              format: 'json'
            }
          },
          {
            headers: {
              'X-Shopify-Access-Token': accessToken,
              'Content-Type': 'application/json'
            }
          }
        );
      } catch (error) {
        console.error(`Failed to register webhook ${webhook.topic}:`, error);
      }
    }
  }

  /**
   * Uninstall app from Shopify store
   */
  async uninstallApp(shopDomain: string, accessToken: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Get all webhooks
      const webhooksResponse = await axios.get(
        `https://${shopDomain}/admin/api/${this.config.apiVersion}/webhooks.json`,
        {
          headers: {
            'X-Shopify-Access-Token': accessToken
          }
        }
      );

      const webhooks = webhooksResponse.data.webhooks;

      // Delete app webhooks
      for (const webhook of webhooks) {
        try {
          await axios.delete(
            `https://${shopDomain}/admin/api/${this.config.apiVersion}/webhooks/${webhook.id}.json`,
            {
              headers: {
                'X-Shopify-Access-Token': accessToken
              }
            }
          );
        } catch (error) {
          console.error(`Failed to delete webhook ${webhook.id}:`, error);
        }
      }

      return { success: true };
    } catch (error: any) {
      console.error('App uninstallation error:', error);
      return { success: false, error: error.message };
    }
  }
}
