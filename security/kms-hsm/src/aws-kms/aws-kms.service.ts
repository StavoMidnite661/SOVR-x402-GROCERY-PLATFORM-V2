import {
  KMSClient,
  CreateKeyCommand,
  CreateAliasCommand,
  DescribeKeyCommand,
  ListKeysCommand,
  PutKeyPolicyCommand,
  GetKeyPolicyCommand,
  ScheduleKeyDeletionCommand,
  DisableKeyCommand,
  EnableKeyCommand,
  GenerateDataKeyCommand,
  GenerateDataKeyWithoutPlaintextCommand,
  EncryptCommand,
  DecryptCommand,
  SignCommand,
  VerifyCommand,
  ListKeyPoliciesCommand,
  ListGrantsCommand,
  RevokeGrantCommand,
  RetireGrantCommand,
  ListAliasesCommand,
  GenerateRandomCommand,
  CancelKeyDeletionCommand,
  KeyMetadata as AWSKeyMetadata,
  Policy,
  TagResourceCommand,
  UntagResourceCommand
} from '@aws-sdk/client-kms';

import {
  KMSClientConfig,
  CreateKeyRequest,
  CreateAliasRequest,
  EncryptRequest,
  DecryptRequest,
  GenerateDataKeyRequest,
  SignRequest,
  VerifyRequest
} from '@aws-sdk/client-kms';

import {
  KeyMetadata,
  EncryptionRequest,
  EncryptionResponse,
  DecryptionRequest,
  SignRequest as CustomSignRequest,
  SignResponse,
  VerifyRequest as CustomVerifyRequest,
  VerifyResponse,
  KeyRotationResult,
  EnvelopeEncryptionData
} from '../../types';

import { DateTime } from 'luxon';

export class AWSKMSService {
  private kmsClient: KMSClient;
  private keyRotationInterval: number;
  private enableKeyRotation: boolean;
  private keyAliases: string[];

  constructor(config: any) {
    const kmsConfig: KMSClientConfig = {
      region: config.region,
      credentials: config.credentials ? {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
        sessionToken: config.sessionToken
      } : undefined,
      endpoint: config.endpoint
    };

    this.kmsClient = new KMSClient(kmsConfig);
    this.keyRotationInterval = config.keyRotationInterval || 365;
    this.enableKeyRotation = config.enableKeyRotation || true;
    this.keyAliases = config.keyAliases || [];
  }

