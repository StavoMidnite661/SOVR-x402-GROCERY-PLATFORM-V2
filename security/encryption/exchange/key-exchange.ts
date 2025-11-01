import { createECDH, generateKeyPairSync, generateKeyPair, publicEncrypt, privateDecrypt, createSign, createVerify } from 'crypto';
import { EventEmitter } from 'events';

/**
 * Secure key exchange protocols implementation
 * Supports ECDH, RSA, and hybrid key exchange mechanisms
 */
export class SecureKeyExchangeManager extends EventEmitter {
  private keyStore: SecureKeyStore;
  private exchangeSessions: Map<string, KeyExchangeSession> = new Map();
  private static instance: SecureKeyExchangeManager;

  private constructor() {
    super();
    this.keyStore = new SecureKeyStore();
  }

  public static getInstance(): SecureKeyExchangeManager {
    if (!SecureKeyExchangeManager.instance) {
      SecureKeyExchangeManager.instance = new SecureKeyExchangeManager();
    }
    return SecureKeyExchangeManager.instance;
  }

  /**
   * Initiates ECDH key exchange
   */
  async initiateECDHExchange(peerId: string, options?: ECDHOptions): Promise<ECDHSessionInitiation> {
    try {
      const ecdh = createECDH(options?.curve || 'secp256k1');
      
      // Generate ephemeral key pair
      const { publicKey, privateKey } = generateKeyPairSync('ec', {
        namedCurve: options?.curve || 'secp256k1',
        publicKeyEncoding: {
          type: 'spki',
          format: 'pem'
        },
        privateKeyEncoding: {
          type: 'pkcs8',
          format: 'pem'
        }
      });

      // Generate shared secret derivation parameters
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const info = `ECDH-${options?.curve || 'secp256k1'}-${peerId}-${Date.now()}`;

      const sessionId = this.generateSessionId();
      const session = new ECDHSession(sessionId, ecdh, privateKey, publicKey, peerId, options);

      // Store session
      this.exchangeSessions.set(sessionId, session);

      const initiation: ECDHSessionInitiation = {
        sessionId,
        method: 'ECDH',
        curve: options?.curve || 'secp256k1',
        publicKey: ecdh.getPublicKey('hex'),
        peerId,
        timestamp: new Date(),
        ephemeral: true,
        keySize: this.getCurveKeySize(options?.curve || 'secp256k1'),
        supportedAlgorithms: ['AES-256-GCM', 'ChaCha20-Poly1305', 'AES-128-GCM']
      };

      this.emit('exchangeInitiated', {
        sessionId,
        peerId,
        method: 'ECDH',
        timestamp: initiation.timestamp
      });

      return initiation;
    } catch (error) {
      throw new Error(`ECDH exchange initiation failed: ${error}`);
    }
  }

  /**
   * Responds to ECDH key exchange
   */
  async respondToECDHSession(
    initiation: ECDHSessionInitiation,
    privateKey: string
  ): Promise<ECDHSessionResponse> {
    try {
      const sessionId = initiation.sessionId;
      const session = this.exchangeSessions.get(sessionId);
      
      if (!session) {
        throw new Error(`ECDH session ${sessionId} not found`);
      }

      // Load peer's public key
      const peerPublicKey = Buffer.from(initiation.publicKey, 'hex');
      
      // Generate our ephemeral key pair
      const ecdh = createECDH(initiation.curve);
      const ourPublicKey = ecdh.generateKeys();
      const ourPrivateKey = ecdh.getPrivateKey();

      // Generate shared secret
      const sharedSecret = ecdh.computeSecret(peerPublicKey);
      
      // Derive final keys using HKDF
      const derivedKeys = await this.deriveKeysHKDF(sharedSecret, sessionId, initiation.curve);

      // Update session
      session.setSharedSecret(sharedSecret);
      session.setDerivedKeys(derivedKeys);
      session.setStatus('completed');

      const response: ECDHSessionResponse = {
        sessionId,
        status: 'completed',
        publicKey: ecdh.getPublicKey('hex'),
        encryptionAlgorithm: this.selectBestAlgorithm(initiation.supportedAlgorithms),
        keyDerivationFunction: 'HKDF-SHA-256',
        confirmation: this.generateConfirmationHash(derivedKeys, sessionId),
        timestamp: new Date()
      };

      this.emit('exchangeCompleted', {
        sessionId,
        peerId: initiation.peerId,
        method: 'ECDH',
        algorithm: response.encryptionAlgorithm,
        timestamp: response.timestamp
      });

      return response;
    } catch (error) {
      throw new Error(`ECDH exchange response failed: ${error}`);
    }
  }

