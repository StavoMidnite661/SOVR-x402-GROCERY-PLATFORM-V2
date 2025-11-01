import {
  createCipheriv,
  createDecipheriv,
  createSign,
  createVerify,
  createHash,
  randomBytes,
  generateKeyPairSync,
  publicEncrypt,
  privateDecrypt
} from 'crypto';

import {
  EncryptionRequest,
  EncryptionResponse,
  DecryptionRequest,
  SignRequest,
  SignResponse,
  VerifyRequest,
  VerifyResponse,
  KeyMetadata,
  EnvelopeEncryptionData
} from '../../types';

export interface CryptoConfig {
  symmetricAlgorithm: string;
  asymmetricAlgorithm: string;
  hashAlgorithm: string;
  keyLength: number;
  ivLength: number;
  tagLength: number;
  padding: number;
}

export interface DigitalSignature {
  data: Buffer;
  signature: Buffer;
  algorithm: string;
  keyId: string;
  timestamp: Date;
}

/**
 * Cryptographic Service Provider
 */
export class CryptoService {
  private config: CryptoConfig;
  private keyStore: Map<string, Buffer> = new Map();

  constructor(config: CryptoConfig) {
    this.config = config;
  }

  /**
   * Store a key in the key store
   */
  storeKey(keyId: string, keyMaterial: Buffer): void {
    this.keyStore.set(keyId, keyMaterial);
  }

  /**
   * Get a key from the key store
   */
  getKey(keyId: string): Buffer | undefined {
    return this.keyStore.get(keyId);
  }

