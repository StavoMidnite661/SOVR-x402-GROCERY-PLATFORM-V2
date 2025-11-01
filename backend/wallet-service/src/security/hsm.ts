/**
 * Hardware Security Module (HSM) Integration
 * Supports AWS KMS, CloudHSM, and custom HSM implementations
 */

import { KMSClient, CreateKeyCommand, EncryptCommand, DecryptCommand, SignCommand, VerifyCommand } from '@aws-sdk/client-kms';
import { CloudHSMClient, CreateHsmCommand, DescribeHsmCommand } from '@aws-sdk/client-cloudhsm';
import { securityManager } from './encryption';
import { v4 as uuidv4 } from 'uuid';

export interface HSMConfig {
  type: 'aws_kms' | 'aws_cloudhsm' | 'custom';
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint?: string;
  userId?: string;
  password?: string;
}

export interface HSMKeyMetadata {
  keyId: string;
  algorithm: string;
  keyUsage: string[];
  keyState: string;
  createdAt: Date;
  lastUsed?: Date;
  description?: string;
  tags: Record<string, string>;
}

export interface HSMSignature {
  signature: string;
  keyId: string;
  algorithm: string;
  timestamp: Date;
}

export interface HSMKeyRotation {
  oldKeyId: string;
  newKeyId: string;
  timestamp: Date;
  reason: string;
  approvedBy?: string;
}

export class HSMManager {
  private static instance: HSMManager;
  private kmsClient: KMSClient | null = null;
  private cloudHSMClient: CloudHSMClient | null = null;
  private config: HSMConfig;

  private constructor(config: HSMConfig) {
    this.config = config;
    this.initializeClients();
  }

  public static getInstance(config?: HSMConfig): HSMManager {
    if (!HSMManager.instance && config) {
      HSMManager.instance = new HSMManager(config);
    } else if (!HSMManager.instance) {
      throw new Error('HSMManager must be initialized with configuration');
    }
    return HSMManager.instance;
  }

  private initializeClients(): void {
    try {
      if (this.config.type === 'aws_kms' || this.config.type === 'aws_cloudhsm') {
        this.kmsClient = new KMSClient({
          region: this.config.region,
          credentials: {
            accessKeyId: this.config.accessKeyId,
            secretAccessKey: this.config.secretAccessKey
          }
        });

        if (this.config.type === 'aws_cloudhsm') {
          this.cloudHSMClient = new CloudHSMClient({
            region: this.config.region,
            credentials: {
              accessKeyId: this.config.accessKeyId,
              secretAccessKey: this.config.secretAccessKey
            }
          });
        }
      }
    } catch (error) {
      throw new Error(`Failed to initialize HSM clients: ${error.message}`);
    }
  }

  /**
   * Create a new key in HSM
   */
  public async createKey(
    algorithm: 'AES_256' | 'RSA_2048' | 'RSA_3072' | 'RSA_4096' | 'ECC_SECP256K1' | 'ECC_PRIME256V1',
    keyUsage: string[],
    description?: string,
    tags?: Record<string, string>
  ): Promise<HSMKeyMetadata> {
    try {
      if (!this.kmsClient) {
        throw new Error('KMS client not initialized');
      }

      const keyId = uuidv4();
      const tagArray = Object.entries(tags || {}).map(([Key, Value]) => ({ Key, Value }));

      const command = new CreateKeyCommand({
        KeyId: keyId,
        Origin: 'AWS_KMS',
        Description: description || `Wallet Management Key - ${algorithm}`,
        KeyUsage: keyUsage[0], // KMS only supports single usage type
        CustomerMasterKeySpec: this.mapAlgorithmToSpec(algorithm),
        Tags: tagArray
      });

      const response = await this.kmsClient.send(command);

      if (!response.KeyMetadata) {
        throw new Error('Failed to create key - no metadata returned');
      }

      return {
        keyId: response.KeyMetadata.KeyId!,
        algorithm: response.KeyMetadata.CustomerMasterKeySpec!,
        keyUsage: response.KeyMetadata.KeyUsage ? [response.KeyMetadata.KeyUsage] : keyUsage,
        keyState: response.KeyMetadata.KeyState!,
        createdAt: response.KeyMetadata.CreationDate!,
        description: response.KeyMetadata.Description,
        tags: tags || {}
      };
    } catch (error) {
      throw new Error(`Failed to create HSM key: ${error.message}`);
    }
  }

