import { ValueTransformer } from 'typeorm';
import { AES256GCM } from './aes-encryption';
import { EncryptedFieldValue } from './field-encryption';

/**
 * TypeORM ValueTransformer for field-level encryption
 * Automatically transforms data between database and application layer
 */
export class FieldEncryptionTransformer implements ValueTransformer {
  private aes256: AES256GCM;
  private encryptionCache = new Map<string, any>();
  private decryptionCache = new Map<string, any>();

  constructor(aes256: AES256GCM) {
    this.aes256 = aes256;
  }

  /**
   * Transforms database value to entity value (decryption)
   */
  to(value: any): any {
    if (!value) return value;

    try {
      // Check cache first
      const cacheKey = this.generateCacheKey(value);
      if (this.decryptionCache.has(cacheKey)) {
        return this.decryptionCache.get(cacheKey);
      }

      // Handle encrypted field value object
      if (typeof value === 'object' && value.encryptedData) {
        const decrypted = this.decryptEncryptedFieldValue(value as EncryptedFieldValue);
        
        // Cache result
        this.decryptionCache.set(cacheKey, decrypted);
        
        return decrypted;
      }

      // Handle string encrypted data (legacy format)
      if (typeof value === 'string' && this.isEncryptedString(value)) {
        const decrypted = this.decryptStringValue(value);
        
        // Cache result
        this.decryptionCache.set(cacheKey, decrypted);
        
        return decrypted;
      }

      // Return as-is if not encrypted
      return value;
    } catch (error) {
      console.error('Field decryption failed:', error);
      return value; // Return original value on failure
    }
  }

  /**
   * Transforms entity value to database value (encryption)
   */
  from(value: any): any {
    if (!value) return value;

    try {
      // Check cache first
      const cacheKey = this.generateCacheKey(value);
      if (this.encryptionCache.has(cacheKey)) {
        return this.encryptionCache.get(cacheKey);
      }

      // Determine if value needs encryption based on type and format
      if (this.shouldEncrypt(value)) {
        const encrypted = this.encryptForStorage(value);
        
        // Cache result
        this.encryptionCache.set(cacheKey, encrypted);
        
        return encrypted;
      }

      return value;
    } catch (error) {
      console.error('Field encryption failed:', error);
      return value; // Return original value on failure
    }
  }

  /**
   * Encrypts a value for database storage
   */
  private encryptForStorage(value: any, fieldConfig?: any): EncryptedFieldValue {
    // Generate field-specific AAD
    const aad = this.generateStorageAAD(fieldConfig);
    
    // Encrypt the value
    const encrypted = this.aes256.encrypt(
      typeof value === 'string' ? value : JSON.stringify(value),
      aad
    );

    return {
      encryptedData: encrypted,
      fieldName: fieldConfig?.fieldName || 'unknown',
      encryptionContext: fieldConfig?.context || 'database_storage',
      maskingApplied: false,
      version: fieldConfig?.version || '1.0'
    };
  }

  /**
   * Decrypts an encrypted field value
   */
  private decryptEncryptedFieldValue(encryptedValue: EncryptedFieldValue): any {
    const decrypted = this.aes256.decrypt(encryptedValue.encryptedData);
    
    // Try to parse as JSON
    try {
      return JSON.parse(decrypted.toString('utf8'));
    } catch {
      return decrypted.toString('utf8');
    }
  }

  /**
   * Decrypts a string value (legacy format support)
   */
  private decryptStringValue(encryptedString: string): string {
    // Legacy format: base64-encoded encrypted data with metadata
    try {
      const parts = encryptedString.split(':');
      if (parts.length !== 3) {
        return encryptedString; // Not in expected format
      }

      const [version, iv, authTag] = parts;
      const ciphertext = parts[3]; // This would be the actual encrypted data

      const encryptedData = {
        ciphertext: this.base64UrlDecode(ciphertext),
        iv: this.base64UrlDecode(iv),
        authTag: this.base64UrlDecode(authTag),
        algorithm: 'aes-256-gcm',
        timestamp: Date.now()
      };

      const decrypted = this.aes256.decrypt(encryptedData);
      return decrypted.toString('utf8');
    } catch (error) {
      console.warn('Failed to decrypt legacy format, returning original:', error);
      return encryptedString;
    }
  }

  /**
   * Checks if a value should be encrypted
   */
  private shouldEncrypt(value: any): boolean {
    // Skip encryption for already encrypted values
    if (typeof value === 'object' && value.encryptedData) {
      return false;
    }

    // Skip encryption for null/undefined
    if (value === null || value === undefined) {
      return false;
    }

    // Skip encryption for non-sensitive data patterns
    if (this.isNonSensitiveData(value)) {
      return false;
    }

    return true;
  }

  /**
   * Checks if data is non-sensitive (public, internal only)
   */
  private isNonSensitiveData(value: any): boolean {
    if (typeof value === 'string') {
      // Check for common non-sensitive patterns
      const nonSensitivePatterns = [
        /^[A-Z]{2,3}$/, // Country codes
        /^\d{1,2}$/, // Numbers
        /^[a-z]+$/, // Single words
        /^[\w\s\-_,.]+$/ // Alphanumeric with common symbols
      ];

      return nonSensitivePatterns.some(pattern => pattern.test(value.trim()));
    }

    return false;
  }

