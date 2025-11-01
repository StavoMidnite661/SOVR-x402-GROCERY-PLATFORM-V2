/**
 * Core wallet interfaces and contracts
 */

import {
  WalletAddress,
  WalletBalance,
  TransactionRequest,
  TransactionResponse,
  BlockchainType,
  WalletStatus
} from '../types';

export interface IWallet {
  readonly id: string;
  readonly userId: string;
  readonly type: 'custodial' | 'non_custodial';
  status: WalletStatus;
  addresses: WalletAddress[];
  balances: WalletBalance[];
  
  // Wallet Management
  initialize(): Promise<void>;
  activate(): Promise<void>;
  deactivate(): Promise<void>;
  suspend(): Promise<void>;
  resume(): Promise<void>;
  
  // Address Management
  generateAddress(blockchain: BlockchainType, network: 'mainnet' | 'testnet', derivationPath?: string): Promise<WalletAddress>;
  getAddresses(blockchain?: BlockchainType): WalletAddress[];
  isValidAddress(address: string, blockchain: BlockchainType): boolean;
  
  // Balance Management
  refreshBalance(address?: string): Promise<WalletBalance[]>;
  getBalances(blockchain?: BlockchainType): WalletBalance[];
  
  // Transaction Management
  sendTransaction(request: TransactionRequest): Promise<TransactionResponse>;
  getTransactionHistory(limit?: number, offset?: number): Promise<TransactionResponse[]>;
  getTransaction(hash: string): Promise<TransactionResponse | null>;
  estimateGas(transaction: TransactionRequest): Promise<string>;
  
  // Metadata
  addMetadata(key: string, value: any): void;
  getMetadata(key?: string): any;
  removeMetadata(key: string): void;
}

export interface ICustodialWallet extends IWallet {
  // Custodial specific operations
  importPrivateKey(privateKey: string, blockchain: BlockchainType): Promise<void>;
  exportPrivateKey(address: string, blockchain: BlockchainType): Promise<string>;
  batchTransactions(transactions: TransactionRequest[]): Promise<TransactionResponse[]>;
  
  // Multi-signature support
  addSigner(signerId: string, threshold: number): Promise<void>;
  removeSigner(signerId: string): Promise<void>;
  getSigners(): string[];
  getThreshold(): number;
}

export interface INonCustodialWallet extends IWallet {
  // Non-custodial specific operations
  getSeedPhrase(): Promise<string>;
  exportKeystore(password: string): Promise<any>;
  importFromKeystore(keystore: any, password: string): Promise<void>;
  
  // Hardware wallet integration
  connectHardwareWallet(type: 'ledger' | 'trezor'): Promise<void>;
  disconnectHardwareWallet(): Promise<void>;
  signWithHardwareWallet(transaction: TransactionRequest): Promise<TransactionResponse>;
  getHardwareWalletInfo(): any;
}

export interface IWalletFactory {
  createWallet(config: {
    userId: string;
    type: 'custodial' | 'non_custodial';
    blockchain: BlockchainType;
    network: 'mainnet' | 'testnet';
    metadata?: Record<string, any>;
  }): Promise<IWallet>;
  
  importWallet(config: {
    userId: string;
    type: 'custodial' | 'non_custodial';
    privateKey?: string;
    seedPhrase?: string;
    keystore?: any;
    blockchain: BlockchainType;
    network: 'mainnet' | 'testnet';
    password?: string;
  }): Promise<IWallet>;
}

export interface IWalletRepository {
  // CRUD Operations
  create(wallet: Partial<IWallet>): Promise<IWallet>;
  findById(id: string): Promise<IWallet | null>;
  findByUserId(userId: string): Promise<IWallet[]>;
  findByAddress(address: string): Promise<IWallet | null>;
  update(id: string, updates: Partial<IWallet>): Promise<IWallet>;
  delete(id: string): Promise<void>;
  
  // Queries
  findActiveWallets(): Promise<IWallet[]>;
  findWalletsByType(type: 'custodial' | 'non_custodial'): Promise<IWallet[]>;
  findWalletsByBlockchain(blockchain: BlockchainType): Promise<IWallet[]>;
  search(query: { userId?: string; status?: WalletStatus; tags?: string[] }): Promise<IWallet[]>;
}

export interface IBalanceService {
  refreshBalance(walletId: string, address?: string): Promise<WalletBalance[]>;
  getHistoricalBalances(walletId: string, timeframe: '1h' | '24h' | '7d' | '30d'): Promise<any[]>;
  subscribeToBalanceUpdates(walletId: string, callback: (balance: WalletBalance) => void): () => void;
  convertToUSD(amount: string, blockchain: BlockchainType): Promise<number>;
}

export interface ITransactionService {
  sendTransaction(request: TransactionRequest, walletId: string): Promise<TransactionResponse>;
  getTransactionHistory(walletId: string, limit?: number, offset?: number): Promise<TransactionResponse[]>;
  getPendingTransactions(walletId: string): Promise<TransactionResponse[]>;
  cancelTransaction(hash: string, walletId: string): Promise<boolean>;
  retryTransaction(hash: string, walletId: string): Promise<TransactionResponse>;
  estimateFees(request: TransactionRequest, walletId: string): Promise<string>;
  getGasPrice(blockchain: BlockchainType, network: 'mainnet' | 'testnet'): Promise<string>;
}

export interface IAddressService {
  generateAddress(walletId: string, blockchain: BlockchainType, network: 'mainnet' | 'testnet', derivationPath?: string): Promise<WalletAddress>;
  validateAddress(address: string, blockchain: BlockchainType): boolean;
  getAddressBalance(address: string, blockchain: BlockchainType): Promise<WalletBalance>;
  subscribeToAddressUpdates(address: string, callback: (balance: WalletBalance) => void): () => void;
  getAddressHistory(address: string, limit?: number): Promise<TransactionResponse[]>;
}

export interface IEventEmitter {
  on(event: string, listener: (...args: any[]) => void): this;
  emit(event: string, ...args: any[]): boolean;
  removeListener(event: string, listener: (...args: any[]) => void): this;
  removeAllListeners(event?: string): this;
}