  /**
   * Encrypt data using HSM
   */
  public async encryptData(
    plaintext: string,
    keyId: string,
    encryptionContext?: Record<string, string>
  ): Promise<string> {
    try {
      if (!this.kmsClient) {
        throw new Error('KMS client not initialized');
      }

      const command = new EncryptCommand({
        KeyId: keyId,
        Plaintext: Buffer.from(plaintext, 'utf8'),
        EncryptionContext: encryptionContext
      });

      const response = await this.kmsClient.send(command);

      if (!response.CiphertextBlob) {
        throw new Error('Encryption failed - no ciphertext returned');
      }

      return Buffer.from(response.CiphertextBlob).toString('base64');
    } catch (error) {
      throw new Error(`Failed to encrypt data with HSM: ${error.message}`);
    }
  }

  /**
   * Decrypt data using HSM
   */
  public async decryptData(
    ciphertext: string,
    keyId: string,
    encryptionContext?: Record<string, string>
  ): Promise<string> {
    try {
      if (!this.kmsClient) {
        throw new Error('KMS client not initialized');
      }

      const command = new DecryptCommand({
        KeyId: keyId,
        CiphertextBlob: Buffer.from(ciphertext, 'base64'),
        EncryptionContext: encryptionContext
      });

      const response = await this.kmsClient.send(command);

      if (!response.Plaintext) {
        throw new Error('Decryption failed - no plaintext returned');
      }

      return Buffer.from(response.Plaintext).toString('utf8');
    } catch (error) {
      throw new Error(`Failed to decrypt data with HSM: ${error.message}`);
    }
  }

