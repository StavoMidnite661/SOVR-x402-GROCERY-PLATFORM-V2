import { randomBytes, createHash, createHmac } from 'crypto';
import { Base32 } from 'js-base32';

/**
 * Data tokenization and de-tokenization service
 * Replaces sensitive data with non-sensitive tokens for safe storage and processing
 */
export class TokenizationService {
  private tokenVault: TokenVault;
  private tokenGenerator: TokenGenerator;
  private validationRules: Map<string, ValidationRule> = new Map();

  constructor(masterKey: string, storage?: TokenStorage) {
    this.tokenVault = new TokenVault(masterKey, storage);
    this.tokenGenerator = new TokenGenerator(masterKey);
    this.initializeDefaultValidationRules();
  }

  /**
   * Tokenizes sensitive data
   */
  async tokenize(value: any, tokenType: TokenType, metadata?: TokenMetadata): Promise<TokenizedData> {
    try {
      // Validate input
      this.validateTokenizationInput(value, tokenType);

      // Generate token
      const token = this.tokenGenerator.generateToken(tokenType, metadata);

      // Store original data in secure vault
      const tokenId = await this.tokenVault.storeTokenData({
        token: token.value,
        originalData: value,
        tokenType,
        metadata,
        createdAt: new Date(),
        expiration: metadata?.expiration,
        allowedOperations: metadata?.allowedOperations || ['read']
      });

      // Update token with ID
      token.id = tokenId;
      token.metadata = {
        ...metadata,
        tokenizedAt: new Date(),
        tokenVersion: '1.0'
      };

      return {
        token: token.value,
        tokenId,
        tokenType,
        metadata: token.metadata,
        expirable: !!metadata?.expiration,
        vaultSecured: true
      };
    } catch (error) {
      throw new Error(`Tokenization failed: ${error}`);
    }
  }

  /**
   * De-tokenizes a token back to original data
   */
  async detokenize(token: string, operation?: string): Promise<DetokenizedData> {
    try {
      // Lookup token in vault
      const tokenData = await this.tokenVault.retrieveTokenData(token);
      
      if (!tokenData) {
        throw new Error('Token not found in vault');
      }

      // Check if token has expired
      if (tokenData.expiration && new Date() > tokenData.expiration) {
        throw new Error('Token has expired');
      }

      // Validate operation permissions
      if (operation && !tokenData.allowedOperations.includes(operation)) {
        throw new Error(`Operation '${operation}' not allowed for this token`);
      }

      // Validate token usage
      await this.validateTokenUsage(tokenData, operation);

      // Increment usage count
      await this.tokenVault.incrementUsageCount(token);

      return {
        originalData: tokenData.originalData,
        tokenType: tokenData.tokenType,
        usageCount: tokenData.usageCount + 1,
        lastUsed: new Date(),
        metadata: tokenData.metadata
      };
    } catch (error) {
      throw new Error(`De-tokenization failed: ${error}`);
    }
  }

  /**
   * Batch tokenization for multiple values
   */
  async batchTokenize(
    values: any[], 
    tokenType: TokenType, 
    metadata?: TokenMetadata
  ): Promise<BatchTokenizedResult> {
    const results = {
      successful: [] as TokenizedData[],
      failed: [] as { value: any; error: string }[],
      totalProcessed: values.length
    };

    for (const value of values) {
      try {
        const tokenized = await this.tokenize(value, tokenType, metadata);
        results.successful.push(tokenized);
      } catch (error) {
        results.failed.push({ value, error: error.message });
      }
    }

    return results;
  }

  /**
   * Batch de-tokenization for multiple tokens
   */
  async batchDetokenize(
    tokens: string[], 
    operation?: string
  ): Promise<BatchDetokenizedResult> {
    const results = {
      successful: [] as DetokenizedData[],
      failed: [] as { token: string; error: string }[],
      totalProcessed: tokens.length
    };

    for (const token of tokens) {
      try {
        const detokenized = await this.detokenize(token, operation);
        results.successful.push(detokenized);
      } catch (error) {
        results.failed.push({ token, error: error.message });
      }
    }

    return results;
  }

