/**
 * Base Wallet Adapter Interface and Core Types
 * Universal interface for Web3 wallet integrations
 */

import { EventEmitter } from 'events';
import {
  WalletAddress,
  WalletBalance,
  TransactionRequest,
  TransactionResponse,
  BlockchainType
} from '../../../backend/wallet-service/src/types';

export interface WalletAdapterConfig {
  network: 'mainnet' | 'testnet';
  supportedChains: BlockchainType[];
  reconnectAttempts?: number;
  autoConnect?: boolean;
  timeout?: number;
  debug?: boolean;
}

export interface WalletConnectionState {
  isConnected: boolean;
  account?: string;
  chainId?: string;
  provider?: any;
  lastConnected?: Date;
  connectionId?: string;
}

export interface WalletAdapterEvents {
  'connected': (account: string, chainId: string) => void;
  'disconnected': () => void;
  'accountChanged': (account: string) => void;
  'chainChanged': (chainId: string) => void;
  'balanceChanged': (balance: WalletBalance) => void;
  'transactionConfirmed': (transaction: TransactionResponse) => void;
  'transactionFailed': (error: Error, transaction?: TransactionRequest) => void;
  'error': (error: Error) => void;
  'ready': () => void;
}

export interface WalletSignature {
  signature: string;
  message: string;
  timestamp: Date;
  chainId: string;
  address: string;
}

export interface WalletAdapter extends EventEmitter {
  // Core Properties
  readonly name: string;
  readonly version: string;
  readonly provider: any;
  readonly config: WalletAdapterConfig;
  
  // Connection Management
  connect(): Promise<WalletConnectionState>;
  disconnect(): Promise<void>;
  reconnect(): Promise<WalletConnectionState>;
  isConnected(): boolean;
  getConnectionState(): WalletConnectionState;
  
  // Account Management
  getAccount(): Promise<string | null>;
  getAccounts(): Promise<string[]>;
  switchAccount?(account: string): Promise<void>;
  
  // Network Management
  getChainId(): Promise<string>;
  switchChain(chainId: string): Promise<void>;
  addChain?(chain: {
    chainId: string;
    chainName: string;
    nativeCurrency: {
      name: string;
      symbol: string;
      decimals: number;
    };
    rpcUrls: string[];
    blockExplorerUrls?: string[];
  }): Promise<void>;
  
  // Transaction Management
  sendTransaction(request: TransactionRequest): Promise<TransactionResponse>;
  signTransaction?(request: TransactionRequest): Promise<string>;
  signMessage?(message: string): Promise<WalletSignature>;
  signPersonalMessage?(message: string): Promise<WalletSignature>;
  signTypedData?(typedData: any): Promise<WalletSignature>;
  
  // Balance Management
  getBalance(address?: string): Promise<WalletBalance>;
  getBalances(addresses?: string[]): Promise<WalletBalance[]>;
  subscribeToBalance?(address: string, callback: (balance: WalletBalance) => void): () => void;
  
  // Event Management
  on<K extends keyof WalletAdapterEvents>(event: K, listener: WalletAdapterEvents[K]): this;
  off<K extends keyof WalletAdapterEvents>(event: K, listener: WalletAdapterEvents[K]): this;
  removeAllListeners(event?: string): this;
  
  // Utility Methods
  isAvailable(): boolean;
  getProviderInfo(): any;
  validateAddress(address: string, blockchain: BlockchainType): boolean;
  formatAddress(address: string): string;
  formatBalance(balance: string, decimals: number): string;
  
  // Cleanup
  destroy(): Promise<void>;
}

export abstract class BaseWalletAdapter extends EventEmitter implements WalletAdapter {
  public abstract readonly name: string;
  public abstract readonly version: string;
  public abstract readonly provider: any;
  public abstract readonly config: WalletAdapterConfig;
  
  protected connectionState: WalletConnectionState = {
    isConnected: false
  };
  
  protected balanceUpdateInterval?: NodeJS.Timeout;
  protected subscribers: Map<string, () => void> = new Map();
  
  constructor(config: WalletAdapterConfig) {
    super();
    this.config = {
      reconnectAttempts: 3,
      autoConnect: false,
      timeout: 30000,
      debug: false,
      ...config
    };
    
    // Increase max listeners to handle multiple subscribers
    this.setMaxListeners(50);
  }
  
  // Abstract methods to be implemented by subclasses
  public abstract connect(): Promise<WalletConnectionState>;
  public abstract disconnect(): Promise<void>;
  public abstract sendTransaction(request: TransactionRequest): Promise<TransactionResponse>;
  
  // Default implementations with override capability
  public async reconnect(): Promise<WalletConnectionState> {
    if (this.config.debug) {
      console.log(`[${this.name}] Attempting to reconnect...`);
    }
    
    try {
      await this.disconnect();
      return await this.connect();
    } catch (error) {
      this.emit('error', new Error(`Reconnection failed: ${error.message}`));
      throw error;
    }
  }
  
  public isConnected(): boolean {
    return this.connectionState.isConnected;
  }
  
  public getConnectionState(): WalletConnectionState {
    return { ...this.connectionState };
  }
  
  public async getAccount(): Promise<string | null> {
    return this.connectionState.account || null;
  }
  
  public async getAccounts(): Promise<string[]> {
    const account = await this.getAccount();
    return account ? [account] : [];
  }
  
  public async getChainId(): Promise<string> {
    return this.connectionState.chainId || '1';
  }
  
