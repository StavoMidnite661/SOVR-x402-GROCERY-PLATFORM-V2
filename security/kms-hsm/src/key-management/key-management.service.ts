import { createHash, randomBytes, createHmac, pbkdf2, scryptSync } from 'crypto';
import { DateTime } from 'luxon';

import {
  KeyMetadata,
  KeyRotationResult,
  AccessPolicy,
  Permission,
  PolicyConstraint
} from '../../types';

export interface KeyDerivationOptions {
  algorithm: 'PBKDF2' | 'scrypt' | 'HKDF';
  iterations?: number;
  saltLength?: number;
  keyLength?: number;
  context?: string;
  info?: Buffer;
}

export interface KeyLifecycleConfig {
  rotationIntervalDays: number;
  deletionDelayDays: number;
  maxKeyUsage: number;
  enforceUsageLimits: boolean;
  autoEnableKeys: boolean;
  backupBeforeDeletion: boolean;
}

/**
 * Key Derivation Service
 */
export class KeyDerivationService {
  /**
   * Derive a key from a password using various algorithms
   */
  deriveKey(
    password: string | Buffer,
    salt: string | Buffer,
    options: KeyDerivationOptions
  ): Buffer {
    switch (options.algorithm) {
      case 'PBKDF2':
        return this.deriveKeyPBKDF2(password, salt, options);
      case 'scrypt':
        return this.deriveKeyScrypt(password, salt, options);
      case 'HKDF':
        return this.deriveKeyHKDF(password, salt, options);
      default:
        throw new Error(`Unsupported key derivation algorithm: ${options.algorithm}`);
    }
  }

  /**
   * Generate a salt for key derivation
   */
  generateSalt(length: number = 32): Buffer {
    return randomBytes(length);
  }

  /**
   * Generate a random key
   */
  generateRandomKey(length: number = 32): Buffer {
    return randomBytes(length);
  }

  /**
   * Derive HMAC key from a master key
   */
  deriveHMACKey(masterKey: Buffer, purpose: string, length: number = 32): Buffer {
    const context = `HMAC-${purpose}`;
    return createHmac('sha256', masterKey).update(context).digest().subarray(0, length);
  }

  /**
   * Derive encryption key from a master key
   */
  deriveEncryptionKey(masterKey: Buffer, purpose: string, algorithm: string = 'AES-256-GCM'): Buffer {
    const context = `ENCRYPT-${algorithm}-${purpose}`;
    const hash = createHash('sha256').update(masterKey).update(context).digest();
    
    if (algorithm.includes('256')) {
      return hash;
    } else if (algorithm.includes('128')) {
      return hash.subarray(0, 16);
    } else {
      return hash.subarray(0, 32);
    }
  }

  /**
   * Derive signing key from a master key
   */
  deriveSigningKey(masterKey: Buffer, algorithm: string = 'RSA-2048', purpose: string = 'signing'): Buffer {
    const context = `SIGN-${algorithm}-${purpose}`;
    return createHash('sha256').update(masterKey).update(context).digest();
  }

  private deriveKeyPBKDF2(
    password: string | Buffer,
    salt: string | Buffer,
    options: KeyDerivationOptions
  ): Buffer {
    const iterations = options.iterations || 100000;
    const keyLength = options.keyLength || 32;
    const passwordBuffer = Buffer.isBuffer(password) ? password : Buffer.from(password, 'utf8');
    const saltBuffer = Buffer.isBuffer(salt) ? salt : Buffer.from(salt, 'utf8');

    return pbkdf2(passwordBuffer, saltBuffer, iterations, keyLength, 'sha256');
  }

  private deriveKeyScrypt(
    password: string | Buffer,
    salt: string | Buffer,
    options: KeyDerivationOptions
  ): Buffer {
    const passwordBuffer = Buffer.isBuffer(password) ? password : Buffer.from(password, 'utf8');
    const saltBuffer = Buffer.isBuffer(salt) ? salt : Buffer.from(salt, 'utf8');
    const keyLength = options.keyLength || 32;

    return scryptSync(passwordBuffer, saltBuffer, keyLength, {
      N: 16384, // CPU/memory cost factor
      r: 8,     // block size
      p: 1      // parallelization factor
    });
  }

