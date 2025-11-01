/**
 * Utility functions and helper classes for Wallet Management Service
 */

import crypto from 'crypto';
import { ethers } from 'ethers';
import { v4 as uuidv4 } from 'uuid';
import Joi from 'joi';
import { BlockchainType, TransactionRequest, WalletAddress } from '../types';

/**
 * Utility class for common operations
 */
export class Utils {
  /**
   * Generate a secure random UUID
   */
  public static generateUUID(): string {
    return uuidv4();
  }

  /**
   * Generate a secure random string
   */
  public static generateSecureRandom(length: number = 32): string {
    return crypto.randomBytes(length).toString('hex');
  }

  /**
   * Hash a string using SHA-256
   */
  public static sha256Hash(data: string): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  /**
   * Validate Ethereum address format
   */
  public static isValidEthereumAddress(address: string): boolean {
    return ethers.isAddress(address);
  }

  /**
   * Convert wei to ether
   */
  public static weiToEther(wei: string | bigint): string {
    return ethers.formatEther(wei);
  }

  /**
   * Convert ether to wei
   */
  public static etherToWei(ether: string): bigint {
    return ethers.parseEther(ether);
  }

  /**
   * Format address with ellipsis
   */
  public static formatAddress(address: string, startChars: number = 6, endChars: number = 4): string {
    if (address.length <= startChars + endChars) {
      return address;
    }
    return `${address.slice(0, startChars)}...${address.slice(-endChars)}`;
  }

  /**
   * Calculate transaction fee
   */
  public static calculateTransactionFee(
    gasUsed: string | bigint,
    gasPrice: string | bigint
  ): string {
    const gasUsedBigInt = typeof gasUsed === 'string' ? BigInt(gasUsed) : gasUsed;
    const gasPriceBigInt = typeof gasPrice === 'string' ? BigInt(gasPrice) : gasPrice;
    const fee = gasUsedBigInt * gasPriceBigInt;
    return this.weiToEther(fee);
  }

  /**
   * Generate derivation path for different blockchains
   */
  public static generateDerivationPath(
    blockchain: BlockchainType,
    account: number = 0,
    change: number = 0,
    addressIndex: number = 0
  ): string {
    switch (blockchain) {
      case BlockchainType.ETHEREUM:
      case BlockchainType.POLYGON:
      case BlockchainType.BSC:
        return `m/44'/60'/${account}'/${change}/${addressIndex}`;
      case BlockchainType.BITCOIN:
        return `m/44'/0'/${account}'/${change}/${addressIndex}`;
      default:
        throw new Error(`Unsupported blockchain for derivation path: ${blockchain}`);
    }
  }

  /**
   * Parse derivation path
   */
  public static parseDerivationPath(path: string): {
    blockchain: BlockchainType;
    account: number;
    change: number;
    addressIndex: number;
  } {
    const parts = path.split('/');
    
    if (parts.length < 5) {
      throw new Error('Invalid derivation path format');
    }

    const blockchain = BlockchainType.ETHEREUM; // Default
    const account = parseInt(parts[3].replace("'", ''));
    const change = parseInt(parts[4]);
    const addressIndex = parseInt(parts[5] || '0');

    return {
      blockchain,
      account,
      change,
      addressIndex
    };
  }

