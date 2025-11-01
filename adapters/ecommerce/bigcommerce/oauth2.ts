/**
 * BigCommerce OAuth2 Handler
 * Manages OAuth2 flow for BigCommerce app authentication
 */

import axios from 'axios';
import crypto from 'crypto';
import { OAuthConfig } from '../base/types';

export interface BigCommerceOAuthConfig extends OAuthConfig {
  storeHash: string;
  clientSecret: string;
  scopes: string[];
  redirectUri: string;
}

export interface BigCommerceAuthUrl {
  url: string;
  state: string;
  scope: string;
}

export interface BigCommerceTokenResponse {
  access_token: string;
  scope: string;
  token_type: string;
  expires_in: number;
  refresh_token?: string;
  context: string;
  user: {
    id: number;
    email: string;
  };
  account: {
    id: number;
    name: string;
    zip_code: string;
    country_code: string;
  };
  store_id: number;
}

export interface BigCommerceScope {
  name: string;
  description: string;
  has_access: boolean;
}

export class BigCommerceOAuthHandler {
  private config: BigCommerceOAuthConfig;

  constructor(config: BigCommerceOAuthConfig) {
    this.config = config;
  }

  /**
   * Generate BigCommerce authorization URL
   */
  generateAuthUrl(userId?: string): BigCommerceAuthUrl {
    const state = this.generateSecureState(userId);
    const scope = this.config.scopes.join(' ');
    
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope,
      state
    });

    const authUrl = `https://login.bigcommerce.com/oauth2/authorize?${params.toString()}`;
    
    return {
      url: authUrl,
      state,
      scope
    };
  }

  /**
   * Exchange authorization code for access token
   */
  async exchangeCodeForToken(code: string, scope: string, context: string): Promise<BigCommerceTokenResponse> {
    try {
      const response = await axios.post(
        'https://login.bigcommerce.com/oauth2/token',
        {
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          code,
          scope,
          grant_type: 'authorization_code',
          redirect_uri: this.config.redirectUri,
          context
        },
        {
          headers: {
            'Content-Type': 'application/json'
          },
          timeout: 10000
        }
      );

      return response.data;
    } catch (error: any) {
      console.error('BigCommerce token exchange error:', error);
      throw new Error(`Failed to exchange code for token: ${error.message}`);
    }
  }

  /**
   * Refresh access token
   */
  async refreshToken(refreshToken: string): Promise<BigCommerceTokenResponse> {
    try {
      const response = await axios.post(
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

      return response.data;
    } catch (error: any) {
      console.error('BigCommerce token refresh error:', error);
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
    if (!params.has('code') || !params.has('scope') || !params.has('context')) {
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
    try {
      const decoded = JSON.parse(Buffer.from(state, 'base64').toString('utf8'));
      const { data, signature } = decoded;
      
      // Verify signature
      const expectedSignature = crypto
        .createHmac('sha256', this.config.clientSecret)
        .update(data)
        .digest('hex');
      
      return signature === expectedSignature;
    } catch (error) {
      return false;
    }
  }

  /**
   * Generate secure state parameter
   */
  private generateSecureState(userId?: string): string {
    const timestamp = Date.now().toString();
    const randomData = crypto.randomBytes(16).toString('hex');
    const data = JSON.stringify({
      timestamp,
      randomData,
      userId: userId || 'anonymous'
    });
    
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
  parseState(state: string): { valid: boolean; userId?: string; error?: string } {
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
      
      const parsedData = JSON.parse(data);
      
      // Check if state is not too old (1 hour)
      const age = Date.now() - parseInt(parsedData.timestamp, 10);
      if (age > 3600000) {
        return { valid: false, error: 'State expired' };
      }
      
      return { 
        valid: true, 
        userId: parsedData.userId 
      };
    } catch (error) {
      return { valid: false, error: 'Invalid state format' };
    }
  }

  /**
   * Get available BigCommerce scopes
   */
  getAvailableScopes(): BigCommerceScope[] {
    return [
      {
        name: 'store_v2_products_read',
        description: 'View products',
        has_access: false
      },
      {
        name: 'store_v2_products_write',
        description: 'Manage products',
        has_access: false
      },
      {
        name: 'store_v2_orders_read',
        description: 'View orders',
        has_access: false
      },
      {
        name: 'store_v2_orders_write',
        description: 'Manage orders',
        has_access: false
      },
      {
        name: 'store_v2_customers_read',
        description: 'View customers',
        has_access: false
      },
      {
        name: 'store_v2_customers_write',
        description: 'Manage customers',
        has_access: false
      },
      {
        name: 'store_v2_marketing_read',
        description: 'View marketing data',
        has_access: false
      },
      {
        name: 'store_v2_marketing_write',
        description: 'Manage marketing data',
        has_access: false
      },
      {
        name: 'store_v2_information_read',
        description: 'View store information',
        has_access: false
      },
      {
        name: 'store_v2_locations_read',
        description: 'View locations',
        has_access: false
      },
      {
        name: 'store_v2_inventory_read',
        description: 'View inventory',
        has_access: false
      },
      {
        name: 'store_v2_inventory_write',
        description: 'Manage inventory',
        has_access: false
      },
      {
        name: 'store_v2_shipping_read',
        description: 'View shipping data',
        has_access: false
      },
      {
        name: 'store_v2_shipping_write',
        description: 'Manage shipping data',
        has_access: false
      },
      {
        name: 'store_v2_tax_read',
        description: 'View tax data',
        has_access: false
      },
      {
        name: 'store_v2_tax_write',
        description: 'Manage tax data',
        has_access: false
      },
      {
        name: 'store_v2_checkouts_read',
        description: 'View checkout data',
        has_access: false
      },
      {
        name: 'store_v2_checkouts_write',
        description: 'Manage checkout data',
        has_access: false
      },
      {
        name: 'store_v2_webhooks_read',
        description: 'View webhooks',
        has_access: false
      },
      {
        name: 'store_v2_webhooks_write',
        description: 'Manage webhooks',
        has_access: false
      },
      {
        name: 'store_v2_log_read',
        description: 'View logs',
        has_access: false
      },
      {
        name: 'store_v2_payments_read',
        description: 'View payment data',
        has_access: false
      },
      {
        name: 'store_v2_payments_write',
        description: 'Manage payment data',
        has_access: false
      }
    ];
  }

  /**
   * Get default required scopes for the application
   */
  getRequiredScopes(): string[] {
    return [
      'store_v2_products_read',
      'store_v2_orders_read',
      'store_v2_customers_read',
      'store_v2_webhooks_read',
      'store_v2_webhooks_write'
    ];
  }

  /**
   * Check if scope is granted
   */
  isScopeGranted(grantedScopes: string, requiredScope: string): boolean {
    const scopes = grantedScopes.split(' ');
    return scopes.includes(requiredScope);
  }

  /**
   * Validate store hash format
   */
  validateStoreHash(storeHash: string): boolean {
    const storeHashPattern = /^[a-z0-9]+$/;
    return storeHashPattern.test(storeHash);
  }

  /**
   * Install app on BigCommerce store
   */
  async installApp(storeHash: string, accessToken: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Register webhooks
      await this.registerWebhooks(storeHash, accessToken);
      
      return { success: true };
    } catch (error: any) {
      console.error('BigCommerce app installation error:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Register webhooks for the app
   */
  private async registerWebhooks(storeHash: string, accessToken: string): Promise<void> {
    const webhookUrl = `${this.config.redirectUri}/webhooks`;
    
    const webhooks = [
      { scope: 'store/order/created', destination: webhookUrl },
      { scope: 'store/order/updated', destination: webhookUrl },
      { scope: 'store/order/fulfilled', destination: webhookUrl },
      { scope: 'store/order/cancelled', destination: webhookUrl },
      { scope: 'store/order/refunded', destination: webhookUrl },
      { scope: 'store/product/created', destination: webhookUrl },
      { scope: 'store/product/updated', destination: webhookUrl },
      { scope: 'store/product/deleted', destination: webhookUrl },
      { scope: 'store/product/inventory/updated', destination: webhookUrl },
      { scope: 'store/customer/created', destination: webhookUrl },
      { scope: 'store/customer/updated', destination: webhookUrl },
      { scope: 'store/customer/deleted', destination: webhookUrl },
      { scope: 'store/customer/address/created', destination: webhookUrl },
      { scope: 'store/customer/address/updated', destination: webhookUrl },
      { scope: 'store/customer/address/deleted', destination: webhookUrl }
    ];

    const apiClient = axios.create({
      baseURL: `https://api.bigcommerce.com/stores/${storeHash}/v3`,
      headers: {
        'X-Auth-Token': accessToken,
        'Content-Type': 'application/json'
      }
    });

    for (const webhook of webhooks) {
      try {
        await apiClient.post('/hooks', {
          scope: webhook.scope,
          destination: webhook.destination,
          is_active: true
        });
      } catch (error) {
        console.error(`Failed to register webhook ${webhook.scope}:`, error);
      }
    }
  }

  /**
   * Uninstall app from BigCommerce store
   */
  async uninstallApp(storeHash: string, accessToken: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Get all webhooks
      const apiClient = axios.create({
        baseURL: `https://api.bigcommerce.com/stores/${storeHash}/v3`,
        headers: {
          'X-Auth-Token': accessToken,
          'Content-Type': 'application/json'
        }
      });

      const webhooksResponse = await apiClient.get('/hooks');
      const webhooks = webhooksResponse.data.data;

      // Delete app webhooks
      for (const webhook of webhooks) {
        try {
          await apiClient.delete(`/hooks/${webhook.id}`);
        } catch (error) {
          console.error(`Failed to delete webhook ${webhook.id}:`, error);
        }
      }

      return { success: true };
    } catch (error: any) {
      console.error('BigCommerce app uninstallation error:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get store information
   */
  async getStoreInfo(storeHash: string, accessToken: string): Promise<any> {
    try {
      const response = await axios.get(
        `https://api.bigcommerce.com/stores/${storeHash}/v2/store`,
        {
          headers: {
            'X-Auth-Token': accessToken,
            'Accept': 'application/json'
          }
        }
      );

      return response.data;
    } catch (error: any) {
      console.error('Error getting BigCommerce store info:', error);
      throw error;
    }
  }

  /**
   * Validate BigCommerce app credentials
   */
  async validateCredentials(clientId: string, clientSecret: string): Promise<{ valid: boolean; error?: string }> {
    try {
      // Test credentials by making a simple API call
      const response = await axios.post(
        'https://login.bigcommerce.com/oauth2/token',
        {
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: 'client_credentials'
        },
        {
          headers: {
            'Content-Type': 'application/json'
          }
        }
      );

      return { valid: response.status === 200 };
    } catch (error: any) {
      return { 
        valid: false, 
        error: error.response?.data?.error || 'Invalid credentials' 
      };
    }
  }
}
