/**
 * Security and Encryption Utilities
 * PCI DSS compliant security implementations
 */

import crypto from 'crypto';
import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'crypto';

export interface SecurityConfig {
  algorithm: string;
  keyLength: number;
  ivLength: number;
  iterations: number;
}

export interface TokenizationConfig {
  tokenPrefix: string;
  tokenLength: number;
  secretKey: string;
  formatPreserving: boolean;
}

export class SecurityUtils {
  private static readonly DEFAULT_ALGORITHM = 'aes-256-gcm';
  private static readonly DEFAULT_KEY_LENGTH = 32;
  private static readonly DEFAULT_IV_LENGTH = 16;

  /**
   * Encrypt sensitive data using AES-256-GCM
   */
  static encrypt(
    data: string,
    secretKey: string,
    algorithm: string = this.DEFAULT_ALGORITHM
  ): { encrypted: string; iv: string; tag: string } {
    try {
      const key = this.deriveKey(secretKey);
      const iv = randomBytes(this.DEFAULT_IV_LENGTH);
      
      const cipher = createCipheriv(algorithm, key, iv);
      let encrypted = cipher.update(data, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      
      const tag = cipher.getAuthTag();

      return {
        encrypted,
        iv: iv.toString('hex'),
        tag: tag.toString('hex')
      };
    } catch (error) {
      throw new Error(`Encryption failed: ${error.message}`);
    }
  }

  /**
   * Decrypt data using AES-256-GCM
   */
  static decrypt(
    encryptedData: { encrypted: string; iv: string; tag: string },
    secretKey: string,
    algorithm: string = this.DEFAULT_ALGORITHM
  ): string {
    try {
      const key = this.deriveKey(secretKey);
      const iv = Buffer.from(encryptedData.iv, 'hex');
      const tag = Buffer.from(encryptedData.tag, 'hex');

      const decipher = createDecipheriv(algorithm, key, iv);
      decipher.setAuthTag(tag);

      let decrypted = decipher.update(encryptedData.encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      return decrypted;
    } catch (error) {
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  /**
   * Generate cryptographically secure token
   */
  static generateToken(length: number = 32): string {
    return randomBytes(length).toString('hex');
  }

  /**
   * Generate format-preserving token (for card numbers, etc.)
   */
  static generateFormatPreservingToken(
    originalFormat: string,
    config: TokenizationConfig
  ): string {
    const secret = config.secretKey;
    const hash = createHash('sha256').update(secret + originalFormat).digest('hex');
    
    let token = '';
    let hashIndex = 0;
    
    for (let i = 0; i < originalFormat.length; i++) {
      const char = originalFormat[i];
      
      if (char === ' ' || char === '-' || char === '(' || char === ')' || char === '.') {
        token += char;
      } else if (/\d/.test(char)) {
        // Replace digit with token while preserving format
        const tokenDigit = parseInt(hash[hashIndex % hash.length], 16) % 10;
        token += tokenDigit.toString();
        hashIndex++;
      } else if (/[A-Za-z]/.test(char)) {
        // Replace letter with token while preserving case
        const code = hash[hashIndex % hash.length].charCodeAt(0) % 26;
        const base = char === char.toUpperCase() ? 65 : 97; // A/a
        token += String.fromCharCode(base + code);
        hashIndex++;
      } else {
        token += char;
      }
    }
    
    return token;
  }

  /**
   * Hash data with salt for secure storage
   */
  static hashWithSalt(data: string, salt?: string): { hash: string; salt: string } {
    const actualSalt = salt || randomBytes(32).toString('hex');
    const hash = createHash('sha256').update(data + actualSalt).digest('hex');
    
    return { hash, salt: actualSalt };
  }

  /**
   * Verify hash with salt
   */
  static verifyHash(data: string, hash: string, salt: string): boolean {
    const computedHash = createHash('sha256').update(data + salt).digest('hex');
    return computedHash === hash;
  }

  /**
   * Generate HMAC signature
   */
  static generateHMAC(data: string, secretKey: string, algorithm: string = 'sha256'): string {
    return crypto.createHmac(algorithm, secretKey).update(data).digest('hex');
  }

  /**
   * Verify HMAC signature
   */
  static verifyHMAC(data: string, signature: string, secretKey: string, algorithm: string = 'sha256'): boolean {
    const computedSignature = this.generateHMAC(data, secretKey, algorithm);
    return crypto.timingSafeEqual(
      Buffer.from(signature, 'hex'),
      Buffer.from(computedSignature, 'hex')
    );
  }

  /**
   * Mask sensitive data for logging
   */
  static maskSensitiveData(data: any, fieldsToMask: string[] = ['password', 'token', 'secret', 'key']): any {
    if (!data || typeof data !== 'object') {
      return data;
    }

    const masked = { ...data };

    for (const field of fieldsToMask) {
      if (field in masked) {
        const value = masked[field];
        if (typeof value === 'string') {
          masked[field] = '*'.repeat(Math.min(value.length, 8));
        } else if (typeof value === 'number') {
          masked[field] = '***';
        }
      }
    }

    // Recursively mask nested objects
    for (const key in masked) {
      if (typeof masked[key] === 'object' && masked[key] !== null) {
        masked[key] = this.maskSensitiveData(masked[key], fieldsToMask);
      }
    }

    return masked;
  }

  /**
   * PCI DSS compliant card tokenization
   */
  static tokenizeCardData(cardNumber: string, secretKey: string): string {
    const prefix = 'card_';
    const hash = createHash('sha256').update(cardNumber + secretKey).digest('hex');
    return prefix + hash.substring(0, 24); // 24 chars + prefix = 28 chars total
  }

  /**
   * Validate card number using Luhn algorithm
   */
  static validateCardNumber(cardNumber: string): boolean {
    const cleanNumber = cardNumber.replace(/\s|-/g, '');
    
    if (!/^\d+$/.test(cleanNumber)) {
      return false;
    }

    let sum = 0;
    let shouldDouble = false;

    for (let i = cleanNumber.length - 1; i >= 0; i--) {
      let digit = parseInt(cleanNumber[i], 10);

      if (shouldDouble) {
        digit *= 2;
        if (digit > 9) {
          digit -= 9;
        }
      }

      sum += digit;
      shouldDouble = !shouldDouble;
    }

    return sum % 10 === 0;
  }

  /**
   * Detect potential security vulnerabilities
   */
  static detectVulnerabilities(data: any): string[] {
    const vulnerabilities: string[] = [];

    if (typeof data === 'string') {
      if (data.includes('<script>') || data.includes('javascript:')) {
        vulnerabilities.push('Potential XSS attack detected');
      }
      if (data.includes('SQL injection') || data.includes('SELECT ') || data.includes('DROP ')) {
        vulnerabilities.push('Potential SQL injection attack detected');
      }
    }

    if (typeof data === 'object') {
      for (const key in data) {
        if (key.includes('__') || key.includes('constructor') || key.includes('prototype')) {
          vulnerabilities.push(`Suspicious property name detected: ${key}`);
        }
      }
    }

    return vulnerabilities;
  }

  private static deriveKey(secretKey: string): Buffer {
    return createHash('sha256').update(secretKey).digest();
  }
}

export class ComplianceValidator {
  /**
   * Validate PCI DSS compliance requirements
   */
  static validatePCICompliance(config: any): { compliant: boolean; issues: string[] } {
    const issues: string[] = [];

    // Check for sensitive data storage
    if (config.storeCardData === true) {
      issues.push('Storing raw card data violates PCI DSS requirements');
    }

    // Check for encryption
    if (!config.encryption || !config.encryption.enabled) {
      issues.push('Encryption not enabled');
    }

    // Check for tokenization
    if (!config.tokenization || !config.tokenization.enabled) {
      issues.push('Tokenization not implemented');
    }

    // Check for access controls
    if (!config.accessControls) {
      issues.push('Access controls not configured');
    }

    return {
      compliant: issues.length === 0,
      issues
    };
  }

  /**
   * Validate data retention compliance
   */
  static validateDataRetention(data: any, retentionPeriod: number): { compliant: boolean; issues: string[] } {
    const issues: string[] = [];
    const now = Date.now();

    if (data.createdAt && now - new Date(data.createdAt).getTime() > retentionPeriod) {
      issues.push('Data retention period exceeded');
    }

    return {
      compliant: issues.length === 0,
      issues
    };
  }

  /**
   * Validate audit trail completeness
   */
  static validateAuditTrail(events: any[]): { compliant: boolean; issues: string[] } {
    const issues: string[] = [];

    const requiredFields = ['timestamp', 'user', 'action', 'resource', 'result'];
    
    for (const event of events) {
      for (const field of requiredFields) {
        if (!event[field]) {
          issues.push(`Missing required audit field: ${field}`);
          break;
        }
      }
    }

    return {
      compliant: issues.length === 0,
      issues
    };
  }
}