  /**
   * Validate derivation path format
   */
  public static isValidDerivationPath(path: string): boolean {
    try {
      this.parseDerivationPath(path);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Format currency amount with proper decimals
   */
  public static formatCurrency(
    amount: string,
    decimals: number = 18,
    symbol: string = 'ETH'
  ): string {
    const amountBigInt = BigInt(amount);
    const divisor = BigInt(10 ** decimals);
    const wholePart = amountBigInt / divisor;
    const fractionalPart = amountBigInt % divisor;
    
    if (fractionalPart === 0n) {
      return `${wholePart.toString()} ${symbol}`;
    }
    
    const fractionalString = fractionalPart.toString().padStart(decimals, '0');
    const trimmedFractional = fractionalString.replace(/0+$/, '');
    
    return `${wholePart.toString()}.${trimmedFractional} ${symbol}`;
  }

  /**
   * Calculate percentage change
   */
  public static calculatePercentageChange(oldValue: number, newValue: number): number {
    if (oldValue === 0) return newValue > 0 ? 100 : 0;
    return ((newValue - oldValue) / oldValue) * 100;
  }

  /**
   * Retry operation with exponential backoff
   */
  public static async retryWithBackoff<T>(
    operation: () => Promise<T>,
    maxRetries: number = 3,
    baseDelayMs: number = 1000
  ): Promise<T> {
    let lastError: Error;
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error as Error;
        
        if (attempt === maxRetries) {
          throw lastError;
        }
        
        const delay = baseDelayMs * Math.pow(2, attempt);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    throw lastError!;
  }

  /**
   * Debounce function calls
   */
  public static debounce<T extends (...args: any[]) => any>(
    func: T,
    delayMs: number
  ): (...args: Parameters<T>) => void {
    let timeoutId: NodeJS.Timeout;
    
    return (...args: Parameters<T>) => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => func(...args), delayMs);
    };
  }

  /**
   * Throttle function calls
   */
  public static throttle<T extends (...args: any[]) => any>(
    func: T,
    delayMs: number
  ): (...args: Parameters<T>) => void {
    let lastCall = 0;
    
    return (...args: Parameters<T>) => {
      const now = Date.now();
      if (now - lastCall >= delayMs) {
        lastCall = now;
        func(...args);
      }
    };
  }

  /**
   * Sleep for specified duration
   */
  public static sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Convert buffer to hex string
   */
  public static bufferToHex(buffer: Buffer): string {
    return '0x' + buffer.toString('hex');
  }

  /**
   * Convert hex string to buffer
   */
  public static hexToBuffer(hex: string): Buffer {
    return Buffer.from(hex.replace('0x', ''), 'hex');
  }

  /**
   * Validate request payload
   */
  public static validatePayload<T>(schema: Joi.Schema, data: any): T {
    const { error, value } = schema.validate(data);
    if (error) {
      throw new Error(`Validation failed: ${error.details[0].message}`);
    }
    return value;
  }

  /**
   * Deep clone an object
   */
  public static deepClone<T>(obj: T): T {
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }
    
    if (obj instanceof Date) {
      return new Date(obj.getTime()) as unknown as T;
    }
    
    if (obj instanceof Array) {
      return obj.map(item => this.deepClone(item)) as unknown as T;
    }
    
    if (typeof obj === 'object') {
      const cloned = {} as { [key: string]: any };
      for (const key in obj) {
        if (obj.hasOwnProperty(key)) {
          cloned[key] = this.deepClone(obj[key]);
        }
      }
      return cloned as T;
    }
    