  public async signMessage(message: string): Promise<WalletSignature> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }
    
    const account = await this.getAccount();
    const chainId = await this.getChainId();
    
    try {
      const signature = await this.provider.request({
        method: 'personal_sign',
        params: [message, account]
      });
      
      return {
        signature,
        message,
        timestamp: new Date(),
        chainId,
        address: account!
      };
    } catch (error) {
      throw new Error(`Message signing failed: ${error.message}`);
    }
  }
  
  public async signPersonalMessage(message: string): Promise<WalletSignature> {
    return this.signMessage(message);
  }
  
  public async signTypedData(typedData: any): Promise<WalletSignature> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }
    
    const account = await this.getAccount();
    const chainId = await this.getChainId();
    
    try {
      const signature = await this.provider.request({
        method: 'eth_signTypedData_v4',
        params: [account, JSON.stringify(typedData)]
      });
      
      return {
        signature,
        message: JSON.stringify(typedData),
        timestamp: new Date(),
        chainId,
        address: account!
      };
    } catch (error) {
      throw new Error(`Typed data signing failed: ${error.message}`);
    }
  }
  
  public async getBalance(address?: string): Promise<WalletBalance> {
    const targetAddress = address || this.connectionState.account;
    if (!targetAddress) {
      throw new Error('No address available for balance query');
    }
    
    try {
      const chainId = await this.getChainId();
      const blockchain = this.getBlockchainFromChainId(chainId);
      
      // Default implementation - should be overridden by specific adapters
      const balance = await this.provider.request({
        method: 'eth_getBalance',
        params: [targetAddress, 'latest']
      });
      
      const formattedBalance = this.formatBalance(balance, 18);
      
      return {
        walletAddress: targetAddress,
        blockchain,
        network: this.config.network,
        nativeBalance: formattedBalance,
        tokenBalances: [],
        lastUpdated: new Date()
      };
    } catch (error) {
      throw new Error(`Failed to get balance: ${error.message}`);
    }
  }
  
  public async getBalances(addresses?: string[]): Promise<WalletBalance[]> {
    const targetAddresses = addresses || [this.connectionState.account].filter(Boolean) as string[];
    const balances: WalletBalance[] = [];
    
    for (const address of targetAddresses) {
      try {
        const balance = await this.getBalance(address);
        balances.push(balance);
      } catch (error) {
        this.emit('error', new Error(`Failed to get balance for ${address}: ${error.message}`));
      }
    }
    
    return balances;
  }
  
  public subscribeToBalance(address: string, callback: (balance: WalletBalance) => void): () => void {
    const intervalKey = `balance_${address}`;
    
    const unsubscribe = () => {
      if (this.balanceUpdateInterval) {
        clearInterval(this.balanceUpdateInterval);
        this.balanceUpdateInterval = undefined;
      }
      this.subscribers.delete(intervalKey);
    };
    
    // Start periodic balance updates
    this.balanceUpdateInterval = setInterval(async () => {
      try {
        const balance = await this.getBalance(address);
        callback(balance);
      } catch (error) {
        this.emit('error', new Error(`Balance update failed: ${error.message}`));
      }
    }, 30000); // Update every 30 seconds
    
    this.subscribers.set(intervalKey, unsubscribe);
    
    return unsubscribe;
  }
  
  public isAvailable(): boolean {
    // Default implementation - should be overridden by specific adapters
    return !!this.provider;
  }
  
  public getProviderInfo(): any {
    return {
      name: this.name,
      version: this.version,
      isConnected: this.isConnected(),
      account: this.connectionState.account,
      chainId: this.connectionState.chainId
    };
  }
  
  public validateAddress(address: string, blockchain: BlockchainType): boolean {
    // Basic address validation - should be overridden for specific blockchains
    switch (blockchain) {
      case BlockchainType.ETHEREUM:
      case BlockchainType.POLYGON:
      case BlockchainType.BSC:
        return /^0x[a-fA-F0-9]{40}$/.test(address);
      case BlockchainType.BITCOIN:
        return /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$|^bc1[a-z0-9]{39,59}$/.test(address);
      default:
        return false;
    }
  }
  
  public formatAddress(address: string): string {
    if (!address) return '';
    if (address.length <= 10) return address;
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  }
  
  public formatBalance(balance: string, decimals: number = 18): string {
    if (!balance) return '0';
    
    try {
      const num = parseFloat(balance) / Math.pow(10, decimals);
      return num.toFixed(6);
    } catch {
      return balance;
    }
  }
  
  public async destroy(): Promise<void> {
    // Clear all intervals and subscriptions
    if (this.balanceUpdateInterval) {
      clearInterval(this.balanceUpdateInterval);
      this.balanceUpdateInterval = undefined;
    }
    
    this.subscribers.forEach(unsubscribe => unsubscribe());
    this.subscribers.clear();
    
    // Remove all listeners
    this.removeAllListeners();
    
    // Disconnect if connected
    if (this.isConnected()) {
      await this.disconnect();
    }
  }
  
  // Protected helper methods
  protected updateConnectionState(updates: Partial<WalletConnectionState>): void {
    this.connectionState = {
      ...this.connectionState,
      ...updates
    };
  }
  
  protected getBlockchainFromChainId(chainId: string): BlockchainType {
    // Default mapping - should be overridden by specific adapters
    const chainMap: Record<string, BlockchainType> = {
      '1': BlockchainType.ETHEREUM,
      '137': BlockchainType.POLYGON,
      '56': BlockchainType.BSC,
      '80001': BlockchainType.POLYGON
    };
    
    return chainMap[chainId] || BlockchainType.ETHEREUM;
  }
  
  protected handleProviderError(error: any): never {
    const message = error?.message || error?.toString() || 'Unknown provider error';
    this.emit('error', new Error(`${this.name} provider error: ${message}`));
    throw new Error(`${this.name} provider error: ${message}`);
  }
  
  protected log(message: string, ...args: any[]): void {
    if (this.config.debug) {
      console.log(`[${this.name}] ${message}`, ...args);
    }
  }
}