  /**
   * Initiates RSA-based key exchange
   */
  async initiateRSAExchange(peerId: string, options?: RSAOptions): Promise<RSASessionInitiation> {
    try {
      const { publicKey, privateKey } = generateKeyPairSync('rsa', {
        modulusLength: options?.modulusLength || 2048,
        publicKeyEncoding: {
          type: 'spki',
          format: 'pem'
        },
        privateKeyEncoding: {
          type: 'pkcs8',
          format: 'pem'
        }
      });

      const sessionId = this.generateSessionId();
      
      const initiation: RSASessionInitiation = {
        sessionId,
        method: 'RSA-OAEP',
        peerId,
        publicKey,
        timestamp: new Date(),
        keySize: options?.modulusLength || 2048,
        hashAlgorithm: options?.hashAlgorithm || 'SHA-256',
        encryptionScheme: 'RSA-OAEP',
        supportedSymmetricAlgorithms: ['AES-256-GCM', 'ChaCha20-Poly1305']
      };

      this.exchangeSessions.set(sessionId, new RSASession(sessionId, privateKey, publicKey, peerId));

      this.emit('exchangeInitiated', {
        sessionId,
        peerId,
        method: 'RSA',
        timestamp: initiation.timestamp
      });

      return initiation;
    } catch (error) {
      throw new Error(`RSA exchange initiation failed: ${error}`);
    }
  }

  /**
   * Encrypts symmetric key using RSA public key
   */
  async encryptSymmetricKey(
    symmetricKey: Buffer,
    rsaPublicKey: string,
    options?: EncryptionOptions
  ): Promise<EncryptedSymmetricKey> {
    try {
      const encrypted = publicEncrypt(
        {
          key: rsaPublicKey,
          padding: this.getRSAPadding(options?.padding || 'RSA_PKCS1_OAEP_PADDING'),
          oaepHash: options?.hashAlgorithm || 'sha256'
        },
        symmetricKey
      );

      return {
        encryptedKey: encrypted.toString('base64'),
        algorithm: 'RSA-OAEP',
        padding: options?.padding || 'RSA_PKCS1_OAEP_PADDING',
        hashAlgorithm: options?.hashAlgorithm || 'sha256',
        keySize: symmetricKey.length
      };
    } catch (error) {
      throw new Error(`Symmetric key encryption failed: ${error}`);
    }
  }

  /**
   * Decrypts symmetric key using RSA private key
   */
  async decryptSymmetricKey(
    encryptedSymmetricKey: EncryptedSymmetricKey,
    rsaPrivateKey: string
  ): Promise<Buffer> {
    try {
      const decrypted = privateDecrypt(
        {
          key: rsaPrivateKey,
          padding: this.getRSAPadding(encryptedSymmetricKey.padding),
          oaepHash: encryptedSymmetricKey.hashAlgorithm
        },
        Buffer.from(encryptedSymmetricKey.encryptedKey, 'base64')
      );

      return decrypted;
    } catch (error) {
      throw new Error(`Symmetric key decryption failed: ${error}`);
    }
  }

  /**
   * Performs hybrid key exchange (ECDH + RSA)
   */
  async performHybridExchange(
    peerId: string,
    options?: HybridExchangeOptions
  ): Promise<HybridExchangeResult> {
    try {
      // Step 1: Generate ephemeral ECDH keys
      const ecdhInitiate = await this.initiateECDHExchange(peerId, options?.ecdh);
      
      // Step 2: Generate RSA key pair for key transport
      const rsaInitiate = await this.initiateRSAExchange(peerId, options?.rsa);
      
      // Step 3: Send both public keys to peer
      const peerResponse = await this.sendKeysToPeer(peerId, {
        ecdh: ecdhInitiate.publicKey,
        rsa: rsaInitiate.publicKey,
        sessionId: ecdhInitiate.sessionId
      });

      // Step 4: Generate and encrypt symmetric key
      const symmetricKey = crypto.getRandomValues(new Buffer(options?.symmetricKeySize || 32));
      const encryptedSymmetricKey = await this.encryptSymmetricKey(
        symmetricKey,
        peerResponse.rsaPublicKey,
        options?.rsa
      );

      // Step 5: Finalize exchange
      const ecdhResponse = await this.respondToECDHSession(
        {
          ...ecdhInitiate,
          publicKey: peerResponse.ecdhPublicKey
        },
        ecdhInitiate.sessionId
      );

      const result: HybridExchangeResult = {
        sessionId: ecdhInitiate.sessionId,
        symmetricKey: symmetricKey,
        encryptedSymmetricKey,
        ecdhKeys: {
          publicKey: ecdhResponse.publicKey,
          sharedSecret: this.getSessionSharedSecret(ecdhInitiate.sessionId)
        },
        encryptionAlgorithm: ecdhResponse.encryptionAlgorithm,
        keyDerivationFunction: ecdhResponse.keyDerivationFunction,
        confirmation: ecdhResponse.confirmation,
        securityLevel: this.calculateSecurityLevel(512, options?.rsa?.modulusLength || 2048),
        perfectForwardSecrecy: true,
        timestamp: new Date()
      };

      this.emit('hybridExchangeCompleted', {
        sessionId: ecdhInitiate.sessionId,
        peerId,
        securityLevel: result.securityLevel,
        timestamp: result.timestamp
      });

      return result;
    } catch (error) {
      throw new Error(`Hybrid exchange failed: ${error}`);
    }
  }

