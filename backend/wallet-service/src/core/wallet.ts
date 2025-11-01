/**
 * Core wallet implementations - Custodial and Non-Custodial wallets
 */

import { v4 as uuidv4 } from 'uuid';
import { ethers } from 'ethers';
import * as bitcoin from 'bitcoinjs-lib';
import bip32 from 'bip32';
import { bip39 } from 'bip39';
import { BlockchainProviderManager } from '../chains';
import { HSMManager } from '../security/hsm';
import { SecureStorageManager } from '../storage';
import { auditLogger } from '../security/audit';
import {
  IWallet,
  ICustodialWallet,
  INonCustodialWallet,
  WalletAddress,
  WalletBalance,
  TransactionRequest,
  TransactionResponse,
  BlockchainType,
  WalletStatus,
  WalletType
} from '../types';

export abstract class BaseWallet implements IWallet {
  public readonly id: string;
  public readonly userId: string;
  public readonly type: 'custodial' | 'non_custodial';
  public status: WalletStatus;
  public addresses: WalletAddress[] = [];
  public balances: WalletBalance[] = [];

  protected blockchainProvider: BlockchainProviderManager;
  protected hsmManager: HSMManager;
  protected storageManager: SecureStorageManager;

  constructor(
    userId: string,
    type: 'custodial' | 'non_custodial',
    initialData?: any
  ) {
    this.id = uuidv4();
    this.userId = userId;
    this.type = type;
    this.status = WalletStatus.ACTIVE;

    this.blockchainProvider = BlockchainProviderManager.getInstance();
    this.hsmManager = HSMManager.getInstance();
    this.storageManager = SecureStorageManager.getInstance({
      database: {
        host: process.env.DATABASE_HOST || 'localhost',
        port: parseInt(process.env.DATABASE_PORT || '5432'),
        database: process.env.DATABASE_NAME || 'wallet_db',
        user: process.env.DATABASE_USER || 'user',
        password: process.env.DATABASE_PASSWORD || 'password',
        maxConnections: 10
      },
      redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
        password: process.env.REDIS_PASSWORD,
        db: 0
      },
      cache: {
        ttl: parseInt(process.env.CACHE_TTL || '300'),
        checkPeriod: 60
      },
      encryption: {
        enabled: true,
        algorithm: 'aes-256-gcm',
        keyRotationInterval: 90
      },
      backup: {
        enabled: true,
        interval: 24,
        retention: 30,
        storagePath: './backups'
      }
    });