  private deriveKeyHKDF(
    password: string | Buffer,
    salt: string | Buffer,
    options: KeyDerivationOptions
  ): Buffer {
    // HKDF implementation would go here
    // For simplicity, we'll use HMAC-based derivation
    const keyLength = options.keyLength || 32;
    const context = options.context || 'HKDF';
    const info = options.info || Buffer.from(context);
    
    const prk = createHmac('sha256', salt).update(password).digest();
    const hmac = createHmac('sha256', prk);
    
    return hmac.update(info).digest().subarray(0, keyLength);
  }
}

/**
 * Key Lifecycle Management Service
 */
export class KeyLifecycleService {
  private config: KeyLifecycleConfig;
  private keyStore: Map<string, KeyMetadata> = new Map();

  constructor(config: KeyLifecycleConfig) {
    this.config = config;
  }

  /**
   * Create a new key with lifecycle metadata
   */
  async createKey(
    id: string,
    type: 'symmetric' | 'asymmetric',
    algorithm: string,
    keySpec: string,
    usage: Array<'encrypt' | 'decrypt' | 'sign' | 'verify' | 'deriveKey' | 'generateKey'>,
    tags: Record<string, string> = {}
  ): Promise<KeyMetadata> {
    const now = new Date();
    
    const metadata: KeyMetadata = {
      id,
      alias: tags.alias || id,
      type,
      algorithm,
      keySpec,
      usage: usage.map(purpose => ({ purpose, enabled: true })),
      enabled: this.config.autoEnableKeys,
      keyId: id,
      creationDate: now,
      deletionInProgress: false,
      tags
    };

    this.keyStore.set(id, metadata);
    return metadata;
  }

  /**
   * Check if a key should be rotated based on usage and time
   */
  isRotationDue(keyId: string): { due: boolean; reason: string } {
    const metadata = this.keyStore.get(keyId);
    if (!metadata) {
      return { due: false, reason: 'Key not found' };
    }

    if (metadata.deletionInProgress) {
      return { due: false, reason: 'Key scheduled for deletion' };
    }

    const now = DateTime.now();
    const creationTime = DateTime.fromJSDate(metadata.creationDate);
    const lastRotationTime = metadata.lastRotationDate 
      ? DateTime.fromJSDate(metadata.lastRotationDate)
      : creationTime;

    const daysSinceCreation = now.diff(creationTime, 'days').days;
    const daysSinceRotation = now.diff(lastRotationTime, 'days').days;

    // Check time-based rotation
    if (daysSinceRotation >= this.config.rotationIntervalDays) {
      return { due: true, reason: 'Time-based rotation' };
    }

    // Check usage-based rotation (if limits are enforced)
    if (this.config.enforceUsageLimits && metadata.lastUsedDate) {
      const lastUsedTime = DateTime.fromJSDate(metadata.lastUsedDate);
      const daysSinceLastUse = now.diff(lastUsedTime, 'days').days;
      
      if (daysSinceLastUse > this.config.rotationIntervalDays / 2) {
        return { due: true, reason: 'Usage-based rotation' };
      }
    }

    return { due: false, reason: 'Not due for rotation' };
  }