  /**
   * Creates a tokenized reference for database use
   */
  async createTokenReference(
    value: any, 
    referenceType: ReferenceType,
    metadata?: TokenMetadata
  ): Promise<TokenReference> {
    const tokenized = await this.tokenize(value, 'reference', metadata);
    
    return {
      reference: tokenized.token,
      referenceId: tokenized.tokenId,
      referenceType,
      metadata: tokenized.metadata,
      createdAt: new Date(),
      secure: true
    };
  }

  /**
   * Retrieves original data from token reference
   */
  async getFromReference(
    reference: string, 
    operation?: string
  ): Promise<DetokenizedData> {
    return this.detokenize(reference, operation);
  }

  /**
   * Regenerates a token (replaces with new token, keeps original data)
   */
  async regenerateToken(tokenId: string, metadata?: TokenMetadata): Promise<TokenizedData> {
    const tokenData = await this.tokenVault.getTokenDataById(tokenId);
    if (!tokenData) {
      throw new Error('Token not found');
    }

    // Generate new token
    const newToken = this.tokenGenerator.generateToken(tokenData.tokenType, metadata);

    // Update vault entry
    await this.tokenVault.updateTokenId(tokenData.token, newToken.value);

    return {
      token: newToken.value,
      tokenId,
      tokenType: tokenData.tokenType,
      metadata: {
        ...metadata,
        regeneratedAt: new Date(),
        previousTokenVersion: tokenData.metadata?.tokenVersion || '1.0'
      },
      expirable: !!tokenData.expiration,
      vaultSecured: true
    };
  }

  /**
   * Invalidates a token
   */
  async invalidateToken(token: string): Promise<void> {
    await this.tokenVault.invalidateToken(token);
  }

  /**
   * Cleans up expired tokens
   */
  async cleanupExpiredTokens(): Promise<number> {
    return this.tokenVault.cleanupExpiredTokens();
  }

  /**
   * Gets token analytics
   */
  async getTokenAnalytics(): Promise<TokenAnalytics> {
    return this.tokenVault.getAnalytics();
  }

  /**
   * Validates tokenization input
   */
  private validateTokenizationInput(value: any, tokenType: TokenType): void {
    const rule = this.validationRules.get(tokenType);
    if (!rule) {
      throw new Error(`No validation rule found for token type: ${tokenType}`);
    }

    if (!rule.validate(value)) {
      throw new Error(`Validation failed for token type: ${tokenType}`);
    }
  }

  /**
   * Validates token usage patterns
   */
  private async validateTokenUsage(tokenData: TokenData, operation?: string): Promise<void> {
    // Check usage limits
    if (tokenData.maxUsage && tokenData.usageCount >= tokenData.maxUsage) {
      throw new Error('Token usage limit exceeded');
    }

    // Check for suspicious patterns
    if (operation === 'detokenize' && tokenData.usageCount > 1000) {
      console.warn('Token has high usage count, checking for anomalies');
    }

    // Check recent usage frequency
    const recentUsage = await this.tokenVault.getRecentUsageCount(tokenData.token, 3600000); // 1 hour
    if (recentUsage > 100) {
      throw new Error('Token usage rate limit exceeded');
    }
  }