    if (initialData) {
      this.initializeFromData(initialData);
    }
  }

  public async initialize(): Promise<void> {
    try {
      await this.refreshBalances();
      auditLogger.logWalletAccess({
        userId: this.userId,
        walletId: this.id,
        action: 'initialize',
        success: true
      });
    } catch (error) {
      auditLogger.logWalletAccess({
        userId: this.userId,
        walletId: this.id,
        action: 'initialize',
        success: false
      });
      throw error;
    }
  }

  public async activate(): Promise<void> {
    this.status = WalletStatus.ACTIVE;
    await this.saveToStorage();
    
    auditLogger.logWalletAccess({
      userId: this.userId,
      walletId: this.id,
      action: 'activate',
      success: true
    });
  }

  public async deactivate(): Promise<void> {
    this.status = WalletStatus.INACTIVE;
    await this.saveToStorage();
    
    auditLogger.logWalletAccess({
      userId: this.userId,
      walletId: this.id,
      action: 'deactivate',
      success: true
    });
  }

  public async suspend(): Promise<void> {
    this.status = WalletStatus.SUSPENDED;
    await this.saveToStorage();
    
    auditLogger.logSecurityEvent({
      eventType: 'suspicious_activity',
      severity: 'high',
      source: 'wallet_service',
      description: `Wallet ${this.id} suspended`,
      userId: this.userId,
      walletId: this.id
    });
  }

  public async resume(): Promise<void> {
    this.status = WalletStatus.ACTIVE;
    await this.saveToStorage();
    
    auditLogger.logWalletAccess({
      userId: this.userId,
      walletId: this.id,
      action: 'resume',
      success: true
    });
  }

  public async generateAddress(
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet',
    derivationPath?: string
  ): Promise<WalletAddress> {
    try {
      const address = await this.generateWalletAddress(blockchain, network, derivationPath);
      const walletAddress: WalletAddress = {
        address,
        blockchain,
        network,
        derivationPath,
        publicKey: await this.getPublicKey(address, blockchain),
        createdAt: new Date(),
        isActive: true
      };

      this.addresses.push(walletAddress);
      await this.saveToStorage();

      auditLogger.logAuditEvent({
        id: '',
        userId: this.userId,
        walletId: this.id,
        action: 'ADDRESS_GENERATED',
        resource: 'address',
        operation: 'CREATE',
        status: 'success',
        timestamp: new Date(),
        details: { blockchain, network, address },
        metadata: { category: 'address_management', severity: 'low' }
      });

      return walletAddress;

    } catch (error) {
      auditLogger.logAuditEntry?.({
        id: '',
        userId: this.userId,
        walletId: this.id,
        action: 'ADDRESS_GENERATION_FAILED',
        resource: 'address',
        operation: 'CREATE',
        status: 'failure',
        timestamp: new Date(),
        details: { blockchain, network, error: error.message },
        metadata: { category: 'address_management', severity: 'high' }
      });

      throw error;
    }
  }

  public getAddresses(blockchain?: BlockchainType): WalletAddress[] {
    if (blockchain) {
      return this.addresses.filter(addr => addr.blockchain === blockchain);
    }
    return this.addresses;
  }

  public isValidAddress(address: string, blockchain: BlockchainType): boolean {
    return this.blockchainProvider.isValidAddress(address, blockchain);
  }

  public async refreshBalance(address?: string): Promise<WalletBalance[]> {
    try {
      const addressesToRefresh = address ? 
        [address] : 
        this.addresses.map(addr => addr.address);

      const refreshPromises = addressesToRefresh.map(async addr => {
        const walletAddress = this.addresses.find(a => a.address === addr);
        if (!walletAddress) return null;

        const balance = await this.blockchainProvider.getBalance(
          addr,
          walletAddress.blockchain,
          walletAddress.network,
          true
        );
        return balance;
      });

      const balances = (await Promise.all(refreshPromises)).filter(b => b !== null) as WalletBalance[];
      
      // Update stored balances
      for (const balance of balances) {
        const existingIndex = this.balances.findIndex(
          b => b.walletAddress === balance.walletAddress && 
               b.blockchain === balance.blockchain &&
               b.network === balance.network
        );

        if (existingIndex >= 0) {
          this.balances[existingIndex] = balance;
        } else {
          this.balances.push(balance);
        }
      }

      await this.saveToStorage();

      auditLogger.logSystemEvent({
        component: 'wallet',
        action: 'balance_refresh',
        status: 'success',
        message: `Refreshed ${balances.length} balances for wallet ${this.id}`,
        metadata: { walletId: this.id, balanceCount: balances.length }
      });

      return balances;

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'wallet',
        action: 'balance_refresh_error',
        status: 'failure',
        message: `Failed to refresh balances for wallet ${this.id}: ${error.message}`,
        metadata: { walletId: this.id, error: error.message }
      });
      throw error;
    }
  }

  public getBalances(blockchain?: BlockchainType): WalletBalance[] {
    if (blockchain) {
      return this.balances.filter(balance => balance.blockchain === blockchain);
    }
    return this.balances;
  }

  public async sendTransaction(request: TransactionRequest): Promise<TransactionResponse> {
    // Abstract method - implemented by subclasses
    throw new Error('Method not implemented');
  }

  public async getTransactionHistory(limit?: number, offset?: number): Promise<TransactionResponse[]> {
    try {
      const allTransactions: TransactionResponse[] = [];
      
      for (const address of this.addresses) {
        const history = await this.blockchainProvider.getTransactionHistory(
          address.address,
          address.blockchain,
          address.network,
          limit,
          offset
        );
        allTransactions.push(...history);
      }

      // Sort by timestamp (most recent first)
      allTransactions.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

      return allTransactions.slice(offset || 0, limit ? offset + limit : undefined);

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'wallet',
        action: 'transaction_history_error',
        status: 'failure',
        message: `Failed to get transaction history for wallet ${this.id}: ${error.message}`,
        metadata: { walletId: this.id, error: error.message }
      });
      throw error;
    }
  }

  public async getTransaction(hash: string): Promise<TransactionResponse | null> {
    try {
      // Find the blockchain and network for this transaction
      // This would typically involve querying the transaction first to determine the network
      // For now, we'll search across all addresses
      for (const address of this.addresses) {
        const transaction = await this.blockchainProvider.getTransaction(
          hash,
          address.blockchain,
          address.network
        );
        if (transaction) {
          return transaction;
        }
      }
      return null;

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'wallet',
        action: 'transaction_fetch_error',
        status: 'failure',
        message: `Failed to get transaction ${hash} for wallet ${this.id}: ${error.message}`,
        metadata: { walletId: this.id, hash, error: error.message }
      });
      throw error;
    }
  }

  public async estimateGas(transaction: TransactionRequest): Promise<string> {
    try {
      return await this.blockchainProvider.estimateGas(transaction, transaction.blockchain, transaction.network);
    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'wallet',
        action: 'gas_estimate_error',
        status: 'failure',
        message: `Failed to estimate gas: ${error.message}`,
        metadata: { walletId: this.id, error: error.message }
      });
      throw error;
    }
  }

  public addMetadata(key: string, value: any): void {
    // Implementation for metadata management
  }

  public getMetadata(key?: string): any {
    // Implementation for metadata retrieval
    return key ? null : {};
  }

  public removeMetadata(key: string): void {
    // Implementation for metadata removal
  }

  // Abstract methods to be implemented by subclasses
  protected abstract generateWalletAddress(
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet',
    derivationPath?: string
  ): Promise<string>;

  protected abstract getPublicKey(address: string, blockchain: BlockchainType): Promise<string>;

  protected abstract initializeFromData(data: any): void;

  protected async saveToStorage(): Promise<void> {
    try {
      const walletData = {
        id: this.id,
        userId: this.userId,
        type: this.type,
        status: this.status,
        addresses: this.addresses,
        balances: this.balances
      };

      await this.storageManager.storeWallet(
        this.id,
        this.userId,
        walletData,
        this.type,
        [this.type]
      );

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'wallet',
        action: 'storage_save_error',
        status: 'failure',
        message: `Failed to save wallet to storage: ${error.message}`,
        metadata: { walletId: this.id, error: error.message }
      });
      throw error;
    }
  }
}