  /**
   * Rotate a key
   */
  async rotateKey(keyId: string, newKeyId: string): Promise<KeyRotationResult> {
    const metadata = this.keyStore.get(keyId);
    if (!metadata) {
      throw new Error(`Key ${keyId} not found`);
    }

    if (metadata.deletionInProgress) {
      throw new Error(`Key ${keyId} is scheduled for deletion`);
    }

    const previousKeyId = keyId;
    
    try {
      // Update metadata for old key
      metadata.lastRotationDate = new Date();
      
      // Create metadata for new key
      const newMetadata: KeyMetadata = {
        ...metadata,
        id: newKeyId,
        keyId: newKeyId,
        creationDate: new Date(),
        lastRotationDate: undefined,
        lastUsedDate: undefined
      };

      this.keyStore.set(newKeyId, newMetadata);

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
        previousKeyId,
        newKeyId,
        timestamp: new Date(),
        success: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * Mark a key as used
   */
  markKeyAsUsed(keyId: string): void {
    const metadata = this.keyStore.get(keyId);
    if (metadata && metadata.enabled && !metadata.deletionInProgress) {
      metadata.lastUsedDate = new Date();
      this.keyStore.set(keyId, metadata);
    }
  }

  /**
   * Schedule a key for deletion
   */
  async scheduleDeletion(keyId: string): Promise<void> {
    const metadata = this.keyStore.get(keyId);
    if (!metadata) {
      throw new Error(`Key ${keyId} not found`);
    }

    if (metadata.enabled) {
      // Disable the key before deletion
      metadata.enabled = false;
    }

    metadata.deletionInProgress = true;
    metadata.deletionDate = DateTime.now().plus({ days: this.config.deletionDelayDays }).toJSDate();

    this.keyStore.set(keyId, metadata);
  }

  /**
   * Cancel key deletion
   */
  async cancelDeletion(keyId: string): Promise<void> {
    const metadata = this.keyStore.get(keyId);
    if (!metadata) {
      throw new Error(`Key ${keyId} not found`);
    }

    metadata.deletionInProgress = false;
    metadata.deletionDate = undefined;
    
    // Re-enable the key
    metadata.enabled = true;
    this.keyStore.set(keyId, metadata);
  }

  /**
   * Execute key deletion
   */
  async deleteKey(keyId: string): Promise<void> {
    const metadata = this.keyStore.get(keyId);
    if (!metadata) {
      throw new Error(`Key ${keyId} not found`);
    }

    // Check if deletion is allowed
    if (metadata.deletionInProgress && metadata.deletionDate) {
      const deletionDate = DateTime.fromJSDate(metadata.deletionDate);
      const now = DateTime.now();
      
      if (now >= deletionDate) {
        this.keyStore.delete(keyId);
      } else {
        throw new Error(`Key ${keyId} cannot be deleted yet (deletion date: ${deletionDate.toISO()})`);
      }
    } else {
      throw new Error(`Key ${keyId} is not scheduled for deletion`);
    }
  }

  /**
   * Enable a key
   */
  async enableKey(keyId: string): Promise<void> {
    const metadata = this.keyStore.get(keyId);
    if (!metadata) {
      throw new Error(`Key ${keyId} not found`);
    }

    metadata.enabled = true;
    this.keyStore.set(keyId, metadata);
  }

  /**
   * Disable a key
   */
  async disableKey(keyId: string): Promise<void> {
    const metadata = this.keyStore.get(keyId);
    if (!metadata) {
      throw new Error(`Key ${keyId} not found`);
    }

    metadata.enabled = false;
    this.keyStore.set(keyId, metadata);
  }

  /**
   * Get key metadata
   */
  getKeyMetadata(keyId: string): KeyMetadata | undefined {
    return this.keyStore.get(keyId);
  }

  /**
   * List all keys
   */
  listKeys(): KeyMetadata[] {
    return Array.from(this.keyStore.values());
  }

  /**
   * List keys due for rotation
   */
  listKeysDueForRotation(): Array<{ keyId: string; reason: string }> {
    const dueKeys: Array<{ keyId: string; reason: string }> = [];
    
    for (const [keyId] of this.keyStore) {
      const rotationStatus = this.isRotationDue(keyId);
      if (rotationStatus.due) {
        dueKeys.push({ keyId, reason: rotationStatus.reason });
      }
    }
    
    return dueKeys;
  }

  /**
   * List keys scheduled for deletion
   */
  listKeysScheduledForDeletion(): KeyMetadata[] {
    return Array.from(this.keyStore.values()).filter(
      metadata => metadata.deletionInProgress && metadata.deletionDate
    );
  }

  /**
   * Get expired keys that should be deleted
   */
  getExpiredKeys(): KeyMetadata[] {
    const now = DateTime.now();
    
    return Array.from(this.keyStore.values()).filter(metadata => {
      if (!metadata.deletionInProgress || !metadata.deletionDate) {
        return false;
      }
      
      const deletionDate = DateTime.fromJSDate(metadata.deletionDate);
      return now >= deletionDate;
    });
  }
}

/**
 * Access Control Service for Key Management
 */
export class KeyAccessControlService {
  private policies: Map<string, AccessPolicy> = new Map();
  private sessionData: Map<string, any> = new Map();

  /**
   * Add access policy for a user
   */
  addPolicy(userId: string, policy: AccessPolicy): void {
    this.policies.set(userId, policy);
  }

  /**
   * Remove access policy for a user
   */
  removePolicy(userId: string): void {
    this.policies.delete(userId);
  }

  /**
   * Check if user can perform action on resource
   */
  canPerformAction(
    userId: string,
    action: string,
    resource: string,
    context: Record<string, any> = {}
  ): boolean {
    const policy = this.policies.get(userId);
    if (!policy) {
      return false; // No policy means no access
    }

    // Check if policy has expired
    if (policy.expiresAt && new Date() > policy.expiresAt) {
      return false;
    }

    // Check if user has required role
    if (policy.roles.length === 0) {
      return false;
    }

    // Check permissions
    for (const permission of policy.permissions) {
      if (permission.action === action && this.matchesResource(permission.resource, resource)) {
        // Check constraints
        if (this.checkConstraints(policy.constraints, context)) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Create a session for a user
   */
  createSession(userId: string, metadata: Record<string, any> = {}): string {
    const sessionId = randomBytes(32).toString('hex');
    this.sessionData.set(sessionId, {
      userId,
      createdAt: new Date(),
      metadata
    });
    return sessionId;
  }

  /**
   * Validate a session
   */
  validateSession(sessionId: string): boolean {
    const session = this.sessionData.get(sessionId);
    if (!session) {
      return false;
    }

    // Check if session is still valid (1 hour timeout)
    const now = new Date();
    const sessionAge = now.getTime() - session.createdAt.getTime();
    const maxAge = 3600000; // 1 hour in milliseconds

    if (sessionAge > maxAge) {
      this.sessionData.delete(sessionId);
      return false;
    }

    return true;
  }

  /**
   * Get session data
   */
  getSessionData(sessionId: string): any {
    return this.sessionData.get(sessionId);
  }

  /**
   * End a session
   */
  endSession(sessionId: string): void {
    this.sessionData.delete(sessionId);
  }

  private matchesResource(pattern: string, resource: string): boolean {
    // Simple pattern matching - can be enhanced with regex
    if (pattern === '*') {
      return true;
    }
    
    if (pattern.endsWith('*')) {
      return resource.startsWith(pattern.slice(0, -1));
    }
    
    return pattern === resource;
  }

  private checkConstraints(
    constraints: PolicyConstraint[],
    context: Record<string, any>
  ): boolean {
    for (const constraint of constraints) {
      const value = context[constraint.type];
      
      switch (constraint.operator) {
        case 'eq':
          if (value !== constraint.value) return false;
          break;
        case 'ne':
          if (value === constraint.value) return false;
          break;
        case 'gt':
          if (typeof value !== 'number' || value <= constraint.value) return false;
          break;
        case 'lt':
          if (typeof value !== 'number' || value >= constraint.value) return false;
          break;
        case 'in':
          if (!Array.isArray(constraint.value) || !constraint.value.includes(value)) return false;
          break;
        case 'not_in':
          if (Array.isArray(constraint.value) && constraint.value.includes(value)) return false;
          break;
        default:
          return false;
      }
    }
    
    return true;
  }
}