  /**
   * Initializes default validation rules
   */
  private initializeDefaultValidationRules(): void {
    // Credit Card validation
    this.validationRules.set('credit_card', {
      name: 'credit_card',
      validate: (value: any) => {
        if (typeof value !== 'string') return false;
        const digits = value.replace(/\D/g, '');
        return digits.length >= 13 && digits.length <= 19;
      },
      maskFormat: (value: string) => {
        return value.replace(/(\d{4})(?=\d{4})/g, '****');
      }
    });

    // SSN validation
    this.validationRules.set('ssn', {
      name: 'ssn',
      validate: (value: any) => {
        if (typeof value !== 'string') return false;
        const ssnPattern = /^\d{3}-\d{2}-\d{4}$|^\d{9}$/;
        return ssnPattern.test(value);
      },
      maskFormat: (value: string) => {
        return value.replace(/(\d{3})(\d{2})(\d{4})/, '$1-**-$4');
      }
    });

    // Email validation
    this.validationRules.set('email', {
      name: 'email',
      validate: (value: any) => {
        if (typeof value !== 'string') return false;
        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailPattern.test(value);
      },
      maskFormat: (value: string) => {
        const [username, domain] = value.split('@');
        return `${username.substring(0, 2)}***@${domain}`;
      }
    });

    // Phone validation
    this.validationRules.set('phone', {
      name: 'phone',
      validate: (value: any) => {
        if (typeof value !== 'string') return false;
        const digits = value.replace(/\D/g, '');
        return digits.length === 10 || digits.length === 11;
      },
      maskFormat: (value: string) => {
        return value.replace(/(\d{3})(\d{3})(\d{4})/, '($1) ***-$3');
      }
    });

    // General reference validation
    this.validationRules.set('reference', {
      name: 'reference',
      validate: (value: any) => {
        return value !== null && value !== undefined;
      },
      maskFormat: (value: any) => {
        return typeof value === 'string' ? value.substring(0, 8) + '...' : '[object]';
      }
    });
  }
}

/**
 * Secure token vault for storing original data
 */
class TokenVault {
  private masterKey: string;
  private storage: TokenStorage;
  private index: Map<string, TokenData> = new Map();

  constructor(masterKey: string, storage?: TokenStorage) {
    this.masterKey = masterKey;
    this.storage = storage || new InMemoryTokenStorage();
  }

  async storeTokenData(tokenData: TokenData): Promise<string> {
    const tokenId = this.generateTokenId(tokenData.token);
    
    const storedData = {
      ...tokenData,
      id: tokenId,
      usageCount: 0
    };

    this.index.set(tokenData.token, storedData);
    await this.storage.store(tokenId, storedData);

    return tokenId;
  }

  async retrieveTokenData(token: string): Promise<TokenData | null> {
    // Check in-memory index first
    let tokenData = this.index.get(token);
    
    if (tokenData) {
      return tokenData;
    }

    // Load from storage if not in index
    const tokenId = this.generateTokenId(token);
    tokenData = await this.storage.retrieve(tokenId);
    
    if (tokenData) {
      this.index.set(token, tokenData);
    }

    return tokenData;
  }

  async getTokenDataById(tokenId: string): Promise<TokenData | null> {
    // Search through index
    for (const [token, data] of this.index.entries()) {
      if (data.id === tokenId) {
        return data;
      }
    }

    // Load from storage
    const tokenData = await this.storage.retrieve(tokenId);
    if (tokenData) {
      this.index.set(tokenData.token, tokenData);
    }

    return tokenData;
  }

  async incrementUsageCount(token: string): Promise<void> {
    const tokenData = await this.retrieveTokenData(token);
    if (tokenData) {
      tokenData.usageCount++;
      this.index.set(token, tokenData);
      await this.storage.update(tokenData.id, tokenData);
    }
  }

  async updateTokenId(oldToken: string, newToken: string): Promise<void> {
    const tokenData = await this.retrieveTokenData(oldToken);
    if (tokenData) {
      // Remove old entry
      this.index.delete(oldToken);
      
      // Update token and add new entry
      tokenData.token = newToken;
      this.index.set(newToken, tokenData);
      await this.storage.update(tokenData.id, tokenData);
    }
  }

  async invalidateToken(token: string): Promise<void> {
    this.index.delete(token);
    const tokenId = this.generateTokenId(token);
    await this.storage.delete(tokenId);
  }

  async cleanupExpiredTokens(): Promise<number> {
    let cleaned = 0;
    const now = new Date();

    for (const [token, tokenData] of this.index.entries()) {
      if (tokenData.expiration && now > tokenData.expiration) {
        await this.invalidateToken(token);
        cleaned++;
      }
    }

    return cleaned;
  }

