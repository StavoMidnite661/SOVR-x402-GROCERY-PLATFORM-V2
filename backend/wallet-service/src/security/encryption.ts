/**
 * Security and encryption utilities for wallet management
 */

import CryptoJS from 'crypto-js';
import argon2 from 'argon2';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { promisify } from 'util';

const randomBytes = promisify(crypto.randomBytes);
const scrypt = promisify(crypto.scrypt);

export interface EncryptionConfig {
  algorithm: string;
  keyDerivationIterations: number;
  saltLength: number;
  ivLength: number;
  tagLength: number;
}

export interface EncryptedData {
  ciphertext: string;
  iv: string;
  salt: string;
  tag?: string;
  algorithm: string;
  keyDerivationIterations: number;
  timestamp: Date;
}

export interface KeyDerivationOptions {
  iterations?: number;
  salt?: string;
  keyLength?: number;
  memoryCost?: number;
  timeCost?: number;
  parallelism?: number;
}

export class SecurityManager {
  private static instance: SecurityManager;
  private readonly config: EncryptionConfig;

  private constructor() {
    this.config = {
      algorithm: process.env.ENCRYPTION_ALGORITHM || 'aes-256-gcm',
      keyDerivationIterations: parseInt(process.env.KEY_DERIVATION_ITERATIONS || '100000'),
      saltLength: 32,
      ivLength: 16,
      tagLength: 16
    };
  }

  public static getInstance(): SecurityManager {
    if (!SecurityManager.instance) {
      SecurityManager.instance = new SecurityManager();
    }
    return SecurityManager.instance;
  }

  /**
   * Generate cryptographically secure random bytes
   */
  public async generateRandomBytes(length: number): Promise<string> {
    const buffer = await randomBytes(length);
    return buffer.toString('hex');
  }

  /**
   * Generate secure salt for key derivation
   */
  public generateSalt(length: number = 32): string {
    return crypto.randomBytes(length).toString('hex');
  }

