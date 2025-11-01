/**
 * Secure storage patterns for wallet management service
 * Implements encryption, access control, and secure data handling
 */

import Redis from 'ioredis';
import { Pool } from 'pg';
import NodeCache from 'node-cache';
import { securityManager } from '../security/encryption';
import { auditLogger } from '../security/audit';
import {
  WalletAddress,
  WalletBalance,
  TransactionResponse,
  BlockchainType,
  WalletStatus,
  WalletType
} from '../types';

export interface StorageConfig {
  database: {
    host: string;
    port: number;
    database: string;
    user: string;
    password: string;
    ssl?: boolean;
    maxConnections: number;
  };
  redis: {
    host: string;
    port: number;
    password?: string;
    db?: number;
    retryDelay?: number;
    maxRetries?: number;
  };
  cache: {
    ttl: number; // Time to live in seconds
    checkPeriod: number; // Cache cleanup check period in seconds
  };
  encryption: {
    enabled: boolean;
    algorithm: string;
    keyRotationInterval: number; // Days
  };
  backup: {
    enabled: boolean;
    interval: number; // Hours
    retention: number; // Days
    storagePath: string;
  };
}

export interface WalletStorage {
  id: string;
  userId: string;
  type: WalletType;
  status: WalletStatus;
  encryptedData: string; // Encrypted wallet data
  metadata: Record<string, any>;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export interface SecureStorageResult<T> {
  data: T;
  encrypted: boolean;
  timestamp: Date;
  version: number;
}

export class SecureStorageManager {
  private static instance: SecureStorageManager;
  private redis: Redis;
  private postgres: Pool;
  private cache: NodeCache;
  private config: StorageConfig;
  private masterPassword: string;

  private constructor(config: StorageConfig) {
    this.config = config;
    this.masterPassword = process.env.MASTER_KEY_ENCRYPTION_KEY || 'default-master-key';
    this.initializeConnections();
  }

  public static getInstance(config: StorageConfig): SecureStorageManager {
    if (!SecureStorageManager.instance) {
      SecureStorageManager.instance = new SecureStorageManager(config);
    }
    return SecureStorageManager.instance;
  }

  private initializeConnections(): void {
    // Initialize Redis connection
    this.redis = new Redis({
      host: this.config.redis.host,
      port: this.config.redis.port,
      password: this.config.redis.password,
      db: this.config.redis.db || 0,
      retryDelayOnFailover: this.config.redis.retryDelay || 100,
      maxRetriesPerRequest: this.config.redis.maxRetries || 3,
      lazyConnect: true
    });

    this.redis.on('error', (error) => {
      auditLogger.logSystemEvent({
        component: 'storage',
        action: 'redis_error',
        status: 'failure',
        message: `Redis connection error: ${error.message}`,
        metadata: { error: error.message }
      });
    });

    this.redis.on('connect', () => {
      auditLogger.logSystemEvent({
        component: 'storage',
        action: 'redis_connect',
        status: 'success',
        message: 'Redis connection established'
      });
    });

    // Initialize PostgreSQL connection
    this.postgres = new Pool({
      host: this.config.database.host,
      port: this.config.database.port,
      database: this.config.database.database,
      user: this.config.database.user,
      password: this.config.database.password,
      ssl: this.config.database.ssl,
      max: this.config.database.maxConnections,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 2000
    });

    this.postgres.on('error', (error) => {
      auditLogger.logSystemEvent({
        component: 'storage',
        action: 'postgres_error',
        status: 'failure',
        message: `PostgreSQL connection error: ${error.message}`,
        metadata: { error: error.message }
      });
    });

    // Initialize in-memory cache
    this.cache = new NodeCache({
      stdTTL: this.config.cache.ttl,
      checkperiod: this.config.cache.checkPeriod,
      useClones: false
    });

    this.cache.on('del', (keys) => {
      auditLogger.logSystemEvent({
        component: 'storage',
        action: 'cache_eviction',
        status: 'success',
        message: `Cache entries evicted: ${keys.join(', ')}`
      });
    });
  }