export class CustodialWallet extends BaseWallet implements ICustodialWallet {
  private encryptedPrivateKeys: Map<string, string> = new Map(); // address -> encrypted private key
  private multiSignatureConfig?: {
    signers: string[];
    threshold: number;
  };

  constructor(userId: string, initialData?: any) {
    super(userId, 'custodial', initialData);
  }

  public async importPrivateKey(privateKey: string, blockchain: BlockchainType): Promise<void> {
    try {
      const address = await this.generateWalletAddress(blockchain, 'mainnet');
      const encryptedKey = await this.encryptPrivateKey(privateKey);
      
      this.encryptedPrivateKeys.set(address, encryptedKey);

      await this.saveToStorage();

      auditLogger.logKeyManagementEvent({
        userId: this.userId,
        walletId: this.id,
        operation: 'import',
        success: true,
        keyType: 'private_key',
        keyId: address
      });

    } catch (error) {
      auditLogger.logKeyManagementEvent({
        userId: this.userId,
        walletId: this.id,
        operation: 'import',
        success: false,
        keyType: 'private_key',
        keyId: privateKey.substring(0, 10) + '...'
      });
      throw error;
    }
  }

  public async exportPrivateKey(address: string, blockchain: BlockchainType): Promise<string> {
    try {
      const encryptedKey = this.encryptedPrivateKeys.get(address);
      if (!encryptedKey) {
        throw new Error('Private key not found for this address');
      }

      auditLogger.logKeyManagementEvent({
        userId: this.userId,
        walletId: this.id,
        operation: 'export',
        success: true,
        keyType: 'private_key',
        keyId: address
      });

      return await this.decryptPrivateKey(encryptedKey);

    } catch (error) {
      auditLogger.logKeyManagementEvent({
        userId: this.userId,
        walletId: this.id,
        operation: 'export',
        success: false,
        keyType: 'private_key',
        keyId: address
      });
      throw error;
    }
  }

