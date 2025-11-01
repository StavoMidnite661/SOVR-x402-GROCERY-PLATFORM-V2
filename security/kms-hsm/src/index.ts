import { EventEmitter } from 'events';

import { AWSKMSService } from '../aws-kms/aws-kms.service';
import { HSMService } from '../hsm/hsm.service';
import { KeyDerivationService, KeyLifecycleService, KeyAccessControlService } from '../key-management/key-management.service';
import { CryptoService } from '../crypto-services/crypto.service';
import { BackupRecoveryService } from '../backup-recovery/backup-recovery.service';
import { AuditLoggingService } from '../audit-logging/audit-logging.service';

import {
  SecurityConfig,
  EncryptionRequest,
  EncryptionResponse,
  DecryptionRequest,
  SignRequest,
  SignResponse,
  VerifyRequest,
  VerifyResponse,
  KeyMetadata,
  BackupMetadata,
  ComplianceReport
} from '../../types';

/**
 * Unified Security Service - Main integration point for all KMS/HSM functionality
 */
export class UnifiedSecurityService extends EventEmitter {
  private config: SecurityConfig;
  private kms: AWSKMSService;
  private hsm: HSMService | null = null;
  private keyDerivation: KeyDerivationService;
  private keyLifecycle: KeyLifecycleService;
  private accessControl: KeyAccessControlService;
  private crypto: CryptoService;
  private backup: BackupRecoveryService;
  private audit: AuditLoggingService;

  constructor(config: SecurityConfig) {
    super();
    this.config = config;
    this.initializeServices();
  }

  private initializeServices(): void {
    // Initialize KMS service
    this.kms = new AWSKMSService(this.config.kms);

    // Initialize HSM service if configured
    if (this.config.hsm && this.config.hsm.provider) {
      this.hsm = new HSMService(this.config.hsm.provider as any, this.config.hsm);
    }

    // Initialize key management services
    this.keyDerivation = new KeyDerivationService();
    this.keyLifecycle = new KeyLifecycleService({
      rotationIntervalDays: this.config.kms.keyRotationInterval,
      deletionDelayDays: 30,
      maxKeyUsage: 1000000,
      enforceUsageLimits: true,
      autoEnableKeys: true,
      backupBeforeDeletion: true
    });
    this.accessControl = new KeyAccessControlService();

    // Initialize crypto service
    this.crypto = new CryptoService({
      symmetricAlgorithm: 'aes-256-gcm',
      asymmetricAlgorithm: 'RSA-2048',
      hashAlgorithm: 'sha256',
      keyLength: 256,
      ivLength: 12,
      tagLength: 16,
      padding: 1
    });

    // Initialize backup service
    this.backup = new BackupRecoveryService({
      enabled: this.config.backup.enabled,
      schedule: this.config.backup.schedule,
      backupLocation: this.config.backup.backupLocation,
      encryptionKeyAlias: this.config.backup.encryptionKeyAlias,
      retentionDays: this.config.backup.retentionDays,
      compressBackup: this.config.backup.compressBackup,
      maxBackups: 100
    });

    // Initialize audit service
    this.audit = new AuditLoggingService({
      enabled: this.config.audit.enabled,
      logLevel: this.config.audit.logLevel,
      destination: this.config.audit.destination,
      retentionDays: this.config.audit.retentionDays,
      includeSensitiveData: this.config.audit.includeSensitiveData,
      redactKeys: this.config.audit.redactKeys
    });
  }

  /**
   * Initialize all services
   */
  async initialize(): Promise<void> {
    try {
      // Connect to HSM if configured
      if (this.hsm) {
        await this.hsm.connect();
        this.emit('hsm-connected');
      }

      // Perform initial health checks
      await this.performHealthCheck();

      // Set up automatic key rotation if enabled
      if (this.config.kms.enableKeyRotation) {
        this.setupAutomaticKeyRotation();
      }

      // Set up backup scheduler
      if (this.config.backup.enabled) {
        this.setupBackupScheduler();
      }

      this.emit('initialized');
    } catch (error) {
      this.emit('initialization-error', error);
      throw error;
    }
  }