  /**
   * Validates key exchange security
   */
  async validateExchangeSecurity(sessionId: string): Promise<SecurityValidationResult> {
    try {
      const session = this.exchangeSessions.get(sessionId);
      if (!session) {
        return {
          valid: false,
          issues: ['Session not found'],
          securityScore: 0
        };
      }

      const validation = await session.validateSecurity();
      
      this.emit('securityValidation', {
        sessionId,
        valid: validation.valid,
        securityScore: validation.score
      });

      return validation;
    } catch (error) {
      return {
        valid: false,
        issues: [`Validation failed: ${error.message}`],
        securityScore: 0
      };
    }
  }

  /**
   * Gets active exchange sessions
   */
  getActiveSessions(): KeyExchangeSession[] {
    return Array.from(this.exchangeSessions.values())
      .filter(session => session.getStatus() === 'active');
  }

  /**
   * Cleans up expired sessions
   */
  cleanupExpiredSessions(): number {
    let cleaned = 0;
    const now = Date.now();
    
    for (const [sessionId, session] of this.exchangeSessions.entries()) {
      if (session.isExpired(now)) {
        this.exchangeSessions.delete(sessionId);
        cleaned++;
      }
    }

    return cleaned;
  }

  private async deriveKeysHKDF(
    sharedSecret: Buffer,
    sessionId: string,
    curve: string
  ): Promise<HKDFDerivedKeys> {
    // HKDF implementation for key derivation
    const crypto = require('crypto');
    
    const salt = crypto.createHash('sha256').update(`salt-${sessionId}`).digest();
    const info = crypto.createHash('sha256').update(`info-${curve}-${sessionId}`).digest();
    
    const masterKey = crypto.hkdfSync('sha256', sharedSecret, salt, info, 64);
    
    return {
      encryptionKey: masterKey.slice(0, 32),
      macKey: masterKey.slice(32, 64),
      ivSalt: masterKey.slice(32, 48),
      keyDerivationSalt: salt
    };
  }

  private selectBestAlgorithm(supported: string[]): string {
    const preferred = ['AES-256-GCM', 'ChaCha20-Poly1305', 'AES-128-GCM'];
    
    for (const algorithm of preferred) {
      if (supported.includes(algorithm)) {
        return algorithm;
      }
    }
    
    return supported[0] || 'AES-256-GCM';
  }

  private generateConfirmationHash(derivedKeys: HKDFDerivedKeys, sessionId: string): string {
    const crypto = require('crypto');
    return crypto
      .createHash('sha256')
      .update(derivedKeys.encryptionKey.toString() + sessionId)
      .digest('hex');
  }

  private generateSessionId(): string {
    return crypto.randomUUID();
  }

  private getCurveKeySize(curve: string): number {
    const keySizes: Record<string, number> = {
      'secp256k1': 256,
      'secp256r1': 256,
      'secp384r1': 384,
      'secp521r1': 521
    };
    return keySizes[curve] || 256;
  }

  private getRSAPadding(padding: string): any {
    const paddings: Record<string, number> = {
      'RSA_PKCS1_OAEP_PADDING': crypto.RSA_PKCS1_OAEP_PADDING,
      'RSA_PKCS1_PADDING': crypto.RSA_PKCS1_PADDING
    };
    return paddings[padding] || crypto.RSA_PKCS1_OAEP_PADDING;
  }

  private calculateSecurityLevel(ecdhBits: number, rsaBits: number): SecurityLevel {
    const combined = ecdhBits + rsaBits;
    
    if (combined >= 256) return 'quantum_resistant';
    if (combined >= 192) return 'strong';
    if (combined >= 128) return 'moderate';
    return 'weak';
  }

  private async sendKeysToPeer(peerId: string, keys: any): Promise<any> {
    // Simulated peer response - would be actual network call
    return {
      ecdhPublicKey: keys.ecdh,
      rsaPublicKey: keys.rsa
    };
  }