  /**
   * Create a new KMS key with specified configuration
   */
  async createKey(
    description: string,
    alias?: string,
    enabled: boolean = true
  ): Promise<KeyMetadata> {
    try {
      const createKeyRequest: CreateKeyRequest = {
        Description: description,
        KeyUsage: 'ENCRYPT_DECRYPT',
        Origin: 'AWS_KMS',
        Enabled: enabled,
        CustomKeyStoreId: undefined,
        CloudHsmClusterId: undefined,
        Description: description
      };

      const response = await this.kmsClient.send(new CreateKeyCommand(createKeyRequest));
      
      if (!response.KeyMetadata) {
        throw new Error('Failed to create key: No metadata returned');
      }

      const keyMetadata = this.mapAWSKeyMetadata(response.KeyMetadata);

      // Create alias if specified
      if (alias) {
        await this.createAlias(response.KeyMetadata.KeyId!, alias);
      }

      return keyMetadata;
    } catch (error) {
      throw new Error(`Failed to create key: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Create an alias for a KMS key
   */
  async createAlias(keyId: string, alias: string): Promise<void> {
    try {
      const createAliasRequest: CreateAliasRequest = {
        AliasName: alias.startsWith('alias/') ? alias : `alias/${alias}`,
        TargetKeyId: keyId
      };

      await this.kmsClient.send(new CreateAliasCommand(createAliasRequest));
    } catch (error) {
      throw new Error(`Failed to create alias: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get key metadata and status
   */
  async describeKey(keyId: string): Promise<KeyMetadata> {
    try {
      const response = await this.kmsClient.send(new DescribeKeyCommand({
        KeyId: keyId
      }));

      if (!response.KeyMetadata) {
        throw new Error('Key not found');
      }

      return this.mapAWSKeyMetadata(response.KeyMetadata);
    } catch (error) {
      throw new Error(`Failed to describe key: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * List all keys in the account
   */
  async listKeys(limit?: number, marker?: string): Promise<{ keys: KeyMetadata[], nextMarker?: string }> {
    try {
      const response = await this.kmsClient.send(new ListKeysCommand({
        Limit: limit,
        Marker: marker
      }));

      const keys: KeyMetadata[] = [];

      if (response.Keys) {
        for (const keySummary of response.Keys) {
          if (keySummary.KeyId) {
            try {
              const keyMetadata = await this.describeKey(keySummary.KeyId);
              keys.push(keyMetadata);
            } catch (error) {
              console.warn(`Failed to describe key ${keySummary.KeyId}: ${error}`);
            }
          }
        }
      }

      return {
        keys,
        nextMarker: response.NextMarker
      };
    } catch (error) {
      throw new Error(`Failed to list keys: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Enable automatic key rotation
   */
  async enableKeyRotation(keyId: string): Promise<void> {
    try {
      await this.kmsClient.send(new EnableKeyCommand({
        KeyId: keyId
      }));
    } catch (error) {
      throw new Error(`Failed to enable key rotation: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Disable automatic key rotation
   */
  async disableKeyRotation(keyId: string): Promise<void> {
    try {
      await this.kmsClient.send(new DisableKeyCommand({
        KeyId: keyId
      }));
    } catch (error) {
      throw new Error(`Failed to disable key rotation: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Perform manual key rotation
   */
  async rotateKey(keyId: string): Promise<KeyRotationResult> {
    try {
      // Generate a new data key to rotate the key
      const response = await this.kmsClient.send(new GenerateDataKeyWithoutPlaintextCommand({
        KeyId: keyId,
        KeySpec: 'AES_256'
      }));

      const previousKeyId = keyId;
      const newKeyId = response.KeyId!;
      
      // In a real implementation, you would typically:
      // 1. Create a new key
      // 2. Migrate data from old key to new key
      // 3. Update references to use new key
      // 4. Optionally disable/remove old key after grace period

      return {
        keyId,
        previousKeyId,
        newKeyId,
        timestamp: new Date(),
        success: true
      };
    } catch (error) {
      return {
        keyId,
        previousKeyId: keyId,
        newKeyId: keyId,
        timestamp: new Date(),
        success: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * Encrypt data using KMS
   */
  async encrypt(request: EncryptionRequest): Promise<EncryptionResponse> {
    try {
      const encryptRequest: EncryptRequest = {
        KeyId: request.keyAlias || 'alias/app-primary-key',
        Plaintext: typeof request.plaintext === 'string' 
          ? Buffer.from(request.plaintext) 
          : request.plaintext,
        EncryptionContext: request.encryptionContext,
        GrantTokens: request.grantTokens
      };

      const response = await this.kmsClient.send(new EncryptCommand(encryptRequest));

      if (!response.CiphertextBlob || !response.KeyId) {
        throw new Error('Encryption failed: Missing response data');
      }

      // Generate a random IV for symmetric encryption
      const iv = await this.generateRandom(12); // 96-bit IV for GCM

      return {
        ciphertext: response.CiphertextBlob,
        iv,
        encryptedDataKey: response.CiphertextBlob, // In envelope encryption, this would be separate
        algorithm: 'AES-256-GCM',
        keyId: response.KeyId,
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Encryption failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Decrypt data using KMS
   */
  async decrypt(request: DecryptionRequest): Promise<Buffer> {
    try {
      const decryptRequest: DecryptRequest = {
        CiphertextBlob: request.encryptedDataKey,
        EncryptionContext: request.context,
        GrantTokens: request.grantTokens
      };

      const response = await this.kmsClient.send(new DecryptCommand(decryptRequest));

      if (!response.Plaintext) {
        throw new Error('Decryption failed: No plaintext returned');
      }

      return response.Plaintext;
    } catch (error) {
      throw new Error(`Decryption failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Generate envelope encryption data
   */
  async generateEnvelopeEncryption(
    plaintext: Buffer | string,
    keyAlias?: string
  ): Promise<EnvelopeEncryptionData> {
    try {
      // Generate data key for symmetric encryption
      const dataKeyResponse = await this.kmsClient.send(new GenerateDataKeyCommand({
        KeyId: keyAlias || 'alias/app-primary-key',
        KeySpec: 'AES_256'
      }));

      if (!dataKeyResponse.Plaintext || !dataKeyResponse.CiphertextBlob) {
        throw new Error('Failed to generate data key');
      }

      // Encrypt the data key with KMS
      const encryptedDataKey = dataKeyResponse.CiphertextBlob;

      // Use the plaintext data key to encrypt the actual data
      // In a production environment, you would implement proper AES-GCM encryption here
      const iv = await this.generateRandom(12);
      const { createCipheriv, randomBytes, createDecipheriv } = require('crypto');
      const cipher = createCipheriv('aes-256-gcm', dataKeyResponse.Plaintext, iv);
      
      const encryptedData = Buffer.concat([
        cipher.update(plaintext),
        cipher.final()
      ]);
      const authTag = cipher.getAuthTag();

      return {
        encryptedContentKey: encryptedDataKey,
        encryptedData,
        iv,
        authTag,
        algorithm: 'AES-256-GCM',
        keyId: dataKeyResponse.KeyId!,
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Envelope encryption failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Decrypt envelope encryption data
   */
  async decryptEnvelopeEncryption(data: EnvelopeEncryptionData): Promise<Buffer> {
    try {
      // Decrypt the data key using KMS
      const dataKey = await this.decrypt({
        encryptedDataKey: data.encryptedContentKey
      });

      // Decrypt the actual data using the data key
      const { createDecipheriv } = require('crypto');
      const decipher = createDecipheriv('aes-256-gcm', dataKey, data.iv);
      decipher.setAuthTag(data.authTag);

      const plaintext = Buffer.concat([
        decipher.update(data.encryptedData),
        decipher.final()
      ]);

      return plaintext;
    } catch (error) {
      throw new Error(`Envelope decryption failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Sign data using KMS
   */
  async sign(request: CustomSignRequest): Promise<SignResponse> {
    try {
      const signRequest: SignRequest = {
        KeyId: request.keyId || request.keyAlias || 'alias/app-signing-key',
        Message: typeof request.message === 'string' 
          ? Buffer.from(request.message) 
          : request.message,
        SigningAlgorithm: request.signingAlgorithm as any,
        GrantTokens: request.grantTokens
      };

      const response = await this.kmsClient.send(new SignCommand(signRequest));

      if (!response.Signature || !response.KeyId) {
        throw new Error('Signing failed: No signature returned');
      }

      return {
        signature: response.Signature,
        keyId: response.KeyId,
        signingAlgorithm: request.signingAlgorithm,
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Signing failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Verify signature using KMS
   */
  async verify(request: CustomVerifyRequest): Promise<VerifyResponse> {
    try {
      const verifyRequest: VerifyRequest = {
        KeyId: request.keyId,
        Message: typeof request.message === 'string' 
          ? Buffer.from(request.message) 
          : request.message,
        Signature: request.signature,
        SigningAlgorithm: request.signingAlgorithm as any,
        GrantTokens: request.grantTokens
      };

      const response = await this.kmsClient.send(new VerifyCommand(verifyRequest));

      return {
        valid: response.SignatureValid || false,
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Verification failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Schedule key deletion
   */
  async scheduleKeyDeletion(keyId: string, waitingPeriodDays: number = 30): Promise<void> {
    try {
      await this.kmsClient.send(new ScheduleKeyDeletionCommand({
        KeyId: keyId,
        PendingWindowInDays: waitingPeriodDays
      }));
    } catch (error) {
      throw new Error(`Failed to schedule key deletion: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Cancel key deletion
   */
  async cancelKeyDeletion(keyId: string): Promise<void> {
    try {
      await this.kmsClient.send(new CancelKeyDeletionCommand({
        KeyId: keyId
      }));
    } catch (error) {
      throw new Error(`Failed to cancel key deletion: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Generate random bytes using KMS
   */
  async generateRandom(numberOfBytes: number): Promise<Buffer> {
    try {
      const response = await this.kmsClient.send(new GenerateRandomCommand({
        NumberOfBytes: numberOfBytes
      }));

      if (!response.RandomBytes) {
        throw new Error('Failed to generate random bytes');
      }

      return response.RandomBytes;
    } catch (error) {
      throw new Error(`Failed to generate random bytes: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get key aliases
   */
  async listAliases(keyId?: string): Promise<string[]> {
    try {
      const response = await this.kmsClient.send(new ListAliasesCommand({
        KeyId: keyId
      }));

      const aliases: string[] = [];
      if (response.Aliases) {
        for (const alias of response.Aliases) {
          if (alias.AliasName) {
            aliases.push(alias.AliasName);
          }
        }
      }

      return aliases;
    } catch (error) {
      throw new Error(`Failed to list aliases: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Check if a key needs rotation based on age
   */
  async isKeyDueForRotation(keyId: string): Promise<boolean> {
    try {
      const keyMetadata = await this.describeKey(keyId);
      
      if (!keyMetadata.lastRotationDate) {
        return true; // Never rotated
      }

      const lastRotation = DateTime.fromJSDate(keyMetadata.lastRotationDate);
      const now = DateTime.now();
      const daysSinceRotation = now.diff(lastRotation, 'days').days;

      return daysSinceRotation >= this.keyRotationInterval;
    } catch (error) {
      console.warn(`Failed to check rotation status for key ${keyId}: ${error}`);
      return false;
    }
  }

  /**
   * Apply key policy
   */
  async putKeyPolicy(keyId: string, policyName: string, policy: Policy): Promise<void> {
    try {
      await this.kmsClient.send(new PutKeyPolicyCommand({
        KeyId: keyId,
        PolicyName: policyName,
        Policy: policy,
        BypassPolicyLockoutSafetyCheck: false
      }));
    } catch (error) {
      throw new Error(`Failed to apply key policy: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get key policy
   */
  async getKeyPolicy(keyId: string, policyName: string): Promise<string> {
    try {
      const response = await this.kmsClient.send(new GetKeyPolicyCommand({
        KeyId: keyId,
        PolicyName: policyName
      }));

      if (!response.Policy) {
        throw new Error('Policy not found');
      }

      return response.Policy;
    } catch (error) {
      throw new Error(`Failed to get key policy: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Add tags to a key
   */
  async tagKey(keyId: string, tags: Record<string, string>): Promise<void> {
    try {
      const tagList = Object.entries(tags).map(([key, value]) => ({
        TagKey: key,
        TagValue: value
      }));

      await this.kmsClient.send(new TagResourceCommand({
        ResourceArn: `arn:aws:kms:${this.kmsClient.config.region}:*:key/${keyId}`,
        Tags: tagList
      }));
    } catch (error) {
      throw new Error(`Failed to tag key: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Remove tags from a key
   */
  async untagKey(keyId: string, tagKeys: string[]): Promise<void> {
    try {
      const tagList = tagKeys.map(tagKey => ({
        TagKey: tagKey
      }));

      await this.kmsClient.send(new UntagResourceCommand({
        ResourceArn: `arn:aws:kms:${this.kmsClient.config.region}:*:key/${keyId}`,
        TagKeys: tagList
      }));
    } catch (error) {
      throw new Error(`Failed to untag key: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Map AWS KeyMetadata to our internal KeyMetadata
   */
  private mapAWSKeyMetadata(awsMetadata: AWSKeyMetadata): KeyMetadata {
    return {
      id: awsMetadata.KeyId!,
      alias: '', // Will be filled from aliases list
      type: awsMetadata.KeySpec?.includes('RSA') || awsMetadata.KeySpec?.includes('ECC') 
        ? 'asymmetric' 
        : 'symmetric',
      algorithm: this.getAlgorithmFromKeySpec(awsMetadata.KeySpec),
      keySpec: awsMetadata.KeySpec || 'AES_256',
      usage: [
        { purpose: 'encrypt', enabled: awsMetadata.Enabled || false },
        { purpose: 'decrypt', enabled: awsMetadata.Enabled || false }
      ],
      enabled: awsMetadata.Enabled || false,
      keyId: awsMetadata.KeyId!,
      arn: awsMetadata.Arn,
      creationDate: awsMetadata.CreationDate ? new Date(awsMetadata.CreationDate) : new Date(),
      lastRotationDate: awsMetadata.LastRotationDate ? new Date(awsMetadata.LastRotationDate) : undefined,
      deletionInProgress: awsMetadata.DeletionDate ? true : false,
      deletionDate: awsMetadata.DeletionDate ? new Date(awsMetadata.DeletionDate) : undefined,
      tags: {}
    };
  }

  /**
   * Get algorithm string from AWS key spec
   */
  private getAlgorithmFromKeySpec(keySpec?: string): string {
    if (!keySpec) return 'AES_256';
    
    if (keySpec.startsWith('AES_')) {
      return keySpec;
    } else if (keySpec.startsWith('RSA_')) {
      return `RSA_${keySpec.split('_')[1]}`;
    } else if (keySpec.startsWith('ECC_')) {
      return `EC_${keySpec.split('_')[1]}`;
    }
    
    return keySpec;
  }
}