  /**
   * Checks if a string is encrypted
   */
  private isEncryptedString(value: string): boolean {
    // Check for encrypted string patterns
    const encryptedPatterns = [
      /^v1:[a-zA-Z0-9+/=]+:[a-zA-Z0-9+/=]+:[a-zA-Z0-9+/=]+$/, // Version format
      /^[a-zA-Z0-9+/=]{50,}$/ // Long base64-like string
    ];

    return encryptedPatterns.some(pattern => pattern.test(value));
  }

  /**
   * Generates storage-specific AAD
   */
  private generateStorageAAD(fieldConfig?: any): string {
    const aadData = {
      context: fieldConfig?.context || 'database_storage',
      layer: 'database',
      version: fieldConfig?.version || '1.0',
      timestamp: Date.now()
    };

    return JSON.stringify(aadData);
  }

  /**
   * Generates cache key for encryption/decryption operations
   */
  private generateCacheKey(value: any): string {
    if (typeof value === 'string') {
      return `string:${value.length}:${value.substring(0, 10)}`;
    }
    
    if (typeof value === 'object') {
      return `object:${JSON.stringify(value).length}:${JSON.stringify(value).substring(0, 20)}`;
    }
    
    return `${typeof value}:${value}`;
  }

  /**
   * Base64 URL-safe decoding
   */
  private base64UrlDecode(input: string): string {
    const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - base64.length % 4) % 4);
    return Buffer.from(padded, 'base64').toString('utf8');
  }

  /**
   * Clear transformation cache
   */
  clearCache(): void {
    this.encryptionCache.clear();
    this.decryptionCache.clear();
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): { encryption: number; decryption: number } {
    return {
      encryption: this.encryptionCache.size,
      decryption: this.decryptionCache.size
    };
  }

  /**
   * Batch transformation for multiple values
   */
  batchTransform(values: any[], transformType: 'to' | 'from'): any[] {
    return values.map(value => this[transformType](value));
  }

  /**
   * Validate encrypted data integrity
   */
  validateIntegrity(encryptedValue: EncryptedFieldValue): boolean {
    try {
      // Check required fields
      if (!encryptedValue.encryptedData?.ciphertext || 
          !encryptedValue.encryptedData?.iv || 
          !encryptedValue.encryptedData?.authTag) {
        return false;
      }

      // Check timestamp (optional validation for expiry)
      if (encryptedValue.encryptedData.timestamp) {
        const age = Date.now() - encryptedValue.encryptedData.timestamp;
        const maxAge = 365 * 24 * 60 * 60 * 1000; // 1 year
        
        if (age > maxAge) {
          console.warn('Encrypted value may be stale');
          return false;
        }
      }

      return true;
    } catch (error) {
      console.error('Integrity validation failed:', error);
      return false;
    }
  }
}

/**
 * Factory for creating field-specific transformers
 */
export class TransformerFactory {
  private aes256: AES256GCM;

  constructor(aes256: AES256GCM) {
    this.aes256 = aes256;
  }

  /**
   * Creates a transformer for a specific field configuration
   */
  createFieldTransformer(fieldConfig: any): FieldEncryptionTransformer {
    return new FieldEncryptionTransformer(this.aes256);
  }

  /**
   * Creates transformers for multiple fields
   */
  createBatchTransformers(configs: any[]): FieldEncryptionTransformer[] {
    return configs.map(config => this.createFieldTransformer(config));
  }
}

/**
 * Utility class for handling complex data transformations
 */
export class ComplexDataTransformer {
  private aes256: AES256GCM;

  constructor(aes256: AES256GCM) {
    this.aes256 = aes256;
  }

  /**
   * Transforms nested objects with selective encryption
   */
  transformNestedObject(obj: any, encryptionRules: EncryptionRule[]): any {
    if (!obj || typeof obj !== 'object') return obj;

    const result = { ...obj };

    for (const rule of encryptionRules) {
      const value = this.getNestedProperty(result, rule.path);
      if (value !== undefined && rule.shouldEncrypt(value)) {
        const encrypted = this.encryptWithRule(value, rule);
        this.setNestedProperty(result, rule.path, encrypted);
      }
    }

    return result;
  }

  /**
   * Transforms arrays with selective encryption
   */
  transformArray(arr: any[], encryptionRules: EncryptionRule[]): any[] {
    return arr.map(item => this.transformNestedObject(item, encryptionRules));
  }

  private getNestedProperty(obj: any, path: string): any {
    return path.split('.').reduce((current, key) => current?.[key], obj);
  }

  private setNestedProperty(obj: any, path: string, value: any): void {
    const keys = path.split('.');
    const lastKey = keys.pop()!;
    const target = keys.reduce((current, key) => {
      if (!current[key]) current[key] = {};
      return current[key];
    }, obj);
    target[lastKey] = value;
  }

  private encryptWithRule(value: any, rule: EncryptionRule): any {
    const aad = JSON.stringify({
      rule: rule.name,
      context: rule.context,
      timestamp: Date.now()
    });

    const encrypted = this.aes256.encrypt(
      typeof value === 'string' ? value : JSON.stringify(value),
      aad
    );

    return {
      encryptedData: encrypted,
      rule: rule.name,
      context: rule.context
    };
  }
}

export interface EncryptionRule {
  name: string;
  path: string;
  context: string;
  shouldEncrypt: (value: any) => boolean;
}

// Export main transformer and factory
export function createFieldEncryptionTransformer(aes256: AES256GCM): FieldEncryptionTransformer {
  return new FieldEncryptionTransformer(aes256);
}

export function createTransformerFactory(aes256: AES256GCM): TransformerFactory {
  return new TransformerFactory(aes256);
}