  /**
   * Store wallet data securely with encryption
   */
  public async storeWallet(
    walletId: string,
    userId: string,
    data: any,
    type: WalletType,
    tags: string[] = []
  ): Promise<void> {
    try {
      const timestamp = new Date();
      const version = this.getCurrentVersion(walletId);

      // Prepare data for storage
      const storageData = {
        ...data,
        walletId,
        userId,
        type,
        createdAt: timestamp.toISOString(),
        updatedAt: timestamp.toISOString(),
        version
      };

      let encryptedData: string;
      let shouldEncrypt = this.config.encryption.enabled;

      if (shouldEncrypt) {
        // Encrypt sensitive data
        const encrypted = await securityManager.encrypt(
          JSON.stringify(storageData),
          this.masterPassword
        );
        encryptedData = JSON.stringify(encrypted);
      } else {
        encryptedData = JSON.stringify(storageData);
      }

      // Store in database
      await this.storeInDatabase(walletId, userId, encryptedData, type, tags, version);

      // Store in cache for fast access
      const cacheKey = `wallet:${walletId}`;
      this.cache.set(cacheKey, {
        data: storageData,
        encrypted: shouldEncrypt,
        timestamp,
        version
      }, this.config.cache.ttl);

      // Store in Redis for session management
      await this.storeInRedis(walletId, userId, encryptedData, type);

      auditLogger.logAuditEvent({
        id: '',
        userId,
        walletId,
        action: 'WALLET_STORED',
        resource: 'wallet',
        operation: 'CREATE',
        status: 'success',
        timestamp: new Date(),
        details: {
          type,
          tags,
          encrypted: shouldEncrypt,
          version
        },
        metadata: {
          category: 'storage',
          severity: 'low'
        }
      });

    } catch (error) {
      auditLogger.logSecurityEvent({
        eventType: 'key_compromise',
        severity: 'high',
        source: 'storage',
        description: `Failed to store wallet data: ${error.message}`,
        userId,
        walletId,
        metadata: { error: error.message }
      });
      throw error;
    }
  }

  /**
   * Retrieve wallet data securely
   */
  public async retrieveWallet(
    walletId: string,
    userId: string
  ): Promise<SecureStorageResult<any> | null> {
    try {
      // Check cache first
      const cacheKey = `wallet:${walletId}`;
      let cached = this.cache.get<SecureStorageResult<any>>(cacheKey);
      
      if (cached) {
        auditLogger.logAuditEvent({
          id: '',
          userId,
          walletId,
          action: 'WALLET_RETRIEVED',
          resource: 'wallet',
          operation: 'READ',
          status: 'success',
          timestamp: new Date(),
          details: { source: 'cache' },
          metadata: { category: 'storage', severity: 'low' }
        });
        
        return cached;
      }

      // Retrieve from database
      const databaseResult = await this.retrieveFromDatabase(walletId, userId);
      
      if (!databaseResult) {
        return null;
      }

      let decryptedData: any;
      const isEncrypted = this.isEncryptedData(databaseResult.encryptedData);

      if (isEncrypted && this.config.encryption.enabled) {
        try {
          const encryptedData = JSON.parse(databaseResult.encryptedData);
          const decryptedString = await securityManager.decrypt(encryptedData, this.masterPassword);
          decryptedData = JSON.parse(decryptedString);
        } catch (decryptError) {
          auditLogger.logSecurityEvent({
            eventType: 'key_compromise',
            severity: 'critical',
            source: 'storage',
            description: `Failed to decrypt wallet data: ${decryptError.message}`,
            userId,
            walletId,
            metadata: { error: decryptError.message }
          });
          throw decryptError;
        }
      } else {
        decryptedData = JSON.parse(databaseResult.encryptedData);
      }

      const result: SecureStorageResult<any> = {
        data: decryptedData,
        encrypted: isEncrypted,
        timestamp: new Date(),
        version: databaseResult.version
      };

      // Update cache
      this.cache.set(cacheKey, result, this.config.cache.ttl);

      auditLogger.logAuditEvent({
        id: '',
        userId,
        walletId,
        action: 'WALLET_RETRIEVED',
        resource: 'wallet',
        operation: 'READ',
        status: 'success',
        timestamp: new Date(),
        details: { source: 'database', encrypted: isEncrypted },
        metadata: { category: 'storage', severity: 'low' }
      });

      return result;

    } catch (error) {
      auditLogger.logSecurityEvent({
        eventType: 'suspicious_activity',
        severity: 'high',
        source: 'storage',
        description: `Failed to retrieve wallet data: ${error.message}`,
        userId,
        walletId,
        metadata: { error: error.message }
      });
      throw error;
    }
  }