  /**
   * Derive key from password using Argon2
   */
  public async deriveKeyWithArgon2(
    password: string,
    options: KeyDerivationOptions = {}
  ): Promise<{ key: string; salt: string }> {
    const {
      iterations = this.config.keyDerivationIterations,
      salt = this.generateSalt(),
      memoryCost = 65536,
      timeCost = 3,
      parallelism = 1,
      keyLength = 32
    } = options;

    const key = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost,
      timeCost,
      parallelism,
      salt: Buffer.from(salt, 'hex'),
      length: keyLength
    });

    return {
      key,
      salt
    };
  }

  /**
   * Derive key using scrypt
   */
  public async deriveKeyWithScrypt(
    password: string,
    salt?: string,
    options: { N?: number; r?: number; p?: number; keyLength?: number } = {}
  ): Promise<{ key: string; salt: string }> {
    const {
      N = 16384,
      r = 8,
      p = 1,
      keyLength = 32
    } = options;

    const actualSalt = salt || this.generateSalt();
    const derivedKey = await scrypt(password, actualSalt, keyLength, { N, r, p });

    return {
      key: derivedKey.toString('hex'),
      salt: actualSalt
    };
  }

  /**
   * Encrypt data using AES-256-GCM
   */
  public async encrypt(
    data: string,
    password: string,
    options: KeyDerivationOptions = {}
  ): Promise<EncryptedData> {
    try {
      const { key, salt } = await this.deriveKeyWithArgon2(password, options);
      const iv = crypto.randomBytes(this.config.ivLength);
      
      const cipher = crypto.createCipher(this.config.algorithm, Buffer.from(key, 'hex'));
      cipher.setAAD(Buffer.from('wallet-management-service', 'utf8'));
      
      let encrypted = cipher.update(data, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      
      const tag = cipher.getAuthTag();

      return {
        ciphertext: encrypted,
        iv: iv.toString('hex'),
        salt,
        tag: tag.toString('hex'),
        algorithm: this.config.algorithm,
        keyDerivationIterations: options.iterations || this.config.keyDerivationIterations,
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Encryption failed: ${error.message}`);
    }
  }

  /**
   * Decrypt data using AES-256-GCM
   */
  public async decrypt(
    encryptedData: EncryptedData,
    password: string
  ): Promise<string> {
    try {
      const { key } = await this.deriveKeyWithArgon2(password, {
        salt: encryptedData.salt,
        iterations: encryptedData.keyDerivationIterations
      });

      const decipher = crypto.createDecipher(encryptedData.algorithm, Buffer.from(key, 'hex'));
      decipher.setAAD(Buffer.from('wallet-management-service', 'utf8'));
      decipher.setAuthTag(Buffer.from(encryptedData.tag!, 'hex'));

      let decrypted = decipher.update(encryptedData.ciphertext, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      return decrypted;
    } catch (error) {
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  /**
   * Hash password using bcrypt
   */
  public async hashPassword(password: string, rounds?: number): Promise<string> {
    const saltRounds = rounds || parseInt(process.env.BCRYPT_ROUNDS || '12');
    return bcrypt.hash(password, saltRounds);
  }

  /**
   * Verify password against hash
   */
  public async verifyPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  /**
   * Generate HMAC signature
   */
  public generateHMAC(data: string, secret: string): string {
    return crypto
      .createHmac('sha256', secret)
      .update(data)
      .digest('hex');
  }

  /**
   * Verify HMAC signature
   */
  public verifyHMAC(data: string, signature: string, secret: string): boolean {
    const expectedSignature = this.generateHMAC(data, secret);
    return crypto.timingSafeEqual(
      Buffer.from(signature, 'hex'),
      Buffer.from(expectedSignature, 'hex')
    );
  }

  /**
   * Generate digital signature using ECDSA
   */
  public async generateECDSASignature(
    data: string,
    privateKey: string
  ): Promise<{ signature: string; publicKey: string }> {
    try {
      const sign = crypto.createSign('SHA256');
      sign.update(data);
      sign.end();

      const signature = sign.sign(privateKey, 'hex');
      
      // For demonstration - in real implementation, derive public key from private key
      const publicKey = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'pem' });

      return {
        signature,
        publicKey: publicKey.toString('hex')
      };
    } catch (error) {
      throw new Error(`ECDSA signature generation failed: ${error.message}`);
    }
  }

  /**
   * Verify digital signature
   */
  public async verifyECDSASignature(
    data: string,
    signature: string,
    publicKey: string
  ): Promise<boolean> {
    try {
      const verify = crypto.createVerify('SHA256');
      verify.update(data);
      verify.end();

      return verify.verify(publicKey, signature, 'hex');
    } catch (error) {
      return false;
    }
  }

  /**
   * Generate key pair for asymmetric encryption
   */
  public generateKeyPair(algorithm: 'rsa' | 'ec' = 'ec'): {
    publicKey: string;
    privateKey: string;
  } {
    if (algorithm === 'rsa') {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
      });

      return {
        publicKey: publicKey.toString(),
        privateKey: privateKey.toString()
      };
    } else {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
        namedCurve: 'secp256k1',
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
      });

      return {
        publicKey: publicKey.toString(),
        privateKey: privateKey.toString()
      };
    }
  }

  /**
   * Secure memory comparison to prevent timing attacks
   */
  public secureCompare(a: string, b: string): boolean {
    const bufferA = Buffer.from(a);
    const bufferB = Buffer.from(b);

    if (bufferA.length !== bufferB.length) {
      return false;
    }

    return crypto.timingSafeEqual(bufferA, bufferB);
  }

  /**
   * Generate secure token for various purposes
   */
  public generateSecureToken(length: number = 32): string {
    return crypto.randomBytes(length).toString('hex');
  }

  /**
   * Validate password strength
   */
  public validatePasswordStrength(password: string): {
    isValid: boolean;
    score: number;
    feedback: string[];
  } {
    const feedback: string[] = [];
    let score = 0;

    if (password.length < 8) {
      feedback.push('Password must be at least 8 characters long');
    } else {
      score += 1;
    }

    if (!/[a-z]/.test(password)) {
      feedback.push('Password must contain at least one lowercase letter');
    } else {
      score += 1;
    }

    if (!/[A-Z]/.test(password)) {
      feedback.push('Password must contain at least one uppercase letter');
    } else {
      score += 1;
    }

    if (!/\d/.test(password)) {
      feedback.push('Password must contain at least one number');
    } else {
      score += 1;
    }

    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>?]/.test(password)) {
      feedback.push('Password must contain at least one special character');
    } else {
      score += 1;
    }

    if (password.length >= 12) {
      score += 1;
    }

    if (password.length >= 16) {
      score += 1;
    }

    return {
      isValid: feedback.length === 0,
      score,
      feedback
    };
  }
}

export const securityManager = SecurityManager.getInstance();