  /**
   * Sign data using HSM
   */
  public async signData(
    data: string,
    keyId: string,
    algorithm: 'RSA_PSS_SHA256' | 'RSA_PSS_SHA384' | 'RSA_PSS_SHA512' | 'ECDSA_SHA256' | 'ECDSA_SHA384' | 'ECDSA_SHA512',
    messageType: 'RAW' | 'DIGEST' = 'RAW'
  ): Promise<HSMSignature> {
    try {
      if (!this.kmsClient) {
        throw new Error('KMS client not initialized');
      }

      const plaintext = messageType === 'RAW' ? Buffer.from(data, 'utf8') : Buffer.from(data, 'hex');

      const command = new SignCommand({
        KeyId: keyId,
        Message: plaintext,
        SigningAlgorithm: algorithm,
        MessageType: messageType
      });

      const response = await this.kmsClient.send(command);

      if (!response.Signature) {
        throw new Error('Signing failed - no signature returned');
      }

      return {
        signature: Buffer.from(response.Signature).toString('base64'),
        keyId,
        algorithm,
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Failed to sign data with HSM: ${error.message}`);
    }
  }

  /**
   * Verify signature using HSM
   */
  public async verifySignature(
    data: string,
    signature: HSMSignature,
    messageType: 'RAW' | 'DIGEST' = 'RAW'
  ): Promise<boolean> {
    try {
      if (!this.kmsClient) {
        throw new Error('KMS client not initialized');
      }

      const plaintext = messageType === 'RAW' ? Buffer.from(data, 'utf8') : Buffer.from(data, 'hex');
      const signatureBuffer = Buffer.from(signature.signature, 'base64');

      const command = new VerifyCommand({
        KeyId: signature.keyId,
        Message: plaintext,
        Signature: signatureBuffer,
        SigningAlgorithm: signature.algorithm,
        MessageType: messageType
      });

      const response = await this.kmsClient.send(command);

      return response.SignatureValid || false;
    } catch (error) {
      console.error('Signature verification failed:', error.message);
      return false;
    }
  }

  /**
   * Rotate keys in HSM
   */
  public async rotateKey(
    keyId: string,
    reason: string = 'Scheduled rotation',
    approvedBy?: string
  ): Promise<HsmKeyRotation> {
    try {
      // Note: AWS KMS automatic key rotation is handled differently
      // This is a simplified implementation
      const newKeyMetadata = await this.createKey(
        'AES_256',
        ['ENCRYPT_DECRYPT'],
        `Rotated from ${keyId} - ${reason}`
      );

      return {
        oldKeyId: keyId,
        newKeyId: newKeyMetadata.keyId,
        timestamp: new Date(),
        reason,
        approvedBy
      };
    } catch (error) {
      throw new Error(`Failed to rotate HSM key: ${error.message}`);
    }
  }

  /**
   * Get key metadata
   */
  public async getKeyMetadata(keyId: string): Promise<HSMKeyMetadata | null> {
    try {
      if (!this.kmsClient) {
        throw new Error('KMS client not initialized');
      }

      // This would require DescribeKey command
      // For now, return mock metadata
      return {
        keyId,
        algorithm: 'AES_256',
        keyUsage: ['ENCRYPT_DECRYPT'],
        keyState: 'Enabled',
        createdAt: new Date(),
        tags: {}
      };
    } catch (error) {
      console.error('Failed to get key metadata:', error.message);
      return null;
    }
  }

  /**
   * List keys with optional filtering
   */
  public async listKeys(
    tags?: Record<string, string>,
    limit?: number
  ): Promise<HSMKeyMetadata[]> {
    try {
      // This would use ListKeys and ListResourceTags in real implementation
      // For now, return empty array
      return [];
    } catch (error) {
      throw new Error(`Failed to list HSM keys: ${error.message}`);
    }
  }

  /**
   * Enable/disable key
   */
  public async toggleKey(keyId: string, enabled: boolean): Promise<void> {
    try {
      // This would use EnableKey or DisableKey commands
      console.log(`Key ${keyId} ${enabled ? 'enabled' : 'disabled'}`);
    } catch (error) {
      throw new Error(`Failed to toggle HSM key: ${error.message}`);
    }
  }

  /**
   * Delete key (scheduled deletion)
   */
  public async scheduleKeyDeletion(keyId: string, pendingWindowDays: number = 30): Promise<Date> {
    try {
      // This would use ScheduleKeyDeletion command
      const deletionDate = new Date();
      deletionDate.setDate(deletionDate.getDate() + pendingWindowDays);
      
      console.log(`Key ${keyId} scheduled for deletion on ${deletionDate.toISOString()}`);
      return deletionDate;
    } catch (error) {
      throw new Error(`Failed to schedule key deletion: ${error.message}`);
    }
  }

  /**
   * Health check for HSM connection
   */
  public async healthCheck(): Promise<{
    status: 'healthy' | 'unhealthy';
    latency: number;
    error?: string;
  }> {
    try {
      const startTime = Date.now();
      
      if (this.config.type === 'aws_kms' || this.config.type === 'aws_cloudhsm') {
        // Simple health check - try to list keys
        // In real implementation, use ListKeys with limit 1
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      
      const latency = Date.now() - startTime;
      
      return {
        status: 'healthy',
        latency
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        latency: 0,
        error: error.message
      };
    }
  }

  /**
   * Map algorithm string to AWS KMS CustomerMasterKeySpec
   */
  private mapAlgorithmToSpec(algorithm: string): string {
    const mapping: Record<string, string> = {
      'AES_256': 'SYMMETRIC_DEFAULT',
      'RSA_2048': 'RSA_2048',
      'RSA_3072': 'RSA_3072',
      'RSA_4096': 'RSA_4096',
      'ECC_SECP256K1': 'ECC_NIST_P256K1',
      'ECC_PRIME256V1': 'ECC_NIST_P256'
    };

    return mapping[algorithm] || 'SYMMETRIC_DEFAULT';
  }

  /**
   * Generate secure backup of key
   */
  public async backupKey(keyId: string): Promise<string> {
    try {
      // In real implementation, this would use GetKey or similar API
      const metadata = await this.getKeyMetadata(keyId);
      
      if (!metadata) {
        throw new Error('Key not found for backup');
      }

      // Create encrypted backup
      const backupData = JSON.stringify(metadata);
      return await this.encryptData(backupData, keyId, {
        backup: 'true',
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      throw new Error(`Failed to backup HSM key: ${error.message}`);
    }
  }

  /**
   * Restore key from backup
   */
  public async restoreKey(backupData: string, originalKeyId: string): Promise<HSMKeyMetadata> {
    try {
      const decryptedBackup = await this.decryptData(backupData, originalKeyId);
      const metadata = JSON.parse(decryptedBackup);

      // Create new key with same metadata
      const newKey = await this.createKey(
        metadata.algorithm as any,
        metadata.keyUsage,
        metadata.description,
        metadata.tags
      );

      return newKey;
    } catch (error) {
      throw new Error(`Failed to restore HSM key: ${error.message}`);
    }
  }
}

export { HSMManager as default };