  /**
   * Update wallet data
   */
  public async updateWallet(
    walletId: string,
    userId: string,
    updates: any
  ): Promise<void> {
    try {
      // Get current version and increment
      const currentVersion = this.getCurrentVersion(walletId);
      const newVersion = currentVersion + 1;

      const timestamp = new Date();
      
      // Prepare updated data
      const updatedData = {
        ...updates,
        walletId,
        userId,
        updatedAt: timestamp.toISOString(),
        version: newVersion
      };

      let encryptedData: string;
      let shouldEncrypt = this.config.encryption.enabled;

      if (shouldEncrypt) {
        const encrypted = await securityManager.encrypt(
          JSON.stringify(updatedData),
          this.masterPassword
        );
        encryptedData = JSON.stringify(encrypted);
      } else {
        encryptedData = JSON.stringify(updatedData);
      }

      // Update in database
      await this.updateInDatabase(walletId, userId, encryptedData, newVersion);

      // Update cache
      const cacheKey = `wallet:${walletId}`;
      this.cache.set(cacheKey, {
        data: updatedData,
        encrypted: shouldEncrypt,
        timestamp,
        version: newVersion
      }, this.config.cache.ttl);

      // Update in Redis
      await this.updateInRedis(walletId, userId, encryptedData);

      auditLogger.logAuditEvent({
        id: '',
        userId,
        walletId,
        action: 'WALLET_UPDATED',
        resource: 'wallet',
        operation: 'UPDATE',
        status: 'success',
        timestamp: new Date(),
        details: { oldVersion: currentVersion, newVersion },
        metadata: { category: 'storage', severity: 'low' }
      });

    } catch (error) {
      auditLogger.logSecurityEvent({
        eventType: 'suspicious_activity',
        severity: 'high',
        source: 'storage',
        description: `Failed to update wallet data: ${error.message}`,
        userId,
        walletId,
        metadata: { error: error.message }
      });
      throw error;
    }
  }

  /**
   * Delete wallet data
   */
  public async deleteWallet(walletId: string, userId: string): Promise<void> {
    try {
      // Delete from all storage layers
      await this.deleteFromDatabase(walletId, userId);
      this.cache.del(`wallet:${walletId}`);
      await this.deleteFromRedis(walletId, userId);

      auditLogger.logAuditEvent({
        id: '',
        userId,
        walletId,
        action: 'WALLET_DELETED',
        resource: 'wallet',
        operation: 'DELETE',
        status: 'success',
        timestamp: new Date(),
        details: {},
        metadata: { category: 'storage', severity: 'medium' }
      });

    } catch (error) {
      auditLogger.logSecurityEvent({
        eventType: 'suspicious_activity',
        severity: 'high',
        source: 'storage',
        description: `Failed to delete wallet data: ${error.message}`,
        userId,
        walletId,
        metadata: { error: error.message }
      });
      throw error;
    }
  }

