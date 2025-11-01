/**
 * Security Utilities for E-commerce Adapters
 * Provides webhook verification, encryption, and secure communication
 */

import crypto from 'crypto';

export interface SecurityOptions {
  encryptionKey?: string;
  webhookSecret?: string;
  oauthStateSecret?: string;
  enableEncryption?: boolean;
  enableSignatureVerification?: boolean;
}

/**
 * Webhook signature verification for different platforms
 */
export class WebhookSecurity {
  private options: SecurityOptions;

  constructor(options: SecurityOptions) {
    this.options = options;
  }

  /**
   * Verify webhook signature using HMAC
   */
  verifyHMACSignature(payload: string, signature: string, secret: string): boolean {
    try {
      if (!signature || !secret) {
        return false;
      }

      const computedSignature = crypto
        .createHmac('sha256', secret)
        .update(payload, 'utf8')
        .digest('hex');

      // Handle different signature formats
      const cleanSignature = signature.replace(/^sha256=/, '');
      return crypto.timingSafeEqual(
        Buffer.from(computedSignature, 'hex'),
        Buffer.from(cleanSignature, 'hex')
      );
    } catch (error) {
      console.error('Error verifying HMAC signature:', error);
      return false;
    }
  }

  /**
   * Verify webhook signature using RSA
   */
  verifyRSASignature(payload: string, signature: string, publicKey: string): boolean {
    try {
      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(payload, 'utf8');
      return verifier.verify(publicKey, Buffer.from(signature, 'base64'));
    } catch (error) {
      console.error('Error verifying RSA signature:', error);
      return false;
    }
  }

  /**
   * Verify timestamp to prevent replay attacks
   */
  verifyTimestamp(timestamp: string, toleranceSeconds: number = 300): boolean {
    try {
      const now = Math.floor(Date.now() / 1000);
      const requestTime = parseInt(timestamp, 10);
      return Math.abs(now - requestTime) <= toleranceSeconds;
    } catch (error) {
      return false;
    }
  }

  /**
   * Generate webhook ID for idempotency
   */
  generateWebhookId(payload: string, timestamp: string): string {
    const data = payload + timestamp;
    return crypto.createHash('sha256').update(data).digest('hex');
  }
}

/**
 * OAuth state management for security
 */
export class OAuthSecurity {
  private options: SecurityOptions;

  constructor(options: SecurityOptions) {
    this.options = options;
  }

  /**
   * Generate secure state parameter for OAuth flow
   */
  generateState(userId: string, returnUrl?: string): string {
    const timestamp = Date.now().toString();
    const nonce = crypto.randomBytes(16).toString('hex');
    const payload = {
      userId,
      returnUrl,
      timestamp,
      nonce
    };

    const jsonPayload = JSON.stringify(payload);
    
    if (this.options.oauthStateSecret) {
      const signature = crypto
        .createHmac('sha256', this.options.oauthStateSecret)
        .update(jsonPayload)
        .digest('hex');
      
      return Buffer.from(JSON.stringify({ payload, signature })).toString('base64');
    }

    return Buffer.from(jsonPayload).toString('base64');
  }

  /**
   * Validate and parse OAuth state parameter
   */
  validateState(state: string): { valid: boolean; userId?: string; returnUrl?: string } {
    try {
      const decoded = JSON.parse(Buffer.from(state, 'base64').toString('utf8'));
      
      if (decoded.signature && this.options.oauthStateSecret) {
        // Verify signature
        const { payload, signature } = decoded;
        const computedSignature = crypto
          .createHmac('sha256', this.options.oauthStateSecret)
          .update(JSON.stringify(payload))
          .digest('hex');
        
        if (signature !== computedSignature) {
          return { valid: false };
        }

        // Check timestamp (1 hour expiry)
        const age = Date.now() - payload.timestamp;
        if (age > 3600000) {
          return { valid: false };
        }

        return {
          valid: true,
          userId: payload.userId,
          returnUrl: payload.returnUrl
        };
      } else {
        // Legacy format without signature
        const payload = decoded.payload || decoded;
        return {
          valid: true,
          userId: payload.userId,
          returnUrl: payload.returnUrl
        };
      }
    } catch (error) {
      console.error('Error validating OAuth state:', error);
      return { valid: false };
    }
  }
}

/**
 * Data encryption/decryption utilities
 */