  public async batchTransactions(transactions: TransactionRequest[]): Promise<TransactionResponse[]> {
    const results: TransactionResponse[] = [];
    
    for (const transaction of transactions) {
      try {
        const result = await this.sendTransaction(transaction);
        results.push(result);
      } catch (error) {
        // Continue with next transaction
        results.push({
          hash: '',
          status: 'failed',
          blockchain: transaction.blockchain,
          network: transaction.network,
          from: transaction.from,
          to: transaction.to,
          value: transaction.value,
          timestamp: new Date(),
          confirmations: 0,
          fees: '0'
        });
      }
    }

    return results;
  }

  public async addSigner(signerId: string, threshold: number): Promise<void> {
    this.multiSignatureConfig = {
      signers: [...(this.multiSignatureConfig?.signers || []), signerId],
      threshold
    };
    await this.saveToStorage();
  }

  public async removeSigner(signerId: string): Promise<void> {
    if (this.multiSignatureConfig) {
      this.multiSignatureConfig.signers = this.multiSignatureConfig.signers.filter(id => id !== signerId);
      await this.saveToStorage();
    }
  }

  public getSigners(): string[] {
    return this.multiSignatureConfig?.signers || [];
  }

  public getThreshold(): number {
    return this.multiSignatureConfig?.threshold || 1;
  }

  public async sendTransaction(request: TransactionRequest): Promise<TransactionResponse> {
    try {
      const address = request.from;
      const encryptedPrivateKey = this.encryptedPrivateKeys.get(address);
      
      if (!encryptedPrivateKey) {
        throw new Error('Private key not found for sender address');
      }

      const privateKey = await this.decryptPrivateKey(encryptedPrivateKey);

      auditLogger.logTransactionEvent({
        userId: this.userId,
        walletId: this.id,
        type: 'initiated',
        from: request.from,
        to: request.to,
        value: request.value,
        blockchain: request.blockchain,
        success: true
      });

      const result = await this.blockchainProvider.sendTransaction(
        request,
        privateKey,
        request.blockchain,
        request.network
      );

      auditLogger.logTransactionEvent({
        userId: this.userId,
        walletId: this.id,
        transactionHash: result.hash,
        type: 'confirmed',
        from: result.from,
        to: result.to,
        value: result.value,
        blockchain: result.blockchain,
        success: result.status === 'confirmed'
      });

      return result;

    } catch (error) {
      auditLogger.logTransactionEvent({
        userId: this.userId,
        walletId: this.id,
        type: 'failed',
        from: request.from,
        to: request.to,
        value: request.value,
        blockchain: request.blockchain,
        success: false
      });
      throw error;
    }
  }

  protected async generateWalletAddress(
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet',
    derivationPath?: string
  ): Promise<string> {
    // Generate new private key and derive address
    const wallet = ethers.Wallet.createRandom();
    
    // Store encrypted private key
    const encryptedKey = await this.encryptPrivateKey(wallet.privateKey);
    this.encryptedPrivateKeys.set(wallet.address, encryptedKey);

    return wallet.address;
  }