  /**
   * Encrypt data using symmetric encryption
   */
  async encrypt(
    data: Buffer | string,
    keyId: string,
    algorithm?: string
  ): Promise<Buffer> {
    const key = this.getKey(keyId);
    if (!key) {
      throw new Error(`Key ${keyId} not found`);
    }

    const algo = algorithm || this.config.symmetricAlgorithm;
    const iv = randomBytes(this.config.ivLength);

    try {
      if (algo.includes('GCM') || algo.includes('AES')) {
        const cipher = createCipheriv(algo, key, iv);
        const encrypted = Buffer.concat([
          cipher.update(data),
          cipher.final()
        ]);
        const authTag = cipher.getAuthTag();

        // Return [encrypted][authTag][iv]
        return Buffer.concat([encrypted, authTag, iv]);
      } else {
        // Fallback for other algorithms
        const cipher = createCipheriv(algo, key, iv);
        const encrypted = Buffer.concat([
          cipher.update(data),
          cipher.final()
        ]);
        return Buffer.concat([encrypted, iv]);
      }
    } catch (error) {
      throw new Error(`Encryption failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Decrypt data using symmetric encryption
   */
  async decrypt(
    encryptedData: Buffer,
    keyId: string,
    algorithm?: string
  ): Promise<Buffer> {
    const key = this.getKey(keyId);
    if (!key) {
      throw new Error(`Key ${keyId} not found`);
    }

    const algo = algorithm || this.config.symmetricAlgorithm;

    try {
      if (algo.includes('GCM')) {
        // Extract auth tag and IV (assuming they were appended)
        const authTag = encryptedData.slice(-this.config.tagLength);
        const iv = encryptedData.slice(-this.config.ivLength - this.config.tagLength, -this.config.tagLength);
        const ciphertext = encryptedData.slice(0, -this.config.ivLength - this.config.tagLength);

        const decipher = createDecipheriv(algo, key, iv);
        decipher.setAuthTag(authTag);

        return Buffer.concat([
          decipher.update(ciphertext),
          decipher.final()
        ]);
      } else {
        // Extract IV from the end
        const iv = encryptedData.slice(-this.config.ivLength);
        const ciphertext = encryptedData.slice(0, -this.config.ivLength);

        const decipher = createDecipheriv(algo, key, iv);

        return Buffer.concat([
          decipher.update(ciphertext),
          decipher.final()
        ]);
      }
    } catch (error) {
      throw new Error(`Decryption failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Sign data using asymmetric encryption
   */
  async sign(
    data: Buffer | string,
    keyId: string,
    algorithm?: string
  ): Promise<DigitalSignature> {
    const key = this.getKey(keyId);
    if (!key) {
      throw new Error(`Private key ${keyId} not found`);
    }

    const algo = algorithm || this.config.asymmetricAlgorithm;
    const signer = createSign(algo.includes('RSA') ? 'RSA-SHA256' : 'SHA256');

    try {
      signer.update(data);
      const signature = signer.sign({
        key: key,
        padding: this.config.padding,
        passphrase: ''
      });

      return {
        data: Buffer.isBuffer(data) ? data : Buffer.from(data),
        signature,
        algorithm: algo,
        keyId,
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Signing failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Verify digital signature
   */
  async verify(signature: DigitalSignature, publicKeyId: string): Promise<boolean> {
    const publicKey = this.getKey(publicKeyId);
    if (!publicKey) {
      throw new Error(`Public key ${publicKeyId} not found`);
    }

    const algo = signature.algorithm.includes('RSA') ? 'RSA-SHA256' : 'SHA256';
    const verifier = createVerify(algo);

    try {
      verifier.update(signature.data);
      return verifier.verify({
        key: publicKey,
        padding: this.config.padding,
        passphrase: ''
      }, signature.signature);
    } catch (error) {
      throw new Error(`Verification failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Encrypt data using public key (RSA-OAEP)
   */
  async encryptWithPublicKey(
    data: Buffer | string,
    publicKeyId: string
  ): Promise<Buffer> {
    const publicKey = this.getKey(publicKeyId);
    if (!publicKey) {
      throw new Error(`Public key ${publicKeyId} not found`);
    }

    try {
      return publicEncrypt(
        {
          key: publicKey,
          padding: this.config.padding,
          oaepHash: 'sha256'
        },
        Buffer.isBuffer(data) ? data : Buffer.from(data)
      );
    } catch (error) {
      throw new Error(`Public key encryption failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Decrypt data using private key (RSA-OAEP)
   */
  async decryptWithPrivateKey(
    encryptedData: Buffer,
    privateKeyId: string
  ): Promise<Buffer> {
    const privateKey = this.getKey(privateKeyId);
    if (!privateKey) {
      throw new Error(`Private key ${privateKeyId} not found`);
    }

    try {
      return privateDecrypt(
        {
          key: privateKey,
          padding: this.config.padding,
          oaepHash: 'sha256'
        },
        encryptedData
      );
    } catch (error) {
      throw new Error(`Private key decryption failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Generate a symmetric key
   */
  generateSymmetricKey(length?: number): Buffer {
    const keyLength = length || this.config.keyLength;
    return randomBytes(keyLength / 8);
  }

  /**
   * Generate an RSA key pair
   */
  generateRSAKeyPair(keySize: number = 2048): { publicKey: string; privateKey: string; keyId: string } {
    const keyId = `rsa-${randomBytes(8).toString('hex')}`;
    const { publicKey, privateKey } = generateKeyPairSync('rsa', {
      modulusLength: keySize,
      publicKeyEncoding: {
        type: 'spki',
        format: 'pem'
      },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem'
      }
    });

    return { publicKey, privateKey, keyId };
  }

  /**
   * Generate an ECDSA key pair
   */
  generateECDSAKeyPair(curve: string = 'secp256k1'): { publicKey: string; privateKey: string; keyId: string } {
    const keyId = `ecdsa-${randomBytes(8).toString('hex')}`;
    const { publicKey, privateKey } = generateKeyPairSync('ec', {
      namedCurve: curve,
      publicKeyEncoding: {
        type: 'spki',
        format: 'pem'
      },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem'
      }
    });

    return { publicKey, privateKey, keyId };
  }

  /**
   * Create HMAC
   */
  createHMAC(data: Buffer | string, keyId: string): Buffer {
    const key = this.getKey(keyId);
    if (!key) {
      throw new Error(`HMAC key ${keyId} not found`);
    }

    const { createHmac } = require('crypto');
    const hmac = createHmac('sha256', key);
    hmac.update(data);
    return hmac.digest();
  }

  /**
   * Verify HMAC
   */
  verifyHMAC(data: Buffer | string, hmac: Buffer, keyId: string): boolean {
    const expectedHmac = this.createHMAC(data, keyId);
    return hmac.equals(expectedHmac);
  }

  /**
   * Create a hash of data
   */
  createHash(data: Buffer | string, algorithm?: string): Buffer {
    const algo = algorithm || this.config.hashAlgorithm;
    const hash = createHash(algo);
    hash.update(data);
    return hash.digest();
  }

  /**
   * Create a file hash for integrity verification
   */
  createFileHash(filePath: string, algorithm?: string): Promise<string> {
    const { createHash } = require('crypto');
    const fs = require('fs');
    
    return new Promise((resolve, reject) => {
      const algo = algorithm || this.config.hashAlgorithm;
      const hash = createHash(algo);
      const stream = fs.createReadStream(filePath);

      stream.on('data', (data: Buffer) => hash.update(data));
      stream.on('end', () => resolve(hash.digest('hex')));
      stream.on('error', (error: Error) => reject(error));
    });
  }

  /**
   * Generate a salt
   */
  generateSalt(length: number = 32): Buffer {
    return randomBytes(length);
  }

  /**
   * Generate random bytes
   */
  generateRandom(length: number = 32): Buffer {
    return randomBytes(length);
  }

  /**
   * Create a digital envelope for secure key exchange
   */
  createDigitalEnvelope(
    plaintext: Buffer,
    recipientPublicKeyId: string,
    senderPrivateKeyId: string
  ): Promise<{
    encryptedKey: Buffer;
    encryptedData: Buffer;
    iv: Buffer;
    signature: DigitalSignature;
  }> {
    return new Promise(async (resolve, reject) => {
      try {
        // Generate a random symmetric key
        const symmetricKey = this.generateSymmetricKey();

        // Encrypt the data with the symmetric key
        const iv = randomBytes(this.config.ivLength);
        const cipher = createCipheriv(this.config.symmetricAlgorithm, symmetricKey, iv);
        const encryptedData = Buffer.concat([
          cipher.update(plaintext),
          cipher.final()
        ]);
        const authTag = cipher.getAuthTag();

        // Encrypt the symmetric key with the recipient's public key
        const encryptedKey = await this.encryptWithPublicKey(symmetricKey, recipientPublicKeyId);

        // Sign the envelope
        const envelopeData = Buffer.concat([encryptedKey, encryptedData, iv, authTag]);
        const signature = await this.sign(envelopeData, senderPrivateKeyId);

        resolve({
          encryptedKey,
          encryptedData,
          iv,
          signature
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Open a digital envelope
   */
  openDigitalEnvelope(
    envelope: {
      encryptedKey: Buffer;
      encryptedData: Buffer;
      iv: Buffer;
      signature: DigitalSignature;
    },
    recipientPrivateKeyId: string,
    senderPublicKeyId: string
  ): Promise<Buffer> {
    return new Promise(async (resolve, reject) => {
      try {
        // Verify the signature
        const isValid = await this.verify(envelope.signature, senderPublicKeyId);
        if (!isValid) {
          throw new Error('Invalid signature');
        }

        // Decrypt the symmetric key
        const symmetricKey = await this.decryptWithPrivateKey(envelope.encryptedKey, recipientPrivateKeyId);

        // Decrypt the data
        const authTag = Buffer.concat([
          this.createHash(envelope.encryptedData, 'md5').subarray(0, this.config.tagLength)
        ]);
        const decipher = createDecipheriv(this.config.symmetricAlgorithm, symmetricKey, envelope.iv);
        decipher.setAuthTag(authTag);

        const plaintext = Buffer.concat([
          decipher.update(envelope.encryptedData),
          decipher.final()
        ]);

        resolve(plaintext);
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Create a key wrapping key
   */
  createKeyWrappingKey(
    keyId: string,
    purpose: 'encrypt' | 'decrypt' | 'sign' | 'verify' = 'encrypt'
  ): void {
    const key = this.generateSymmetricKey();
    this.storeKey(`${keyId}-wrapping-${purpose}`, key);
  }

  /**
   * Wrap a key for storage
   */
  wrapKey(keyId: string, wrappingKeyId: string): Promise<Buffer> {
    return new Promise(async (resolve, reject) => {
      try {
        const key = this.getKey(keyId);
        if (!key) {
          throw new Error(`Key ${keyId} not found`);
        }

        const wrappedKey = await this.encrypt(key, wrappingKeyId);
        resolve(wrappedKey);
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Unwrap a key from storage
   */
  unwrapKey(wrappedKey: Buffer, wrappingKeyId: string, newKeyId: string): Promise<void> {
    return new Promise(async (resolve, reject) => {
      try {
        const unwrappedKey = await this.decrypt(wrappedKey, wrappingKeyId);
        this.storeKey(newKeyId, unwrappedKey);
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Generate a one-time password
   */
  generateOTP(length: number = 6): string {
    const otp = randomBytes(length);
    let result = '';
    for (let i = 0; i < length; i++) {
      result += (otp[i] % 10).toString();
    }
    return result;
  }

  /**
   * Generate a time-based one-time password
   */
  generateTOTP(secretKeyId: string, timeStep: number = 30, digits: number = 6): string {
    const secret = this.getKey(secretKeyId);
    if (!secret) {
      throw new Error(`TOTP secret key ${secretKeyId} not found`);
    }

    const time = Math.floor(Date.now() / 1000 / timeStep);
    const timeBuffer = Buffer.alloc(8);
    timeBuffer.writeUInt32BE(time, 4);

    // Use HMAC for TOTP
    const { createHmac } = require('crypto');
    const hmac = createHmac('sha1', secret);
    hmac.update(timeBuffer);

    const hash = hmac.digest();
    const offset = hash[hash.length - 1] & 0xf;
    const binCode = ((hash[offset] & 0x7f) << 24) |
                    ((hash[offset + 1] & 0xff) << 16) |
                    ((hash[offset + 2] & 0xff) << 8) |
                    (hash[offset + 3] & 0xff);

    const mod = 10 ** digits;
    const otp = (binCode % mod).toString().padStart(digits, '0');

    return otp;
  }

  /**
   * Verify a time-based one-time password
   */
  verifyTOTP(token: string, secretKeyId: string, timeStep: number = 30, digits: number = 6): boolean {
    try {
      const currentTOTP = this.generateTOTP(secretKeyId, timeStep, digits);
      const previousTOTP = this.generateTOTP(secretKeyId, timeStep, digits, Date.now() - timeStep * 1000);
      const nextTOTP = this.generateTOTP(secretKeyId, timeStep, digits, Date.now() + timeStep * 1000);

      return token === currentTOTP || token === previousTOTP || token === nextTOTP;
    } catch (error) {
      return false;
    }
  }
}
