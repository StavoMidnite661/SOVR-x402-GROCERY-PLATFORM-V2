import { createHash, createCompress } from 'crypto';
import { DateTime } from 'luxon';
import * as fs from 'fs';
import * as path from 'path';

import {
  BackupMetadata,
  KeyMetadata,
  EnvelopeEncryptionData
} from '../../types';

export interface BackupConfig {
  enabled: boolean;
  schedule: string;
  backupLocation: 's3' | 'local' | 'vault';
  encryptionKeyAlias?: string;
  retentionDays: number;
  compressBackup: boolean;
  maxBackups: number;
  backupPath?: string;
}

export interface RecoveryMetadata {
  id: string;
  backupId: string;
  timestamp: Date;
  keysRecovered: number;
  status: 'initiated' | 'in_progress' | 'completed' | 'failed';
  errorMessage?: string;
  location: string;
}

export interface BackupProcess {
  id: string;
  startTime: Date;
  endTime?: Date;
  status: 'pending' | 'running' | 'completed' | 'failed';
  keysBackedUp: number;
  totalSize: number;
  backupId?: string;
  errorMessage?: string;
}

export interface KeyBackupRecord {
  keyId: string;
  metadata: KeyMetadata;
  encryptedKeyMaterial: Buffer;
  encryptionContext?: Record<string, string>;
  backupTimestamp: Date;
  backupChecksum: string;
}

/**
 * Backup and Recovery Service
 */
export class BackupRecoveryService {
  private config: BackupConfig;
  private backups: Map<string, BackupMetadata> = new Map();
  private recoveryProcesses: Map<string, RecoveryMetadata> = new Map();
  private backupProcesses: Map<string, BackupProcess> = new Map();
  private keyStore: Map<string, any> = new Map();

  constructor(config: BackupConfig) {
    this.config = config;
  }

  /**
   * Create a full backup of all keys
   */
  async createFullBackup(
    keyIds: string[],
    metadata?: Record<string, any>
  ): Promise<string> {
    const backupId = `backup-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const processId = `process-${backupId}`;

    this.backupProcesses.set(processId, {
      id: processId,
      startTime: new Date(),
      status: 'running',
      keysBackedUp: 0,
      totalSize: 0
    });

    try {
      const backupRecord: KeyBackupRecord[] = [];
      let totalSize = 0;

      // Backup each key
      for (const keyId of keyIds) {
        const keyMetadata = await this.getKeyMetadata(keyId);
        if (!keyMetadata) {
          console.warn(`Key ${keyId} not found, skipping`);
          continue;
        }

        // Get key material (in real implementation, this would be retrieved from KMS/HSM)
        const keyMaterial = await this.getKeyMaterial(keyId);
        
        // Encrypt key material for backup
        const encryptedKeyMaterial = await this.encryptKeyForBackup(
          keyMaterial,
          keyId,
          keyMetadata
        );

        const record: KeyBackupRecord = {
          keyId,
          metadata: keyMetadata,
          encryptedKeyMaterial,
          encryptionContext: {
            keyId,
            backupId,
            algorithm: keyMetadata.algorithm
          },
          backupTimestamp: new Date(),
          backupChecksum: createHash('sha256').update(encryptedKeyMaterial).digest('hex')
        };

        backupRecord.push(record);
        totalSize += encryptedKeyMaterial.length;
        this.backupProcesses.get(processId)!.keysBackedUp++;
      }

      // Compress backup if configured
      let backupData: Buffer;
      let compressed = false;

      if (this.config.compressBackup) {
        backupData = await this.compressBackup(Buffer.from(JSON.stringify(backupRecord)));
        compressed = true;
      } else {
        backupData = Buffer.from(JSON.stringify(backupRecord));
      }

      // Calculate final checksum
      const checksum = createHash('sha256').update(backupData).digest('hex');

      // Store backup metadata
      const backupMetadata: BackupMetadata = {
        id: backupId,
        timestamp: new Date(),
        type: 'full',
        source: 'both',
        keyIds,
        size: totalSize,
        location: await this.storeBackup(backupData, backupId),
        checksum,
        encrypted: true,
        compressed,
        retentionDate: DateTime.now().plus({ days: this.config.retentionDays }).toJSDate(),
        status: 'completed'
      };

      this.backups.set(backupId, backupMetadata);
      this.backupProcesses.get(processId)!.backupId = backupId;
      this.backupProcesses.get(processId)!.status = 'completed';
      this.backupProcesses.get(processId)!.endTime = new Date();
      this.backupProcesses.get(processId)!.totalSize = backupData.length;

      return backupId;
    } catch (error) {
      this.backupProcesses.get(processId)!.status = 'failed';
      this.backupProcesses.get(processId)!.errorMessage = error instanceof Error ? error.message : String(error);
      this.backupProcesses.get(processId)!.endTime = new Date();
      throw error;
    }
  }

  /**
   * Create an incremental backup (only changed keys)
   */
  async createIncrementalBackup(
    keyIds: string[],
    lastBackupId?: string
  ): Promise<string> {
    const backupId = `inc-backup-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    let modifiedKeys: string[] = [];

    if (lastBackupId) {
      // Find keys modified since last backup
      const lastBackup = this.backups.get(lastBackupId);
      if (lastBackup) {
        modifiedKeys = await this.findModifiedKeys(keyIds, lastBackup.timestamp);
      }
    } else {
      // Full backup if no previous backup exists
      return await this.createFullBackup(keyIds);
    }

    if (modifiedKeys.length === 0) {
      console.log('No modified keys found, skipping incremental backup');
      return backupId;
    }

    return await this.createFullBackup(modifiedKeys);
  }