  protected async getPublicKey(address: string, blockchain: BlockchainType): Promise<string> {
    try {
      const encryptedKey = this.encryptedPrivateKeys.get(address);
      if (!encryptedKey) {
        throw new Error('Private key not found');
      }

      const privateKey = await this.decryptPrivateKey(encryptedKey);
      const wallet = new ethers.Wallet(privateKey);
      
      return wallet.publicKey;

    } catch (error) {
      throw new Error(`Failed to get public key: ${error.message}`);
    }
  }

  protected async encryptPrivateKey(privateKey: string): Promise<string> {
    try {
      const { HSMManager } = await import('../security/hsm');
      const hsm = HSMManager.getInstance();
      
      // Use HSM to encrypt the private key
      const encryptedKey = await hsm.encryptData(privateKey, process.env.AWS_KMS_KEY_ID || '');
      return encryptedKey;

    } catch (error) {
      // Fallback to software encryption
      const { securityManager } = await import('../security/encryption');
      const encrypted = await securityManager.encrypt(
        privateKey,
        process.env.MASTER_KEY_ENCRYPTION_KEY || 'default-key'
      );
      return JSON.stringify(encrypted);
    }
  }

  protected async decryptPrivateKey(encryptedKey: string): Promise<string> {
    try {
      const { HSMManager } = await import('../security/hsm');
      const hsm = HSMManager.getInstance();
      
      // Try to decrypt with HSM first
      return await hsm.decryptData(encryptedKey, process.env.AWS_KMS_KEY_ID || '');

    } catch (hsmError) {
      // Fallback to software decryption
      const { securityManager } = await import('../security/encryption');
      const encrypted = JSON.parse(encryptedKey);
      return await securityManager.decrypt(encrypted, process.env.MASTER_KEY_ENCRYPTION_KEY || 'default-key');
    }
  }

  protected initializeFromData(data: any): void {
    if (data.encryptedPrivateKeys) {
      this.encryptedPrivateKeys = new Map(data.encryptedPrivateKeys);
    }
    if (data.multiSignatureConfig) {
      this.multiSignatureConfig = data.multiSignatureConfig;
    }
  }
}

export class NonCustodialWallet extends BaseWallet implements INonCustodialWallet {
  private seedPhrase?: string;
  private hdPath: string = "m/44'/60'/0'/0/0";

  constructor(userId: string, initialData?: any) {
    super(userId, 'non_custodial', initialData);
  }

  public async getSeedPhrase(): Promise<string> {
    if (!this.seedPhrase) {
      throw new Error('Seed phrase not available');
    }
    return this.seedPhrase;
  }

  public async exportKeystore(password: string): Promise<any> {
    try {
      // This would generate a keystore file for Ethereum wallets
      // Implementation would depend on specific blockchain
      return {
        version: 3,
        id: uuidv4(),
        address: this.addresses[0]?.address,
        crypto: {
          ciphertext: '',
          cipherparams: { iv: '' },
          cipher: 'aes-128-ctr',
          kdf: 'scrypt',
          kdfparams: {
            dklen: 32,
            salt: '',
            n: 8192,
            r: 8,
            p: 1
          },
          mac: ''
        }
      };

    } catch (error) {
      auditLogger.logKeyManagementEvent({
        userId: this.userId,
        walletId: this.id,
        operation: 'export',
        success: false,
        keyType: 'keystore'
      });
      throw error;
    }
  }

  public async importFromKeystore(keystore: any, password: string): Promise<void> {
    try {
      // This would decrypt and import from keystore
      // Implementation would depend on keystore format
      
      auditLogger.logKeyManagementEvent({
        userId: this.userId,
        walletId: this.id,
        operation: 'import',
        success: true,
        keyType: 'keystore'
      });

    } catch (error) {
      auditLogger.logKeyManagementEvent({
        userId: this.userId,
        walletId: this.id,
        operation: 'import',
        success: false,
        keyType: 'keystore'
      });
      throw error;
    }
  }