  private getSessionSharedSecret(sessionId: string): Buffer {
    const session = this.exchangeSessions.get(sessionId);
    return session?.getSharedSecret() || Buffer.alloc(0);
  }
}

/**
 * Secure key store for managing cryptographic keys
 */
class SecureKeyStore {
  private keys = new Map<string, StoredKey>();
  private keyMetadata = new Map<string, KeyMetadata>();
  private masterKey: string;

  constructor(masterKey?: string) {
    this.masterKey = masterKey || crypto.randomBytes(32).toString();
  }

  async storeKey(keyId: string, key: Buffer, metadata: KeyMetadata): Promise<void> {
    // Encrypt key before storage
    const encrypted = await this.encryptKey(key, this.masterKey);
    
    this.keys.set(keyId, encrypted);
    this.keyMetadata.set(keyId, {
      ...metadata,
      storedAt: new Date(),
      lastAccessed: new Date()
    });
  }

  async retrieveKey(keyId: string): Promise<Buffer | null> {
    const encryptedKey = this.keys.get(keyId);
    if (!encryptedKey) return null;

    // Update access metadata
    const metadata = this.keyMetadata.get(keyId);
    if (metadata) {
      metadata.lastAccessed = new Date();
      metadata.accessCount++;
    }

    return this.decryptKey(encryptedKey, this.masterKey);
  }

  async deleteKey(keyId: string): Promise<void> {
    this.keys.delete(keyId);
    this.keyMetadata.delete(keyId);
  }

  private async encryptKey(key: Buffer, masterKey: string): Promise<Buffer> {
    const crypto = require('crypto');
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipherGCM(masterKey, iv);
    
    const encrypted = Buffer.concat([cipher.update(key), cipher.final()]);
    const authTag = cipher.getAuthTag();
    
    return Buffer.concat([iv, authTag, encrypted]);
  }

  private async decryptKey(encrypted: Buffer, masterKey: string): Promise<Buffer> {
    const crypto = require('crypto');
    const iv = encrypted.slice(0, 16);
    const authTag = encrypted.slice(16, 32);
    const data = encrypted.slice(32);
    
    const decipher = crypto.createDecipherGCM(masterKey, iv);
    decipher.setAuthTag(authTag);
    
    return Buffer.concat([decipher.update(data), decipher.final()]);
  }
}

/**
 * Base key exchange session class
 */
abstract class KeyExchangeSession {
  protected sharedSecret?: Buffer;
  protected derivedKeys?: any;
  protected status: SessionStatus = 'initiated';

  constructor(
    public sessionId: string,
    public peerId: string,
    public method: string,
    public timestamp: Date
  ) {}

  abstract setSharedSecret(secret: Buffer): void;
  abstract setDerivedKeys(keys: any): void;
  abstract getSharedSecret(): Buffer | undefined;
  abstract getStatus(): SessionStatus;
  abstract setStatus(status: SessionStatus): void;
  abstract isExpired(now: number): boolean;
  abstract validateSecurity(): Promise<SecurityValidationResult>;
}

/**
 * ECDH session implementation
 */
class ECDHSession extends KeyExchangeSession {
  constructor(
    sessionId: string,
    private ecdh: any,
    private privateKey: string,
    private publicKey: string,
    peerId: string,
    private options?: ECDHOptions
  ) {
    super(sessionId, peerId, 'ECDH', new Date());
    this.status = 'active';
  }

  setSharedSecret(secret: Buffer): void {
    this.sharedSecret = secret;
  }

  setDerivedKeys(keys: any): void {
    this.derivedKeys = keys;
  }

  getSharedSecret(): Buffer {
    return this.sharedSecret!;
  }

  getStatus(): SessionStatus {
    return this.status;
  }

  setStatus(status: SessionStatus): void {
    this.status = status;
  }

  isExpired(now: number): boolean {
    const expiryTime = this.timestamp.getTime() + (this.options?.timeout || 300000); // 5 minutes default
    return now > expiryTime || this.status === 'expired';
  }

  async validateSecurity(): Promise<SecurityValidationResult> {
    const issues: string[] = [];
    let score = 100;

    // Check key size
    if (this.options?.curve === 'secp256k1' && score > 50) {
      score -= 10; // Less secure than P-256
    }

    // Check ephemeral key usage
    if (!this.options?.ephemeral) {
      issues.push('Non-ephemeral key usage detected');
      score -= 30;
    }

    // Check timeout
    const age = Date.now() - this.timestamp.getTime();
    if (age > 60000) { // 1 minute
      issues.push('Session age exceeds recommended limit');
      score -= 20;
    }

    return {
      valid: issues.length === 0,
      issues,
      securityScore: Math.max(score, 0)
    };
  }
}

