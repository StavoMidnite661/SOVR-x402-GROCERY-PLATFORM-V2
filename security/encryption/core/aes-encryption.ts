import crypto from 'crypto';
import { randomBytes, createCipheriv, createDecipheriv, createHash, createHmac } from 'crypto';

/**
 * AES-256-GCM encryption/decryption utilities
 * Provides secure encryption for data at rest with authentication
 */
export class AES256GCM {
  private readonly key: Buffer;
  private readonly algorithm = 'aes-256-gcm';
  private readonly tagLength = 16;
  private readonly ivLength = 12;
  private readonly saltLength = 32;
  private readonly keyLength = 32;

  constructor(masterKey: string) {
    // Derive key from master key using PBKDF2
    const salt = createHash('sha256').update('aes-gcm-static-salt').digest();
    this.key = crypto.pbkdf2Sync(masterKey, salt, 100000, this.keyLength, 'sha512');
  }

  /**
   * Encrypts data using AES-256-GCM
   * @param plaintext Data to encrypt
   * @param aad Additional authenticated data
   * @returns Encrypted data with IV and authentication tag
   */
  encrypt(plaintext: Buffer | string, aad?: Buffer | string): EncryptedData {
    try {
      const iv = randomBytes(this.ivLength);
      const cipher = createCipheriv(this.algorithm, this.key, iv, {
        authTagLength: this.tagLength
      });

      if (aad) {
        cipher.setAAD(aad);
      }

      let encrypted: Buffer;
      if (typeof plaintext === 'string') {
        encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      } else {
        encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      }

      const authTag = cipher.getAuthTag();

      return {
        ciphertext: encrypted.toString('base64'),
        iv: iv.toString('base64'),
        authTag: authTag.toString('base64'),
        aad: aad ? aad.toString('base64') : undefined,
        algorithm: this.algorithm,
        timestamp: Date.now()
      };
    } catch (error) {
      throw new Error(`Encryption failed: ${error}`);
    }
  }

  /**
   * Decrypts data using AES-256-GCM
   * @param encryptedData Encrypted data object
   * @returns Decrypted plaintext
   */
  decrypt(encryptedData: EncryptedData): Buffer {
    try {
      const { ciphertext, iv, authTag, aad } = encryptedData;
      
      const decipher = createDecipheriv(
        this.algorithm,
        this.key,
        Buffer.from(iv, 'base64'),
        { authTagLength: this.tagLength }
      );

      if (aad) {
        decipher.setAAD(aad);
      }

      decipher.setAuthTag(Buffer.from(authTag, 'base64'));

      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(ciphertext, 'base64')),
        decipher.final()
      ]);

      return decrypted;
    } catch (error) {
      throw new Error(`Decryption failed: ${error}`);
    }
  }

  /**
   * Encrypts data with additional metadata for auditing
   */
  encryptWithMetadata(plaintext: Buffer | string, metadata: EncryptionMetadata): EncryptedDataWithMetadata {
    const encrypted = this.encrypt(plaintext, metadata.aad);
    
    return {
      ...encrypted,
      metadata: {
        ...metadata,
        version: '1.0',
        createdAt: new Date().toISOString(),
        fingerprint: this.generateFingerprint(plaintext)
      }
    };
  }

  /**
   * Generates a fingerprint for integrity verification
   */
  private generateFingerprint(data: Buffer | string): string {
    const hash = createHash('sha256');
    if (typeof data === 'string') {
      hash.update(data, 'utf8');
    } else {
      hash.update(data);
    }
    return hash.digest('hex');
  }
}

/**
 * High-level data encryption service
 */
export class DataEncryptionService {
  private aes256: AES256GCM;
  private logger: any;

  constructor(masterKey: string, logger?: any) {
    this.aes256 = new AES256GCM(masterKey);
    this.logger = logger || console;
  }