export class EncryptionService {
  private options: SecurityOptions;
  private algorithm = 'aes-256-gcm';

  constructor(options: SecurityOptions) {
    this.options = options;
  }

  /**
   * Encrypt sensitive data
   */
  encrypt(data: string): { encrypted: string; iv: string; tag: string } {
    if (!this.options.encryptionKey) {
      throw new Error('Encryption key not configured');
    }

    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipher(this.algorithm, this.options.encryptionKey);
    cipher.setAAD(Buffer.from('ecommerce-adapter', 'utf8'));

    let encrypted = cipher.update(data, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const tag = cipher.getAuthTag();

    return {
      encrypted,
      iv: iv.toString('hex'),
      tag: tag.toString('hex')
    };
  }

  /**
   * Decrypt sensitive data
   */
  decrypt(encryptedData: { encrypted: string; iv: string; tag: string }): string {
    if (!this.options.encryptionKey) {
      throw new Error('Encryption key not configured');
    }

    const decipher = crypto.createDecipher(this.algorithm, this.options.encryptionKey);
    decipher.setAAD(Buffer.from('ecommerce-adapter', 'utf8'));
    decipher.setAuthTag(Buffer.from(encryptedData.tag, 'hex'));

    let decrypted = decipher.update(encryptedData.encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }

  /**
   * Hash sensitive data (one-way)
   */
  hash(data: string): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  /**
   * Generate secure random token
   */
  generateToken(length: number = 32): string {
    return crypto.randomBytes(length).toString('hex');
  }
}

/**
 * API key validation and management
 */
export class APIKeyManager {
  private apiKeys: Map<string, { key: string; permissions: string[]; expiresAt?: Date }> = new Map();

  /**
   * Register API key with permissions
   */
  registerKey(keyId: string, key: string, permissions: string[], expiresAt?: Date): void {
    this.apiKeys.set(keyId, { key, permissions, expiresAt });
  }

  /**
   * Validate API key and check permissions
   */
  validateKey(keyId: string, apiKey: string, requiredPermission?: string): boolean {
    const keyData = this.apiKeys.get(keyId);
    if (!keyData) {
      return false;
    }

    // Check if key matches
    if (keyData.key !== apiKey) {
      return false;
    }

    // Check if key is expired
    if (keyData.expiresAt && keyData.expiresAt < new Date()) {
      return false;
    }

    // Check permissions
    if (requiredPermission && !keyData.permissions.includes(requiredPermission)) {
      return false;
    }

    return true;
  }

  /**
   * Revoke API key
   */
  revokeKey(keyId: string): boolean {
    return this.apiKeys.delete(keyId);
  }

  /**
   * Get key info (without the actual key)
   */
  getKeyInfo(keyId: string): { permissions: string[]; expiresAt?: Date } | null {
    const keyData = this.apiKeys.get(keyId);
    if (!keyData) {
      return null;
    }

    return {
      permissions: keyData.permissions,
      expiresAt: keyData.expiresAt
    };
  }
}

/**
 * Comprehensive security manager for e-commerce adapters
 */
export class SecurityManager {
  public webhook: WebhookSecurity;
  public oauth: OAuthSecurity;
  public encryption: EncryptionService;
  public apiKeys: APIKeyManager;

  constructor(options: SecurityOptions) {
    this.webhook = new WebhookSecurity(options);
    this.oauth = new OAuthSecurity(options);
    this.encryption = new EncryptionService(options);
    this.apiKeys = new APIKeyManager();
  }

  /**
   * Comprehensive security validation
   */
  validateRequest(options: {
    payload?: string;
    signature?: string;
    timestamp?: string;
    apiKey?: string;
    keyId?: string;
    requiredPermission?: string;
  }): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // Validate webhook signature if provided
    if (options.payload && options.signature && this.options.webhookSecret) {
      if (!this.webhook.verifyHMACSignature(options.payload, options.signature, this.options.webhookSecret)) {
        errors.push('Invalid webhook signature');
      }
    }

    // Validate timestamp if provided
    if (options.timestamp && !this.webhook.verifyTimestamp(options.timestamp)) {
      errors.push('Invalid or expired timestamp');
    }

    // Validate API key if provided
    if (options.apiKey && options.keyId) {
      if (!this.apiKeys.validateKey(options.keyId, options.apiKey, options.requiredPermission)) {
        errors.push('Invalid API key or insufficient permissions');
      }
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }
}