  /**
   * Store sensitive configuration data
   */
  public async storeSecureConfig(
    key: string,
    data: any,
    encrypted: boolean = true
  ): Promise<void> {
    try {
      let storedData: string;

      if (encrypted) {
        const encryptedData = await securityManager.encrypt(
          JSON.stringify(data),
          this.masterPassword
        );
        storedData = JSON.stringify(encryptedData);
      } else {
        storedData = JSON.stringify(data);
      }

      await this.redis.set(`config:${key}`, storedData, 'EX', this.config.cache.ttl * 24); // Config lives longer

      auditLogger.logAuditEvent({
        id: '',
        action: 'CONFIG_STORED',
        resource: 'configuration',
        operation: 'CREATE',
        status: 'success',
        timestamp: new Date(),
        details: { key, encrypted },
        metadata: { category: 'storage', severity: 'medium' }
      });

    } catch (error) {
      auditLogger.logSecurityEvent({
        eventType: 'suspicious_activity',
        severity: 'high',
        source: 'storage',
        description: `Failed to store secure config: ${error.message}`,
        metadata: { key, error: error.message }
      });
      throw error;
    }
  }

  /**
   * Retrieve sensitive configuration data
   */
  public async retrieveSecureConfig(key: string): Promise<any | null> {
    try {
      const storedData = await this.redis.get(`config:${key}`);

      if (!storedData) {
        return null;
      }

      const isEncrypted = this.isEncryptedData(storedData);

      if (isEncrypted) {
        try {
          const encryptedData = JSON.parse(storedData);
          const decryptedString = await securityManager.decrypt(encryptedData, this.masterPassword);
          return JSON.parse(decryptedString);
        } catch (decryptError) {
          auditLogger.logSecurityEvent({
            eventType: 'key_compromise',
            severity: 'critical',
            source: 'storage',
            description: `Failed to decrypt config data: ${decryptError.message}`,
            metadata: { key, error: decryptError.message }
          });
          throw decryptError;
        }
      } else {
        return JSON.parse(storedData);
      }

    } catch (error) {
      auditLogger.logSecurityEvent({
        eventType: 'suspicious_activity',
        severity: 'high',
        source: 'storage',
        description: `Failed to retrieve secure config: ${error.message}`,
        metadata: { key, error: error.message }
      });
      throw error;
    }
  }