  public async connectHardwareWallet(type: 'ledger' | 'trezor'): Promise<void> {
    try {
      // This would connect to hardware wallet via USB/WebUSB
      auditLogger.logAuditEntry({
        id: '',
        userId: this.userId,
        walletId: this.id,
        action: 'HARDWARE_WALLET_CONNECTED',
        resource: 'hardware_wallet',
        operation: 'CONNECT',
        status: 'success',
        timestamp: new Date(),
        details: { walletType: type },
        metadata: { category: 'hardware_wallet', severity: 'medium' }
      });

    } catch (error) {
      auditLogger.logAuditEntry({
        id: '',
        userId: this.userId,
        walletId: this.id,
        action: 'HARDWARE_WALLET_CONNECTION_FAILED',
        resource: 'hardware_wallet',
        operation: 'CONNECT',
        status: 'failure',
        timestamp: new Date(),
        details: { walletType: type, error: error.message },
        metadata: { category: 'hardware_wallet', severity: 'high' }
      });
      throw error;
    }
  }

  public async disconnectHardwareWallet(): Promise<void> {
    auditLogger.logAuditEntry({
      id: '',
      userId: this.userId,
      walletId: this.id,
      action: 'HARDWARE_WALLET_DISCONNECTED',
      resource: 'hardware_wallet',
      operation: 'DISCONNECT',
      status: 'success',
      timestamp: new Date(),
      details: {},
      metadata: { category: 'hardware_wallet', severity: 'low' }
    });
  }

  public async signWithHardwareWallet(transaction: TransactionRequest): Promise<TransactionResponse> {
    try {
      // This would sign transaction with hardware wallet
      // Implementation would use hardware wallet SDK
      
      auditLogger.logTransactionEvent({
        userId: this.userId,
        walletId: this.id,
        type: 'initiated',
        from: transaction.from,
        to: transaction.to,
        value: transaction.value,
        blockchain: transaction.blockchain,
        success: true
      });

      // Mock response for now
      return {
        hash: '0x1234567890abcdef',
        status: 'confirmed',
        blockchain: transaction.blockchain,
        network: transaction.network,
        from: transaction.from,
        to: transaction.to,
        value: transaction.value,
        timestamp: new Date(),
        confirmations: 12,
        fees: '0.01'
      };

    } catch (error) {
      auditLogger.logTransactionEvent({
        userId: this.userId,
        walletId: this.id,
        type: 'failed',
        from: transaction.from,
        to: transaction.to,
        value: transaction.value,
        blockchain: transaction.blockchain,
        success: false
      });
      throw error;
    }
  }

  public getHardwareWalletInfo(): any {
    return {
      connected: false,
      type: null,
      deviceId: null,
      firmwareVersion: null
    };
  }

  public async sendTransaction(request: TransactionRequest): Promise<TransactionResponse> {
    // For non-custodial wallets, transaction signing would be done externally
    // or through hardware wallet integration
    
    throw new Error('Transaction signing requires external wallet or hardware wallet integration');
  }

  protected async generateWalletAddress(
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet',
    derivationPath?: string
  ): Promise<string> {
    try {
      // Generate seed phrase if not exists
      if (!this.seedPhrase) {
        this.seedPhrase = bip39.generateMnemonic(256);
        await this.saveToStorage();
      }

      const path = derivationPath || this.hdPath;
      const seed = await bip39.mnemonicToSeed(this.seedPhrase);
      const hdRoot = bip32.fromSeed(seed);

      let wallet;
      switch (blockchain) {
        case BlockchainType.ETHEREUM:
        case BlockchainType.POLYGON:
        case BlockchainType.BSC:
          const child = hdRoot.derivePath(path);
          wallet = ethers.Wallet.fromPrivateKey(child.privateKey);
          break;
        case BlockchainType.BITCOIN:
          const bitcoinChild = hdRoot.derivePath(path);
          const { address } = bitcoin.payments.p2pkh({
            pubkey: bitcoinChild.publicKey,
            network: network === 'mainnet' ? bitcoin.networks.bitcoin : bitcoin.networks.testnet
          });
          return address || '';
        default:
          throw new Error(`Unsupported blockchain: ${blockchain}`);
      }

      return wallet.address;

    } catch (error) {
      throw new Error(`Failed to generate address: ${error.message}`);
    }
  }