  async getRecentUsageCount(token: string, timeWindow: number): Promise<number> {
    const tokenData = await this.retrieveTokenData(token);
    if (!tokenData) return 0;

    // This would need more sophisticated tracking in a real implementation
    return tokenData.usageCount;
  }

  async getAnalytics(): Promise<TokenAnalytics> {
    const now = new Date();
    const activeTokens = Array.from(this.index.values()).filter(
      token => !tokenData.expiration || now <= tokenData.expiration
    );

    return {
      totalTokens: this.index.size,
      activeTokens: activeTokens.length,
      expiredTokens: this.index.size - activeTokens.length,
      totalUsage: Array.from(this.index.values()).reduce((sum, token) => sum + tokenData.usageCount, 0),
      averageUsage: Array.from(this.index.values()).reduce((sum, token) => sum + tokenData.usageCount, 0) / this.index.size,
      tokenTypes: this.getTokenTypeDistribution(),
      lastActivity: new Date()
    };
  }

  private generateTokenId(token: string): string {
    return createHash('sha256').update(token + this.masterKey).digest('hex');
  }

  private getTokenTypeDistribution(): Record<string, number> {
    const distribution: Record<string, number> = {};
    
    for (const tokenData of this.index.values()) {
      const type = tokenData.tokenType;
      distribution[type] = (distribution[type] || 0) + 1;
    }

    return distribution;
  }
}

/**
 * Cryptographically secure token generator
 */
class TokenGenerator {
  private masterKey: string;
  private counter = 0;

  constructor(masterKey: string) {
    this.masterKey = masterKey;
  }

  generateToken(tokenType: TokenType, metadata?: TokenMetadata): GeneratedToken {
    const timestamp = Date.now();
    const randomComponent = randomBytes(16).toString('base64url');
    const counterComponent = (++this.counter).toString(36);
    
    // Generate format-specific token
    let tokenValue: string;
    let format: TokenFormat;

    switch (metadata?.format || 'base32') {
      case 'base32':
        format = 'base32';
        tokenValue = this.generateBase32Token(tokenType, randomComponent, counterComponent);
        break;
      
      case 'base64':
        format = 'base64';
        tokenValue = this.generateBase64Token(tokenType, randomComponent, counterComponent);
        break;
      
      case 'hex':
        format = 'hex';
        tokenValue = this.generateHexToken(tokenType, randomComponent, counterComponent);
        break;
      
      case 'uuid':
        format = 'uuid';
        tokenValue = this.generateUUIDToken(randomComponent);
        break;
      
      default:
        format = 'base32';
        tokenValue = this.generateBase32Token(tokenType, randomComponent, counterComponent);
    }

    return {
      value: tokenValue,
      format,
      generatedAt: new Date(),
      cryptographicStrength: this.calculateStrength(tokenType)
    };
  }

  private generateBase32Token(tokenType: string, random: string, counter: string): string {
    const prefix = this.getTokenPrefix(tokenType);
    const base32 = new Base32();
    
    const combined = base32.encode(
      Buffer.from(random + counter + this.masterKey.substring(0, 8))
    );
    
    return `${prefix}-${combined}`.substring(0, 32); // Limit length
  }

  private generateBase64Token(tokenType: string, random: string, counter: string): string {
    const prefix = this.getTokenPrefix(tokenType);
    const combined = Buffer.from(random + counter + this.masterKey.substring(0, 8))
      .toString('base64')
      .replace(/[^a-zA-Z0-9]/g, ''); // Remove special chars
    
    return `${prefix}-${combined}`.substring(0, 32);
  }

  private generateHexToken(tokenType: string, random: string, counter: string): string {
    const prefix = this.getTokenPrefix(tokenType);
    const combined = createHash('sha256')
      .update(random + counter + this.masterKey)
      .digest('hex');
    
    return `${prefix}-${combined}`.substring(0, 32);
  }

  private generateUUIDToken(random: string): string {
    const uuid = require('crypto').randomUUID();
    return uuid.replace(/-/g, '');
  }