/**
 * RSA session implementation
 */
class RSASession extends KeyExchangeSession {
  constructor(
    sessionId: string,
    private privateKey: string,
    private publicKey: string,
    peerId: string
  ) {
    super(sessionId, peerId, 'RSA', new Date());
    this.status = 'active';
  }

  setSharedSecret(secret: Buffer): void {
    // Not applicable for RSA key transport
  }

  setDerivedKeys(keys: any): void {
    // Not applicable for RSA key transport
  }

  getSharedSecret(): Buffer {
    throw new Error('RSA sessions do not have shared secrets');
  }

  getStatus(): SessionStatus {
    return this.status;
  }

  setStatus(status: SessionStatus): void {
    this.status = status;
  }

  isExpired(now: number): boolean {
    const expiryTime = this.timestamp.getTime() + 60000; // 1 minute
    return now > expiryTime || this.status === 'expired';
  }

  async validateSecurity(): Promise<SecurityValidationResult> {
    const issues: string[] = [];
    let score = 70; // RSA scores lower due to lack of perfect forward secrecy

    return {
      valid: issues.length === 0,
      issues,
      securityScore: Math.max(score, 0)
    };
  }
}

// Types and interfaces
export interface ECDHOptions {
  curve?: 'secp256k1' | 'secp256r1' | 'secp384r1' | 'secp521r1';
  ephemeral?: boolean;
  timeout?: number;
}

export interface RSAOptions {
  modulusLength?: 2048 | 3072 | 4096;
  hashAlgorithm?: 'sha256' | 'sha384' | 'sha512';
  padding?: 'RSA_PKCS1_OAEP_PADDING' | 'RSA_PKCS1_PADDING';
}

export interface HybridExchangeOptions {
  ecdh?: ECDHOptions;
  rsa?: RSAOptions;
  symmetricKeySize?: number;
}

export interface ECDHSessionInitiation {
  sessionId: string;
  method: string;
  curve: string;
  publicKey: string;
  peerId: string;
  timestamp: Date;
  ephemeral: boolean;
  keySize: number;
  supportedAlgorithms: string[];
}

export interface ECDHSessionResponse {
  sessionId: string;
  status: string;
  publicKey: string;
  encryptionAlgorithm: string;
  keyDerivationFunction: string;
  confirmation: string;
  timestamp: Date;
}

export interface RSASessionInitiation {
  sessionId: string;
  method: string;
  peerId: string;
  publicKey: string;
  timestamp: Date;
  keySize: number;
  hashAlgorithm: string;
  encryptionScheme: string;
  supportedSymmetricAlgorithms: string[];
}

export interface EncryptedSymmetricKey {
  encryptedKey: string;
  algorithm: string;
  padding: string;
  hashAlgorithm: string;
  keySize: number;
}

export interface HybridExchangeResult {
  sessionId: string;
  symmetricKey: Buffer;
  encryptedSymmetricKey: EncryptedSymmetricKey;
  ecdhKeys: {
    publicKey: string;
    sharedSecret: Buffer;
  };
  encryptionAlgorithm: string;
  keyDerivationFunction: string;
  confirmation: string;
  securityLevel: SecurityLevel;
  perfectForwardSecrecy: boolean;
  timestamp: Date;
}

export interface HKDFDerivedKeys {
  encryptionKey: Buffer;
  macKey: Buffer;
  ivSalt: Buffer;
  keyDerivationSalt: Buffer;
}

export interface StoredKey {
  data: Buffer;
  algorithm: string;
  size: number;
}

export interface KeyMetadata {
  type: 'rsa' | 'ecdsa' | 'ecdsa_p256' | 'ecdsa_p384' | 'ecdsa_p521';
  algorithm: string;
  size: number;
  createdAt?: Date;
  expiresAt?: Date;
  usage?: string[];
  restrictions?: Record<string, any>;
  storedAt?: Date;
  lastAccessed?: Date;
  accessCount?: number;
}

export type SessionStatus = 'initiated' | 'active' | 'completed' | 'expired' | 'terminated';
export type SecurityLevel = 'quantum_resistant' | 'strong' | 'moderate' | 'weak';

export interface SecurityValidationResult {
  valid: boolean;
  issues: string[];
  securityScore: number;
}

export interface EncryptionOptions {
  padding?: string;
  hashAlgorithm?: string;
}

// Export singleton instance
export const SecureKeyExchange = SecureKeyExchangeManager.getInstance();