  /**
   * Restore keys from backup
   */
  async restoreFromBackup(
    backupId: string,
    keyIds?: string[]
  ): Promise<string> {
    const recoveryId = `recovery-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    this.recoveryProcesses.set(recoveryId, {
      id: recoveryId,
      backupId,
      timestamp: new Date(),
      keysRecovered: 0,
      status: 'initiated',
      location: ''
    });

    try {
      const backup = this.backups.get(backupId);
      if (!backup) {
        throw new Error(`Backup ${backupId} not found`);
      }

      // Load backup data
      const backupData = await this.loadBackup(backupId);
      const backupRecord: KeyBackupRecord[] = JSON.parse(backupData.toString());

      // Filter by key IDs if specified
      const keysToRestore = keyIds 
        ? backupRecord.filter(record => keyIds.includes(record.keyId))
        : backupRecord;

      const recoveryMetadata = this.recoveryProcesses.get(recoveryId)!;
      recoveryMetadata.status = 'in_progress';
      recoveryMetadata.location = backup.location;

      let recoveredKeys = 0;

      // Restore each key
      for (const record of keysToRestore) {
        try {
          // Decrypt key material
          const keyMaterial = await this.decryptKeyFromBackup(
            record.encryptedKeyMaterial,
            record.keyId,
            record.metadata
          );

          // Restore key to store
          await this.restoreKey(record.keyId, keyMaterial, record.metadata);
          
          recoveredKeys++;
          recoveryMetadata.keysRecovered = recoveredKeys;
        } catch (error) {
          console.error(`Failed to restore key ${record.keyId}:`, error);
          // Continue with other keys even if one fails
        }
      }

      recoveryMetadata.status = 'completed';
      return recoveryId;
    } catch (error) {
      const recoveryMetadata = this.recoveryProcesses.get(recoveryId)!;
      recoveryMetadata.status = 'failed';
      recoveryMetadata.errorMessage = error instanceof Error ? error.message : String(error);
      throw error;
    }
  }

  /**
   * List all backups
   */
  listBackups(): BackupMetadata[] {
    return Array.from(this.backups.values()).sort(
      (a, b) => b.timestamp.getTime() - a.timestamp.getTime()
    );
  }

  /**
   * Get backup metadata
   */
  getBackup(backupId: string): BackupMetadata | undefined {
    return this.backups.get(backupId);
  }

  /**
   * Delete a backup
   */
  async deleteBackup(backupId: string): Promise<void> {
    const backup = this.backups.get(backupId);
    if (!backup) {
      throw new Error(`Backup ${backupId} not found`);
    }

    try {
      // Delete backup file from storage
      await this.deleteBackupFile(backupId, backup.location);
      
      // Remove from metadata
      this.backups.delete(backupId);
    } catch (error) {
      throw new Error(`Failed to delete backup ${backupId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Clean up expired backups
   */
  async cleanupExpiredBackups(): Promise<number> {
    const now = DateTime.now();
    let deletedCount = 0;

    for (const [backupId, backup] of this.backups) {
      if (backup.retentionDate < now.toJSDate()) {
        await this.deleteBackup(backupId);
        deletedCount++;
      }
    }

    return deletedCount;
  }

  /**
   * Get backup process status
   */
  getBackupProcessStatus(processId: string): BackupProcess | undefined {
    return this.backupProcesses.get(processId);
  }

  /**
   * Get all backup processes
   */
  listBackupProcesses(): BackupProcess[] {
    return Array.from(this.backupProcesses.values()).sort(
      (a, b) => b.startTime.getTime() - a.startTime.getTime()
    );
  }

  /**
   * Get recovery process status
   */
  getRecoveryProcessStatus(recoveryId: string): RecoveryMetadata | undefined {
    return this.recoveryProcesses.get(recoveryId);
  }

  /**
   * Cancel backup process
   */
  cancelBackupProcess(processId: string): void {
    const process = this.backupProcesses.get(processId);
    if (process && process.status === 'running') {
      process.status = 'failed';
      process.endTime = new Date();
      process.errorMessage = 'Cancelled by user';
    }
  }

  /**
   * Verify backup integrity
   */
  async verifyBackupIntegrity(backupId: string): Promise<boolean> {
    const backup = this.backups.get(backupId);
    if (!backup) {
      throw new Error(`Backup ${backupId} not found`);
    }

    try {
      const backupData = await this.loadBackup(backupId);
      const currentChecksum = createHash('sha256').update(backupData).digest('hex');
      
      return currentChecksum === backup.checksum;
    } catch (error) {
      console.error(`Failed to verify backup integrity for ${backupId}:`, error);
      return false;
    }
  }

  /**
   * Export backup metadata
   */
  exportBackupMetadata(): string {
    const metadata = {
      backups: Array.from(this.backups.values()),
      recoveryProcesses: Array.from(this.recoveryProcesses.values()),
      backupProcesses: Array.from(this.backupProcesses.values()),
      exportedAt: new Date(),
      totalBackups: this.backups.size
    };

    return JSON.stringify(metadata, null, 2);
  }

  /**
   * Import backup metadata
   */
  importBackupMetadata(metadataJson: string): void {
    try {
      const metadata = JSON.parse(metadataJson);
      
      if (metadata.backups) {
        metadata.backups.forEach((backup: any) => {
          this.backups.set(backup.id, {
            ...backup,
            timestamp: new Date(backup.timestamp),
            retentionDate: new Date(backup.retentionDate)
          });
        });
      }

      if (metadata.recoveryProcesses) {
        metadata.recoveryProcesses.forEach((process: any) => {
          this.recoveryProcesses.set(process.id, {
            ...process,
            timestamp: new Date(process.timestamp)
          });
        });
      }

      if (metadata.backupProcesses) {
        metadata.backupProcesses.forEach((process: any) => {
          this.backupProcesses.set(process.id, {
            ...process,
            startTime: new Date(process.startTime),
            endTime: process.endTime ? new Date(process.endTime) : undefined
          });
        });
      }
    } catch (error) {
      throw new Error(`Failed to import backup metadata: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get backup statistics
   */
  getBackupStatistics(): {
    totalBackups: number;
    totalSize: number;
    oldestBackup: Date | null;
    newestBackup: Date | null;
    completedBackups: number;
    failedBackups: number;
    successfulRecoveries: number;
    failedRecoveries: number;
  } {
    const backups = Array.from(this.backups.values());
    
    return {
      totalBackups: backups.length,
      totalSize: backups.reduce((sum, b) => sum + b.size, 0),
      oldestBackup: backups.length > 0 ? backups.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())[0].timestamp : null,
      newestBackup: backups.length > 0 ? backups.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())[0].timestamp : null,
      completedBackups: backups.filter(b => b.status === 'completed').length,
      failedBackups: backups.filter(b => b.status === 'failed').length,
      successfulRecoveries: Array.from(this.recoveryProcesses.values()).filter(r => r.status === 'completed').length,
      failedRecoveries: Array.from(this.recoveryProcesses.values()).filter(r => r.status === 'failed').length
    };
  }

  // Private helper methods

  private async getKeyMetadata(keyId: string): Promise<KeyMetadata | undefined> {
    // In real implementation, this would fetch from KMS/HSM
    return this.keyStore.get(keyId);
  }

  private async getKeyMaterial(keyId: string): Promise<Buffer> {
    // In real implementation, this would fetch encrypted key material from KMS/HSM
    return this.keyStore.get(`${keyId}-material`);
  }

  private async encryptKeyForBackup(
    keyMaterial: Buffer,
    keyId: string,
    metadata: KeyMetadata
  ): Promise<Buffer> {
    // In real implementation, this would use the backup encryption key
    const { createCipheriv, randomBytes } = require('crypto');
    const algorithm = 'aes-256-gcm';
    const iv = randomBytes(12);
    const cipher = createCipheriv(algorithm, Buffer.alloc(32), iv);
    
    const encrypted = Buffer.concat([cipher.update(keyMaterial), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return Buffer.concat([encrypted, authTag, iv]);
  }

  private async decryptKeyFromBackup(
    encryptedKeyMaterial: Buffer,
    keyId: string,
    metadata: KeyMetadata
  ): Promise<Buffer> {
    // In real implementation, this would use the backup encryption key to decrypt
    const { createDecipheriv } = require('crypto');
    const algorithm = 'aes-256-gcm';
    const authTag = encryptedKeyMaterial.slice(-16);
    const iv = encryptedKeyMaterial.slice(-28, -16);
    const encryptedData = encryptedKeyMaterial.slice(0, -28);

    const decipher = createDecipheriv(algorithm, Buffer.alloc(32), iv);
    decipher.setAuthTag(authTag);

    return Buffer.concat([decipher.update(encryptedData), decipher.final()]);
  }

  private async restoreKey(
    keyId: string,
    keyMaterial: Buffer,
    metadata: KeyMetadata
  ): Promise<void> {
    // In real implementation, this would restore to KMS/HSM
    this.keyStore.set(keyId, metadata);
    this.keyStore.set(`${keyId}-material`, keyMaterial);
  }

  private async compressBackup(data: Buffer): Promise<Buffer> {
    // In real implementation, this would use a proper compression library
    return data; // Placeholder
  }

  private async storeBackup(data: Buffer, backupId: string): Promise<string> {
    if (this.config.backupLocation === 'local' && this.config.backupPath) {
      const filePath = path.join(this.config.backupPath, `${backupId}.backup`);
      await fs.promises.writeFile(filePath, data);
      return filePath;
    }
    
    // For S3 or other cloud storage, return a logical path
    return `${this.config.backupLocation}:backup:${backupId}`;
  }

  private async loadBackup(backupId: string): Promise<Buffer> {
    const backup = this.backups.get(backupId);
    if (!backup) {
      throw new Error(`Backup ${backupId} not found`);
    }

    if (this.config.backupLocation === 'local' && this.config.backupPath) {
      const filePath = path.join(this.config.backupPath, `${backupId}.backup`);
      return await fs.promises.readFile(filePath);
    }

    // For S3 or other cloud storage, retrieve from cloud
    throw new Error(`Loading from ${this.config.backupLocation} not implemented in this example`);
  }

  private async deleteBackupFile(backupId: string, location: string): Promise<void> {
    if (this.config.backupLocation === 'local' && this.config.backupPath) {
      const filePath = path.join(this.config.backupPath, `${backupId}.backup`);
      try {
        await fs.promises.unlink(filePath);
      } catch (error) {
        // File might not exist, ignore
      }
    }
    // For S3 or other cloud storage, delete from cloud
  }

  private async findModifiedKeys(allKeyIds: string[], since: Date): Promise<string[]> {
    const modifiedKeys: string[] = [];
    
    for (const keyId of allKeyIds) {
      const keyMetadata = await this.getKeyMetadata(keyId);
      if (keyMetadata && keyMetadata.lastUsedDate && keyMetadata.lastUsedDate > since) {
        modifiedKeys.push(keyId);
      }
    }
    
    return modifiedKeys;
  }
}