  private getTokenPrefix(tokenType: string): string {
    const prefixes: Record<string, string> = {
      credit_card: 'cc',
      ssn: 'ss',
      email: 'em',
      phone: 'ph',
      reference: 'rf',
      general: 'gn'
    };
    
    return prefixes[tokenType] || 'tk';
  }

  private calculateStrength(tokenType: string): SecurityLevel {
    // Higher security for sensitive data types
    const strengthMap: Record<string, SecurityLevel> = {
      credit_card: 'high',
      ssn: 'high',
      email: 'medium',
      phone: 'medium',
      reference: 'medium',
      general: 'low'
    };
    
    return strengthMap[tokenType] || 'medium';
  }
}

/**
 * In-memory storage implementation (for development/testing)
 */
class InMemoryTokenStorage implements TokenStorage {
  private storage = new Map<string, TokenData>();

  async store(id: string, data: TokenData): Promise<void> {
    this.storage.set(id, data);
  }

  async retrieve(id: string): Promise<TokenData | null> {
    return this.storage.get(id) || null;
  }

  async update(id: string, data: TokenData): Promise<void> {
    this.storage.set(id, data);
  }

  async delete(id: string): Promise<void> {
    this.storage.delete(id);
  }
}

// Types and interfaces
export type TokenType = 'credit_card' | 'ssn' | 'email' | 'phone' | 'reference' | 'general';
export type TokenFormat = 'base32' | 'base64' | 'hex' | 'uuid';
export type SecurityLevel = 'low' | 'medium' | 'high';
export type ReferenceType = 'database' | 'api' | 'cache' | 'session';

export interface TokenMetadata {
  description?: string;
  expiration?: Date;
  allowedOperations?: string[];
  maxUsage?: number;
  format?: TokenFormat;
  customRules?: Record<string, any>;
}

export interface GeneratedToken {
  value: string;
  format: TokenFormat;
  generatedAt: Date;
  cryptographicStrength: SecurityLevel;
  id?: string;
  metadata?: any;
}

export interface TokenizedData {
  token: string;
  tokenId: string;
  tokenType: TokenType;
  metadata?: any;
  expirable: boolean;
  vaultSecured: boolean;
}

export interface DetokenizedData {
  originalData: any;
  tokenType: TokenType;
  usageCount: number;
  lastUsed: Date;
  metadata?: any;
}

export interface TokenData {
  id: string;
  token: string;
  originalData: any;
  tokenType: TokenType;
  metadata?: TokenMetadata;
  createdAt: Date;
  expiration?: Date;
  allowedOperations: string[];
  usageCount: number;
  maxUsage?: number;
}

export interface TokenReference {
  reference: string;
  referenceId: string;
  referenceType: ReferenceType;
  metadata?: any;
  createdAt: Date;
  secure: boolean;
}

export interface ValidationRule {
  name: string;
  validate: (value: any) => boolean;
  maskFormat?: (value: any) => string;
}

export interface TokenAnalytics {
  totalTokens: number;
  activeTokens: number;
  expiredTokens: number;
  totalUsage: number;
  averageUsage: number;
  tokenTypes: Record<string, number>;
  lastActivity: Date;
}

export interface BatchTokenizedResult {
  successful: TokenizedData[];
  failed: { value: any; error: string }[];
  totalProcessed: number;
}

export interface BatchDetokenizedResult {
  successful: DetokenizedData[];
  failed: { token: string; error: string }[];
  totalProcessed: number;
}

export interface TokenStorage {
  store(id: string, data: TokenData): Promise<void>;
  retrieve(id: string): Promise<TokenData | null>;
  update(id: string, data: TokenData): Promise<void>;
  delete(id: string): Promise<void>;
}

// Export singleton factory
let tokenizationService: TokenizationService;

export function getTokenizationService(masterKey: string, storage?: TokenStorage): TokenizationService {
  if (!tokenizationService) {
    tokenizationService = new TokenizationService(masterKey, storage);
  }
  return tokenizationService;
}