    return obj;
  }

  /**
   * Merge objects deeply
   */
  public static deepMerge(target: any, source: any): any {
    const result = this.deepClone(target);
    
    for (const key in source) {
      if (source.hasOwnProperty(key)) {
        if (source[key] !== null && typeof source[key] === 'object' && !Array.isArray(source[key])) {
          result[key] = this.deepMerge(result[key] || {}, source[key]);
        } else {
          result[key] = source[key];
        }
      }
    }
    
    return result;
  }

  /**
   * Check if object is empty
   */
  public static isEmpty(obj: any): boolean {
    if (obj == null) return true;
    if (Array.isArray(obj)) return obj.length === 0;
    if (typeof obj === 'object') return Object.keys(obj).length === 0;
    if (typeof obj === 'string') return obj.trim().length === 0;
    return false;
  }

  /**
   * Generate secure filename
   */
  public static generateSecureFilename(originalName: string, extension?: string): string {
    const timestamp = Date.now();
    const random = this.generateSecureRandom(8);
    const sanitized = originalName.replace(/[^a-zA-Z0-9-_]/g, '_');
    const ext = extension || originalName.split('.').pop();
    return `${timestamp}_${random}_${sanitized}${ext ? '.' + ext : ''}`;
  }

  /**
   * Format file size
   */
  public static formatFileSize(bytes: number): string {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = bytes;
    let unitIndex = 0;
    
    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }
    
    return `${size.toFixed(2)} ${units[unitIndex]}`;
  }

  /**
   * Sanitize HTML content
   */
  public static sanitizeHtml(content: string): string {
    return content
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
      .replace(/\//g, '&#x2F;');
  }

  /**
   * Generate QR code data from address
   */
  public static generateQRData(address: string, blockchain: BlockchainType): string {
    const prefixes: Record<BlockchainType, string> = {
      [BlockchainType.ETHEREUM]: 'ethereum:',
      [BlockchainType.POLYGON]: 'polygon:',
      [BlockchainType.BSC]: 'bsc:',
      [BlockchainType.BITCOIN]: 'bitcoin:'
    };
    
    return `${prefixes[blockchain]}${address}`;
  }

  /**
   * Parse QR code data
   */
  public static parseQRData(qrData: string): { blockchain: BlockchainType; address: string } | null {
    const patterns: Record<string, BlockchainType> = {
      'ethereum:': BlockchainType.ETHEREUM,
      'polygon:': BlockchainType.POLYGON,
      'bsc:': BlockchainType.BSC,
      'bitcoin:': BlockchainType.BITCOIN
    };
    
    for (const [prefix, blockchain] of Object.entries(patterns)) {
      if (qrData.startsWith(prefix)) {
        const address = qrData.substring(prefix.length);
        if (this.isValidAddress(address, blockchain)) {
          return { blockchain, address };
        }
      }
    }
    
    return null;
  }

  /**
   * Validate address format for blockchain
   */
  public static isValidAddress(address: string, blockchain: BlockchainType): boolean {
    try {
      switch (blockchain) {
        case BlockchainType.ETHEREUM:
        case BlockchainType.POLYGON:
        case BlockchainType.BSC:
          return this.isValidEthereumAddress(address);
        case BlockchainType.BITCOIN:
          // Bitcoin address validation would go here
          return address.length >= 26 && address.length <= 35;
        default:
          return false;
      }
    } catch {
      return false;
    }
  }

  /**
   * Get blockchain-specific transaction URL
   */
  public static getTransactionUrl(
    hash: string,
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet'
  ): string {
    const explorers: Record<BlockchainType, Record<'mainnet' | 'testnet', string>> = {
      [BlockchainType.ETHEREUM]: {
        mainnet: 'https://etherscan.io/tx/',
        testnet: 'https://sepolia.etherscan.io/tx/'
      },
      [BlockchainType.POLYGON]: {
        mainnet: 'https://polygonscan.com/tx/',
        testnet: 'https://mumbai.polygonscan.com/tx/'
      },
      [BlockchainType.BSC]: {
        mainnet: 'https://bscscan.com/tx/',
        testnet: 'https://testnet.bscscan.com/tx/'
      },
      [BlockchainType.BITCOIN]: {
        mainnet: 'https://blockstream.info/tx/',
        testnet: 'https://blockstream.info/testnet/tx/'
      }
    };
    
    return explorers[blockchain][network] + hash;
  }

  /**
   * Get blockchain-specific address URL
   */
  public static getAddressUrl(
    address: string,
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet'
  ): string {
    const explorers: Record<BlockchainType, Record<'mainnet' | 'testnet', string>> = {
      [BlockchainType.ETHEREUM]: {
        mainnet: 'https://etherscan.io/address/',
        testnet: 'https://sepolia.etherscan.io/address/'
      },
      [BlockchainType.POLYGON]: {
        mainnet: 'https://polygonscan.com/address/',
        testnet: 'https://mumbai.polygonscan.com/address/'
      },
      [BlockchainType.BSC]: {
        mainnet: 'https://bscscan.com/address/',
        testnet: 'https://testnet.bscscan.com/address/'
      },
      [BlockchainType.BITCOIN]: {
        mainnet: 'https://blockstream.info/address/',
        testnet: 'https://blockstream.info/testnet/address/'
      }
    };
    
    return explorers[blockchain][network] + address;
  }

  /**
   * Parse gas price from different formats
   */
  public static parseGasPrice(gasPrice: string): bigint {
    // Remove whitespace and convert to lowercase
    const clean = gasPrice.trim().toLowerCase();
    
    if (clean.endsWith('wei')) {
      return BigInt(clean.replace('wei', '').trim());
    } else if (clean.endsWith('gwei')) {
      const value = parseFloat(clean.replace('gwei', '').trim());
      return BigInt(Math.floor(value * 1e9));
    } else if (clean.endsWith('ether') || clean.endsWith('eth')) {
      const value = parseFloat(clean.replace(/ether|eth/g, '').trim());
      return BigInt(Math.floor(value * 1e18));
    } else {
      // Assume it's already in wei
      return BigInt(clean);
    }
  }

  /**
   * Format gas price for display
   */
  public static formatGasPrice(gasPrice: bigint, unit: 'wei' | 'gwei' | 'ether' = 'gwei'): string {
    switch (unit) {
      case 'wei':
        return `${gasPrice.toString()} wei`;
      case 'gwei':
        const gweiValue = Number(gasPrice) / 1e9;
        return `${gweiValue.toFixed(2)} gwei`;
      case 'ether':
        const etherValue = Number(gasPrice) / 1e18;
        return `${etherValue.toFixed(6)} ether`;
      default:
        return gasPrice.toString();
    }
  }

  /**
   * Generate random alphanumeric string
   */
  public static generateRandomString(length: number, charset: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'): string {
    let result = '';
    for (let i = 0; i < length; i++) {
      result += charset.charAt(Math.floor(Math.random() * charset.length));
    }
    return result;
  }

  /**
   * Check if string is hex
   */
  public static isHex(str: string): boolean {
    return /^[0-9A-Fa-f]*$/.test(str);
  }

  /**
   * Convert number to hex
   */
  public static numberToHex(num: number | bigint): string {
    const bigIntValue = typeof num === 'bigint' ? num : BigInt(num);
    return '0x' + bigIntValue.toString(16);
  }

  /**
   * Convert hex to number
   */
  public static hexToNumber(hex: string): number {
    return parseInt(hex, 16);
  }

  /**
   * Check if value is zero
   */
  public static isZero(value: string | bigint | number): boolean {
    if (typeof value === 'string') {
      return BigInt(value) === 0n;
    } else if (typeof value === 'bigint') {
      return value === 0n;
    } else {
      return value === 0;
    }
  }

  /**
   * Validate transaction request
   */
  public static validateTransactionRequest(request: TransactionRequest): void {
    if (!this.isValidAddress(request.from, request.blockchain)) {
      throw new Error('Invalid from address');
    }
    
    if (!this.isValidAddress(request.to, request.blockchain)) {
      throw new Error('Invalid to address');
    }
    
    if (this.isZero(request.value)) {
      throw new Error('Transaction value cannot be zero');
    }
    
    if (request.from.toLowerCase() === request.to.toLowerCase()) {
      throw new Error('From and to addresses cannot be the same');
    }
  }

  /**
   * Calculate time difference
   */
  public static timeDifference(date1: Date, date2: Date): {
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
  } {
    const diffMs = Math.abs(date2.getTime() - date1.getTime());
    const diffSeconds = Math.floor(diffMs / 1000);
    const diffMinutes = Math.floor(diffSeconds / 60);
    const diffHours = Math.floor(diffMinutes / 60);
    const diffDays = Math.floor(diffHours / 24);
    
    return {
      days: diffDays,
      hours: diffHours % 24,
      minutes: diffMinutes % 60,
      seconds: diffSeconds % 60
    };
  }

  /**
   * Format time duration
   */
  public static formatDuration(seconds: number): string {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    
    const parts: string[] = [];
    
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);
    
    return parts.join(' ');
  }
}

export default Utils;