  /**
   * Encrypts sensitive data with proper error handling
   */
  encryptSensitiveData(data: any, dataType: DataType, context?: string): EncryptedDataWithMetadata {
    try {
      const metadata: EncryptionMetadata = {
        dataType,
        context: context || 'general',
        classification: this.getClassificationLevel(dataType),
        retentionPeriod: this.getRetentionPeriod(dataType)
      };

      const plaintext = typeof data === 'string' ? data : JSON.stringify(data);
      return this.aes256.encryptWithMetadata(plaintext, metadata);
    } catch (error) {
      this.logger.error('Encryption failed', { error, dataType, context });
      throw new Error(`Failed to encrypt ${dataType} data: ${error}`);
    }
  }

  /**
   * Decrypts sensitive data with validation
   */
  decryptSensitiveData(encryptedData: EncryptedDataWithMetadata): any {
    try {
      this.validateEncryptedData(encryptedData);
      const decrypted = this.aes256.decrypt(encryptedData);
      
      // Try to parse as JSON, fallback to string
      try {
        return JSON.parse(decrypted.toString('utf8'));
      } catch {
        return decrypted.toString('utf8');
      }
    } catch (error) {
      this.logger.error('Decryption failed', { error, dataType: encryptedData.metadata?.dataType });
      throw new Error(`Failed to decrypt ${encryptedData.metadata?.dataType} data: ${error}`);
    }
  }

  private validateEncryptedData(encryptedData: EncryptedDataWithMetadata): void {
    if (!encryptedData.ciphertext || !encryptedData.iv || !encryptedData.authTag) {
      throw new Error('Invalid encrypted data format');
    }

    // Check if data is expired
    if (encryptedData.metadata?.retentionPeriod) {
      const createdAt = new Date(encryptedData.metadata.createdAt);
      const now = new Date();
      const age = now.getTime() - createdAt.getTime();
      const retentionMs = encryptedData.metadata.retentionPeriod * 24 * 60 * 60 * 1000;

      if (age > retentionMs) {
        throw new Error('Encrypted data has expired');
      }
    }
  }

  private getClassificationLevel(dataType: DataType): SecurityClassification {
    const classificationMap: Record<DataType, SecurityClassification> = {
      personal_info: 'highly_sensitive',
      financial_data: 'highly_sensitive',
      health_data: 'highly_sensitive',
      authentication: 'highly_sensitive',
      business_data: 'sensitive',
      operational_data: 'internal',
      public_data: 'public'
    };
    return classificationMap[dataType] || 'internal';
  }

  private getRetentionPeriod(dataType: DataType): number {
    const retentionMap: Record<DataType, number> = {
      personal_info: 2555, // 7 years
      financial_data: 2555, // 7 years
      health_data: 2920, // 8 years
      authentication: 90, // 90 days
      business_data: 1825, // 5 years
      operational_data: 365, // 1 year
      public_data: 0 // No retention limit
    };
    return retentionMap[dataType] || 365;
  }
}

// Types and interfaces
export type DataType = 
  | 'personal_info'
  | 'financial_data'
  | 'health_data'
  | 'authentication'
  | 'business_data'
  | 'operational_data'
  | 'public_data';

export type SecurityClassification = 
  | 'public'
  | 'internal'
  | 'sensitive'
  | 'highly_sensitive'
  | 'restricted';

export interface EncryptedData {
  ciphertext: string;
  iv: string;
  authTag: string;
  aad?: string;
  algorithm: string;
  timestamp: number;
}

export interface EncryptionMetadata {
  dataType: DataType;
  context: string;
  classification: SecurityClassification;
  retentionPeriod: number;
  aad?: Buffer | string;
}

export interface EncryptedDataWithMetadata extends EncryptedData {
  metadata: EncryptionMetadata & {
    version: string;
    createdAt: string;
    fingerprint: string;
  };
}

// Export singleton instance factory
let dataEncryptionService: DataEncryptionService;

export function getDataEncryptionService(masterKey: string, logger?: any): DataEncryptionService {
  if (!dataEncryptionService) {
    dataEncryptionService = new DataEncryptionService(masterKey, logger);
  }
  return dataEncryptionService;
}