  /**
   * Shutdown all services
   */
  async shutdown(): Promise<void> {
    try {
      if (this.hsm) {
        await this.hsm.disconnect();
      }
      this.emit('shutdown');
    } catch (error) {
      this.emit('shutdown-error', error);
      throw error;
    }
  }

  // KMS Operations

  /**
   * Create a new KMS key
   */
  async createKMSKey(
    description: string,
    alias?: string,
    userId: string = 'system'
  ): Promise<KeyMetadata> {
    try {
      const keyMetadata = await this.kms.createKey(description, alias);
      
      this.audit.logOperation(
        userId,
        'service',
        'create-key',
        keyMetadata.keyId,
        'kms',
        'success',
        { description, alias }
      );

      return keyMetadata;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'create-key',
        description,
        'kms',
        'failure',
        { description, alias },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Encrypt data using KMS
   */
  async encryptWithKMS(request: EncryptionRequest, userId: string = 'system'): Promise<EncryptionResponse> {
    try {
      const result = await this.kms.encrypt(request);
      
      // Mark key as used
      this.keyLifecycle.markKeyAsUsed(result.keyId);

      this.audit.logOperation(
        userId,
        'service',
        'encrypt',
        result.keyId,
        'kms',
        'success',
        { algorithm: result.algorithm, context: request.context }
      );

      return result;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'encrypt',
        request.keyAlias || 'unknown',
        'kms',
        'failure',
        { context: request.context },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Decrypt data using KMS
   */
  async decryptWithKMS(request: DecryptionRequest, userId: string = 'system'): Promise<Buffer> {
    try {
      const result = await this.kms.decrypt(request);
      
      this.audit.logOperation(
        userId,
        'service',
        'decrypt',
        'unknown',
        'kms',
        'success'
      );

      return result;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'decrypt',
        'unknown',
        'kms',
        'failure',
        {},
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Sign data using KMS
   */
  async signWithKMS(request: SignRequest, userId: string = 'system'): Promise<SignResponse> {
    try {
      const result = await this.kms.sign(request);
      
      this.audit.logOperation(
        userId,
        'service',
        'sign',
        result.keyId,
        'kms',
        'success',
        { algorithm: result.signingAlgorithm }
      );

      return result;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'sign',
        request.keyId || request.keyAlias || 'unknown',
        'kms',
        'failure',
        { algorithm: request.signingAlgorithm },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Verify signature using KMS
   */
  async verifyWithKMS(request: VerifyRequest, userId: string = 'system'): Promise<VerifyResponse> {
    try {
      const result = await this.kms.verify(request);
      
      this.audit.logOperation(
        userId,
        'service',
        'verify',
        request.keyId,
        'kms',
        'success',
        { algorithm: request.signingAlgorithm, valid: result.valid }
      );

      return result;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'verify',
        request.keyId,
        'kms',
        'failure',
        { algorithm: request.signingAlgorithm },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  // HSM Operations

  /**
   * Encrypt data using HSM
   */
  async encryptWithHSM(
    data: Buffer,
    keyId: string,
    algorithm: string = 'AES-256-GCM',
    userId: string = 'system'
  ): Promise<Buffer> {
    if (!this.hsm) {
      throw new Error('HSM not configured');
    }

    try {
      if (!this.accessControl.canPerformAction(userId, 'encrypt', keyId)) {
        throw new Error('Access denied');
      }

      const result = await this.hsm.encrypt(data, keyId, algorithm);
      
      if (!result.success) {
        throw new Error(result.error);
      }

      this.audit.logOperation(
        userId,
        'service',
        'encrypt',
        keyId,
        'hsm',
        'success',
        { algorithm }
      );

      return result.data!;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'encrypt',
        keyId,
        'hsm',
        'failure',
        { algorithm },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Decrypt data using HSM
   */
  async decryptWithHSM(
    ciphertext: Buffer,
    keyId: string,
    algorithm: string = 'AES-256-GCM',
    userId: string = 'system'
  ): Promise<Buffer> {
    if (!this.hsm) {
      throw new Error('HSM not configured');
    }

    try {
      if (!this.accessControl.canPerformAction(userId, 'decrypt', keyId)) {
        throw new Error('Access denied');
      }

      const result = await this.hsm.decrypt(ciphertext, keyId, algorithm);
      
      if (!result.success) {
        throw new Error(result.error);
      }

      this.audit.logOperation(
        userId,
        'service',
        'decrypt',
        keyId,
        'hsm',
        'success',
        { algorithm }
      );

      return result.data!;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'decrypt',
        keyId,
        'hsm',
        'failure',
        { algorithm },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Sign data using HSM
   */
  async signWithHSM(
    data: Buffer,
    keyId: string,
    algorithm: string = 'RSA-SHA256',
    userId: string = 'system'
  ): Promise<Buffer> {
    if (!this.hsm) {
      throw new Error('HSM not configured');
    }

    try {
      if (!this.accessControl.canPerformAction(userId, 'sign', keyId)) {
        throw new Error('Access denied');
      }

      const result = await this.hsm.sign(data, keyId, algorithm);
      
      if (!result.success) {
        throw new Error(result.error);
      }

      this.audit.logOperation(
        userId,
        'service',
        'sign',
        keyId,
        'hsm',
        'success',
        { algorithm }
      );

      return result.signature!;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'sign',
        keyId,
        'hsm',
        'failure',
        { algorithm },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Verify signature using HSM
   */
  async verifyWithHSM(
    data: Buffer,
    signature: Buffer,
    keyId: string,
    algorithm: string = 'RSA-SHA256',
    userId: string = 'system'
  ): Promise<boolean> {
    if (!this.hsm) {
      throw new Error('HSM not configured');
    }

    try {
      if (!this.accessControl.canPerformAction(userId, 'verify', keyId)) {
        throw new Error('Access denied');
      }

      const result = await this.hsm.verify(data, signature, keyId, algorithm);
      
      if (!result.success) {
        throw new Error(result.error);
      }

      const isValid = result.data?.toString() === 'valid';

      this.audit.logOperation(
        userId,
        'service',
        'verify',
        keyId,
        'hsm',
        'success',
        { algorithm, valid: isValid }
      );

      return isValid;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'verify',
        keyId,
        'hsm',
        'failure',
        { algorithm },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  // Key Management

  /**
   * Generate envelope encryption
   */
  async generateEnvelopeEncryption(
    plaintext: Buffer | string,
    keyAlias?: string,
    userId: string = 'system'
  ): Promise<any> {
    try {
      const result = await this.kms.generateEnvelopeEncryption(plaintext, keyAlias);
      
      this.audit.logOperation(
        userId,
        'service',
        'envelope-encrypt',
        result.keyId,
        'kms',
        'success',
        { algorithm: result.algorithm }
      );

      return result;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'envelope-encrypt',
        keyAlias || 'unknown',
        'kms',
        'failure',
        { algorithm: 'AES-256-GCM' },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Decrypt envelope encryption
   */
  async decryptEnvelopeEncryption(
    data: any,
    userId: string = 'system'
  ): Promise<Buffer> {
    try {
      const result = await this.kms.decryptEnvelopeEncryption(data);
      
      this.audit.logOperation(
        userId,
        'service',
        'envelope-decrypt',
        data.keyId,
        'kms',
        'success',
        { algorithm: data.algorithm }
      );

      return result;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'envelope-decrypt',
        data.keyId,
        'kms',
        'failure',
        { algorithm: data.algorithm },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Rotate keys due for rotation
   */
  async rotateDueKeys(userId: string = 'system'): Promise<any[]> {
    try {
      const dueKeys = this.keyLifecycle.listKeysDueForRotation();
      const results = [];

      for (const { keyId, reason } of dueKeys) {
        try {
          const newKeyId = `${keyId}-rotated-${Date.now()}`;
          const result = await this.keyLifecycle.rotateKey(keyId, newKeyId);
          results.push(result);
          
          this.audit.logOperation(
            userId,
            'service',
            'rotate-key',
            keyId,
            'key',
            'success',
            { reason, newKeyId }
          );
        } catch (error) {
          results.push({
            keyId,
            previousKeyId: keyId,
            newKeyId: keyId,
            timestamp: new Date(),
            success: false,
            error: error instanceof Error ? error.message : String(error)
          });
        }
      }

      return results;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'rotate-keys',
        'batch',
        'key',
        'failure',
        {},
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  // Backup and Recovery

  /**
   * Create a full backup
   */
  async createBackup(
    keyIds: string[],
    userId: string = 'system'
  ): Promise<string> {
    try {
      const backupId = await this.backup.createFullBackup(keyIds);
      
      this.audit.logOperation(
        userId,
        'service',
        'create-backup',
        backupId,
        'backup',
        'success',
        { keyIds: keyIds.length }
      );

      return backupId;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'create-backup',
        'unknown',
        'backup',
        'failure',
        { keyIds: keyIds.length },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Restore from backup
   */
  async restoreFromBackup(
    backupId: string,
    keyIds?: string[],
    userId: string = 'system'
  ): Promise<string> {
    try {
      const recoveryId = await this.backup.restoreFromBackup(backupId, keyIds);
      
      this.audit.logOperation(
        userId,
        'service',
        'restore-backup',
        backupId,
        'backup',
        'success',
        { recoveryId, keyIds: keyIds?.length }
      );

      return recoveryId;
    } catch (error) {
      this.audit.logOperation(
        userId,
        'service',
        'restore-backup',
        backupId,
        'backup',
        'failure',
        { keyIds: keyIds?.length },
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * List backups
   */
  listBackups(): BackupMetadata[] {
    return this.backup.listBackups();
  }

  // Audit and Compliance

  /**
   * Generate compliance report
   */
  generateComplianceReport(
    framework: 'SOX' | 'PCI-DSS' | 'GDPR' | 'HIPAA' | 'FIPS',
    startDate: Date,
    endDate: Date
  ): ComplianceReport {
    return this.audit.generateComplianceReport(framework, startDate, endDate);
  }

  /**
   * Query audit logs
   */
  queryAuditLogs(query: any): any[] {
    return this.audit.queryLogs(query);
  }

  /**
   * Get audit statistics
   */
  getAuditStatistics(startDate?: Date, endDate?: Date): any {
    return this.audit.getAuditStatistics(startDate, endDate);
  }

  // Health Check

  /**
   * Perform health check on all services
   */
  async performHealthCheck(): Promise<{
    kms: boolean;
    hsm: boolean;
    backup: boolean;
    audit: boolean;
    overall: boolean;
  }> {
    const results = {
      kms: true,
      hsm: true,
      backup: true,
      audit: true,
      overall: true
    };

    try {
      // Test KMS connection
      await this.kms.listKeys(1);
    } catch (error) {
      results.kms = false;
      results.overall = false;
    }

    if (this.hsm) {
      try {
        await this.hsm.listKeys();
      } catch (error) {
        results.hsm = false;
        results.overall = false;
      }
    }

    try {
      const stats = this.backup.getBackupStatistics();
      // Basic sanity check
      if (stats.totalBackups < 0) {
        throw new Error('Invalid backup statistics');
      }
    } catch (error) {
      results.backup = false;
      results.overall = false;
    }

    try {
      const auditStats = this.audit.getAuditStatistics();
      if (auditStats.totalOperations < 0) {
        throw new Error('Invalid audit statistics');
      }
    } catch (error) {
      results.audit = false;
      results.overall = false;
    }

    return results;
  }

  // Private helper methods

  private setupAutomaticKeyRotation(): void {
    setInterval(async () => {
      try {
        await this.rotateDueKeys('system');
        this.emit('auto-rotation-completed');
      } catch (error) {
        this.emit('auto-rotation-error', error);
      }
    }, 24 * 60 * 60 * 1000); // Check daily
  }

  private setupBackupScheduler(): void {
    // Parse cron expression and schedule backup
    // For simplicity, we'll use setInterval (in production, use a proper cron scheduler)
    setInterval(async () => {
      try {
        const keys = await this.kms.listKeys(1000).then(result => result.keys);
        const keyIds = keys.map(k => k.keyId);
        await this.createBackup(keyIds, 'system');
        this.emit('backup-completed');
      } catch (error) {
        this.emit('backup-error', error);
      }
    }, 24 * 60 * 60 * 1000); // Daily backup
  }
}