  protected async getPublicKey(address: string, blockchain: BlockchainType): Promise<string> {
    try {
      // This would derive the public key from the HD wallet
      const path = this.hdPath;
      const seed = await bip39.mnemonicToSeed(this.seedPhrase!);
      const hdRoot = bip32.fromSeed(seed);

      const child = hdRoot.derivePath(path);
      return ethers.Wallet.fromPrivateKey(child.privateKey).publicKey;

    } catch (error) {
      throw new Error(`Failed to get public key: ${error.message}`);
    }
  }

  protected initializeFromData(data: any): void {
    if (data.seedPhrase) {
      this.seedPhrase = data.seedPhrase;
    }
    if (data.hdPath) {
      this.hdPath = data.hdPath;
    }
  }
}

export class WalletFactory {
  private static instance: WalletFactory;

  private constructor() {}

  public static getInstance(): WalletFactory {
    if (!WalletFactory.instance) {
      WalletFactory.instance = new WalletFactory();
    }
    return WalletFactory.instance;
  }

  public async createWallet(config: {
    userId: string;
    type: 'custodial' | 'non_custodial';
    blockchain: BlockchainType;
    network: 'mainnet' | 'testnet';
    metadata?: Record<string, any>;
  }): Promise<IWallet> {
    try {
      let wallet: IWallet;

      if (config.type === 'custodial') {
        wallet = new CustodialWallet(config.userId, config.metadata);
      } else {
        wallet = new NonCustodialWallet(config.userId, config.metadata);
      }

      await wallet.initialize();

      auditLogger.logWalletCreation({
        userId: config.userId,
        walletId: wallet.id,
        type: config.type,
        blockchain: config.blockchain,
        network: config.network
      });

      return wallet;

    } catch (error) {
      auditLogger.logSecurityEvent({
        eventType: 'suspicious_activity',
        severity: 'high',
        source: 'wallet_factory',
        description: `Failed to create wallet: ${error.message}`,
        userId: config.userId,
        metadata: { error: error.message, config }
      });
      throw error;
    }
  }

  public async importWallet(config: {
    userId: string;
    type: 'custodial' | 'non_custodial';
    privateKey?: string;
    seedPhrase?: string;
    keystore?: any;
    blockchain: BlockchainType;
    network: 'mainnet' | 'testnet';
    password?: string;
  }): Promise<IWallet> {
    try {
      let wallet: IWallet;

      if (config.type === 'custodial') {
        wallet = new CustodialWallet(config.userId);
        if (config.privateKey) {
          await (wallet as CustodialWallet).importPrivateKey(config.privateKey, config.blockchain);
        }
      } else {
        wallet = new NonCustodialWallet(config.userId);
        // Handle seed phrase or keystore import for non-custodial wallets
      }

      await wallet.initialize();

      auditLogger.logWalletCreation({
        userId: config.userId,
        walletId: wallet.id,
        type: config.type,
        blockchain: config.blockchain,
        network: config.network
      });

      return wallet;

    } catch (error) {
      auditLogger.logSecurityEvent({
        eventType: 'suspicious_activity',
        severity: 'high',
        source: 'wallet_factory',
        description: `Failed to import wallet: ${error.message}`,
        userId: config.userId,
        metadata: { error: error.message, config }
      });
      throw error;
    }
  }
}