  /**
   * Store session data
   */
  public async storeSession(
    sessionId: string,
    data: any,
    ttl: number = 3600
  ): Promise<void> {
    try {
      const sessionData = JSON.stringify({
        data,
        timestamp: new Date().toISOString()
      });

      await this.redis.setex(`session:${sessionId}`, ttl, sessionData);

      auditLogger.logSystemEvent({
        component: 'storage',
        action: 'session_store',
        status: 'success',
        message: `Session stored: ${sessionId}`,
        metadata: { sessionId, ttl }
      });

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'storage',
        action: 'session_store_error',
        status: 'failure',
        message: `Failed to store session: ${error.message}`,
        metadata: { sessionId, error: error.message }
      });
      throw error;
    }
  }

  /**
   * Retrieve session data
   */
  public async retrieveSession(sessionId: string): Promise<any | null> {
    try {
      const sessionData = await this.redis.get(`session:${sessionId}`);

      if (!sessionData) {
        return null;
      }

      const parsed = JSON.parse(sessionData);
      
      // Check if session is still valid
      const sessionTime = new Date(parsed.timestamp);
      const now = new Date();
      const ttlMs = parseInt(process.env.SESSION_TIMEOUT || '3600000');
      
      if (now.getTime() - sessionTime.getTime() > ttlMs) {
        await this.deleteSession(sessionId);
        return null;
      }

      return parsed.data;

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'storage',
        action: 'session_retrieve_error',
        status: 'failure',
        message: `Failed to retrieve session: ${error.message}`,
        metadata: { sessionId, error: error.message }
      });
      throw error;
    }
  }

  /**
   * Delete session data
   */
  public async deleteSession(sessionId: string): Promise<void> {
    try {
      await this.redis.del(`session:${sessionId}`);

      auditLogger.logSystemEvent({
        component: 'storage',
        action: 'session_delete',
        status: 'success',
        message: `Session deleted: ${sessionId}`
      });

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'storage',
        action: 'session_delete_error',
        status: 'failure',
        message: `Failed to delete session: ${error.message}`,
        metadata: { sessionId, error: error.message }
      });
      throw error;
    }
  }

  // Private helper methods

  private async storeInDatabase(
    walletId: string,
    userId: string,
    encryptedData: string,
    type: WalletType,
    tags: string[],
    version: number
  ): Promise<void> {
    const client = await this.postgres.connect();
    
    try {
      await client.query(`
        INSERT INTO wallets (id, user_id, type, status, encrypted_data, metadata, tags, version, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (id) DO UPDATE SET
          encrypted_data = $5,
          metadata = $6,
          tags = $7,
          version = $8,
          updated_at = $10
      `, [
        walletId,
        userId,
        type,
        'active',
        encryptedData,
        JSON.stringify({}),
        JSON.stringify(tags),
        version,
        new Date(),
        new Date()
      ]);
    } finally {
      client.release();
    }
  }

  private async retrieveFromDatabase(walletId: string, userId: string): Promise<{
    encryptedData: string;
    version: number;
  } | null> {
    const client = await this.postgres.connect();
    
    try {
      const result = await client.query(`
        SELECT encrypted_data, version FROM wallets
        WHERE id = $1 AND user_id = $2 AND status = 'active'
      `, [walletId, userId]);

      if (result.rows.length === 0) {
        return null;
      }

      return {
        encryptedData: result.rows[0].encrypted_data,
        version: result.rows[0].version
      };
    } finally {
      client.release();
    }
  }

  private async updateInDatabase(
    walletId: string,
    userId: string,
    encryptedData: string,
    version: number
  ): Promise<void> {
    const client = await this.postgres.connect();
    
    try {
      await client.query(`
        UPDATE wallets SET
          encrypted_data = $1,
          version = $2,
          updated_at = $3
        WHERE id = $4 AND user_id = $5
      `, [encryptedData, version, new Date(), walletId, userId]);
    } finally {
      client.release();
    }
  }

  private async deleteFromDatabase(walletId: string, userId: string): Promise<void> {
    const client = await this.postgres.connect();
    
    try {
      await client.query(`
        UPDATE wallets SET status = 'deleted', updated_at = $1
        WHERE id = $2 AND user_id = $3
      `, [new Date(), walletId, userId]);
    } finally {
      client.release();
    }
  }

  private async storeInRedis(
    walletId: string,
    userId: string,
    encryptedData: string,
    type: WalletType
  ): Promise<void> {
    const redisKey = `wallet:${walletId}:session`;
    const redisData = JSON.stringify({
      userId,
      encryptedData,
      type,
      timestamp: new Date().toISOString()
    });

    await this.redis.setex(redisKey, this.config.cache.ttl, redisData);
  }

  private async updateInRedis(
    walletId: string,
    userId: string,
    encryptedData: string
  ): Promise<void> {
    const redisKey = `wallet:${walletId}:session`;
    const currentData = await this.redis.get(redisKey);
    
    if (currentData) {
      const parsed = JSON.parse(currentData);
      const updatedData = JSON.stringify({
        ...parsed,
        encryptedData,
        updatedAt: new Date().toISOString()
      });

      await this.redis.setex(redisKey, this.config.cache.ttl, updatedData);
    }
  }

  private async deleteFromRedis(walletId: string, userId: string): Promise<void> {
    const redisKey = `wallet:${walletId}:session`;
    await this.redis.del(redisKey);
  }

  private getCurrentVersion(walletId: string): number {
    const cacheKey = `wallet:${walletId}`;
    const cached = this.cache.get<SecureStorageResult<any>>(cacheKey);
    return cached ? cached.version : 1;
  }

  private isEncryptedData(data: string): boolean {
    try {
      const parsed = JSON.parse(data);
      return parsed.ciphertext && parsed.iv && parsed.salt;
    } catch {
      return false;
    }
  }

  /**
   * Health check for storage systems
   */
  public async healthCheck(): Promise<{
    status: 'healthy' | 'unhealthy';
    details: {
      database: boolean;
      redis: boolean;
      cache: any;
      encryption: boolean;
    };
  }> {
    try {
      // Test database connection
      const dbClient = await this.postgres.connect();
      await dbClient.query('SELECT 1');
      dbClient.release();
      const databaseHealthy = true;
    } catch {
      const databaseHealthy = false;
    }

    // Test Redis connection
    let redisHealthy = false;
    try {
      await this.redis.ping();
      redisHealthy = true;
    } catch {
      // Redis unhealthy
    }

    // Test encryption
    let encryptionHealthy = false;
    try {
      const test = await securityManager.encrypt('test', this.masterPassword);
      await securityManager.decrypt(test, this.masterPassword);
      encryptionHealthy = true;
    } catch {
      // Encryption unhealthy
    }

    const overallStatus = databaseHealthy && redisHealthy && encryptionHealthy ? 'healthy' : 'unhealthy';

    return {
      status: overallStatus,
      details: {
        database: databaseHealthy,
        redis: redisHealthy,
        cache: {
          keys: this.cache.keys().length,
          stats: this.cache.getStats()
        },
        encryption: encryptionHealthy
      }
    };
  }

  /**
   * Backup wallet data
   */
  public async backupWallet(walletId: string, userId: string): Promise<string> {
    try {
      const walletData = await this.retrieveWallet(walletId, userId);
      
      if (!walletData) {
        throw new Error('Wallet not found for backup');
      }

      const backupData = {
        walletId,
        userId,
        data: walletData.data,
        timestamp: new Date().toISOString(),
        version: walletData.version,
        checksum: await this.generateChecksum(JSON.stringify(walletData.data))
      };

      const encryptedBackup = await securityManager.encrypt(
        JSON.stringify(backupData),
        this.masterPassword
      );

      // Store backup in Redis with longer TTL
      const backupKey = `backup:${walletId}:${Date.now()}`;
      await this.redis.setex(backupKey, this.config.cache.ttl * 24 * 7, JSON.stringify(encryptedBackup));

      auditLogger.logAuditEvent({
        id: '',
        userId,
        walletId,
        action: 'WALLET_BACKUP_CREATED',
        resource: 'wallet',
        operation: 'BACKUP',
        status: 'success',
        timestamp: new Date(),
        details: { backupKey },
        metadata: { category: 'backup', severity: 'medium' }
      });

      return backupKey;

    } catch (error) {
      auditLogger.logSecurityEvent({
        eventType: 'suspicious_activity',
        severity: 'high',
        source: 'storage',
        description: `Failed to backup wallet: ${error.message}`,
        userId,
        walletId,
        metadata: { error: error.message }
      });
      throw error;
    }
  }

  private async generateChecksum(data: string): Promise<string> {
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  /**
   * Clean up expired sessions
   */
  public async cleanupExpiredSessions(): Promise<number> {
    try {
      const sessionKeys = await this.redis.keys('session:*');
      let cleanedCount = 0;

      for (const key of sessionKeys) {
        const ttl = await this.redis.ttl(key);
        if (ttl <= 0) {
          await this.redis.del(key);
          cleanedCount++;
        }
      }

      auditLogger.logSystemEvent({
        component: 'storage',
        action: 'session_cleanup',
        status: 'success',
        message: `Cleaned up ${cleanedCount} expired sessions`
      });

      return cleanedCount;

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'storage',
        action: 'session_cleanup_error',
        status: 'failure',
        message: `Failed to cleanup sessions: ${error.message}`,
        metadata: { error: error.message }
      });
      throw error;
    }
  }
}

export default SecureStorageManager;