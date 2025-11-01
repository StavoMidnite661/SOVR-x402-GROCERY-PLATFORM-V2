/**
 * Wallet Adapters Index
 * Unified interface for all supported wallet adapters
 */

import { WalletAdapter, WalletAdapterConfig } from '../base';
import { MetaMaskAdapter } from './metamask/src';
import { WalletConnectAdapter } from './walletconnect/src';
import { RainbowAdapter } from './rainbow/src';
import { CoinbaseAdapter } from './coinbase/src';
import { TrustAdapter } from './trust/src';
import { PhantomAdapter } from './phantom/src';

// Re-export types
export {
  WalletAdapter,
  WalletAdapterConfig,
  WalletConnectionState,
  WalletAdapterEvents,
  WalletSignature
} from '../base';

// Re-export utils
export * from '../base/utils';

// Re-export specific adapters
export { MetaMaskAdapter } from './metamask/src';
export { WalletConnectAdapter } from './walletconnect/src';
export { RainbowAdapter } from './rainbow/src';
export { CoinbaseAdapter } from './coinbase/src';
export { TrustAdapter } from './trust/src';
export { PhantomAdapter } from './phantom/src';

export interface AdapterCreationOptions extends WalletAdapterConfig {
  // Additional options specific to adapter creation
  priority?: 'metamask' | 'walletconnect' | 'rainbow' | 'coinbase' | 'trust' | 'phantom' | 'auto';
  fallbackEnabled?: boolean;
  autoDetect?: boolean;
}

export type WalletType = 
  | 'metamask'
  | 'walletconnect'
  | 'rainbow'
  | 'coinbase'
  | 'trust'
  | 'phantom'
  | 'all';

/**
 * Wallet Adapter Factory
 * Creates and manages wallet adapters
 */
export class WalletAdapterFactory {
  private static adapters: Map<WalletType, WalletAdapter> = new Map();

  /**
   * Create a specific wallet adapter
   */
  public static createAdapter(
    walletType: WalletType,
    config: AdapterCreationOptions
  ): WalletAdapter {
    switch (walletType) {
      case 'metamask':
        return new MetaMaskAdapter(config);
      
      case 'walletconnect':
        if (!config.projectConfig) {
          throw new Error('WalletConnect requires projectConfig');
        }
        return new WalletConnectAdapter({
          ...config,
          projectConfig: config.projectConfig
        });
      
      case 'rainbow':
        return new RainbowAdapter(config);
      
      case 'coinbase':
        return new CoinbaseAdapter(config);
      
      case 'trust':
        return new TrustAdapter(config);
      
      case 'phantom':
        return new PhantomAdapter(config);
      
      default:
        throw new Error(`Unsupported wallet type: ${walletType}`);
    }
  }

  /**
   * Auto-detect and create available wallet adapters
   */
  public static async autoDetect(
    config: AdapterCreationOptions
  ): Promise<WalletAdapter[]> {
    const availableAdapters: WalletAdapter[] = [];

    const walletTypes: WalletType[] = [
      'metamask',
      'coinbase',
      'trust',
      'phantom',
      'rainbow',
      'walletconnect'
    ];

    for (const walletType of walletTypes) {
      try {
        const adapter = this.createAdapter(walletType, config);
        
        if (adapter.isAvailable()) {
          availableAdapters.push(adapter);
          this.adapters.set(walletType, adapter);
        }
      } catch (error) {
        // Adapter not available, continue
        continue;
      }
    }

    return availableAdapters;
  }

  /**
   * Get or create an adapter
   */
  public static getOrCreateAdapter(
    walletType: WalletType,
    config: AdapterCreationOptions
  ): WalletAdapter {
    if (this.adapters.has(walletType)) {
      return this.adapters.get(walletType)!;
    }

    const adapter = this.createAdapter(walletType, config);
    this.adapters.set(walletType, adapter);
    return adapter;
  }

  /**
   * Get all created adapters
   */
  public static getAdapters(): WalletAdapter[] {
    return Array.from(this.adapters.values());
  }

  /**
   * Get adapters by type
   */
  public static getAdaptersByType(walletType: WalletType): WalletAdapter[] {
    return Array.from(this.adapters.values()).filter(
      adapter => adapter.name.toLowerCase().includes(walletType)
    );
  }

  /**
   * Remove an adapter
   */
  public static removeAdapter(walletType: WalletType): boolean {
    const adapter = this.adapters.get(walletType);
    if (adapter) {
      this.adapters.delete(walletType);
      return true;
    }
    return false;
  }

  /**
   * Clear all adapters
   */
  public static clearAdapters(): void {
    this.adapters.clear();
  }

  /**
   * Check if adapter is available
   */
  public static isAdapterAvailable(walletType: WalletType): boolean {
    const adapter = this.adapters.get(walletType);
    return adapter ? adapter.isAvailable() : false;
  }

  /**
   * Get best available adapter
   */
  public static async getBestAdapter(
    config: AdapterCreationOptions
  ): Promise<WalletAdapter | null> {
    const availableAdapters = await this.autoDetect(config);
    
    if (availableAdapters.length === 0) {
      return null;
    }

    // Sort by priority if specified
    if (config.priority && config.priority !== 'auto') {
      const priorityAdapter = availableAdapters.find(
        adapter => adapter.name.toLowerCase().includes(config.priority!)
      );
      if (priorityAdapter) {
        return priorityAdapter;
      }
    }

    // Return first available adapter
    return availableAdapters[0];
  }

  /**
   * Connect to the best available wallet
   */
  public static async connectBestWallet(
    config: AdapterCreationOptions
  ): Promise<{
    adapter: WalletAdapter;
    connectionState: any;
  }> {
    const adapter = await this.getBestAdapter(config);
    
    if (!adapter) {
      throw new Error('No wallet adapters available');
    }

    try {
      const connectionState = await adapter.connect();
      return { adapter, connectionState };
    } catch (error) {
      // Try fallback adapters if enabled
      if (config.fallbackEnabled !== false) {
        const allAdapters = await this.autoDetect(config);
        
        for (const fallbackAdapter of allAdapters) {
          if (fallbackAdapter === adapter) continue;
          
          try {
            const connectionState = await fallbackAdapter.connect();
            return { adapter: fallbackAdapter, connectionState };
          } catch {
            continue;
          }
        }
      }
      
      throw error;
    }
  }
}

/**
 * Convenience function to create a MetaMask adapter
 */
export function createMetaMaskAdapter(config: WalletAdapterConfig): MetaMaskAdapter {
  return new MetaMaskAdapter(config);
}

/**
 * Convenience function to create a WalletConnect adapter
 */
export function createWalletConnectAdapter(
  config: WalletAdapterConfig & { projectConfig: any }
): WalletConnectAdapter {
  return new WalletConnectAdapter(config);
}

/**
 * Convenience function to create a Rainbow adapter
 */
export function createRainbowAdapter(config: WalletAdapterConfig): RainbowAdapter {
  return new RainbowAdapter(config);
}

/**
 * Convenience function to create a Coinbase adapter
 */
export function createCoinbaseAdapter(config: WalletAdapterConfig): CoinbaseAdapter {
  return new CoinbaseAdapter(config);
}

/**
 * Convenience function to create a Trust adapter
 */
export function createTrustAdapter(config: WalletAdapterConfig): TrustAdapter {
  return new TrustAdapter(config);
}

/**
 * Convenience function to create a Phantom adapter
 */
export function createPhantomAdapter(config: WalletAdapterConfig): PhantomAdapter {
  return new PhantomAdapter(config);
}

/**
 * Universal wallet connection manager
 */
export class UniversalWalletManager {
  private adapters: Map<WalletType, WalletAdapter> = new Map();
  private currentAdapter: WalletAdapter | null = null;
  private config: AdapterCreationOptions;

  constructor(config: AdapterCreationOptions) {
    this.config = config;
  }

  /**
   * Initialize all available adapters
   */
  public async initialize(): Promise<WalletType[]> {
    const availableAdapters = await WalletAdapterFactory.autoDetect(this.config);
    const walletTypes: WalletType[] = [];

    for (const adapter of availableAdapters) {
      const walletType = this.getWalletTypeFromAdapter(adapter);
      this.adapters.set(walletType, adapter);
      walletTypes.push(walletType);
    }

    return walletTypes;
  }

  /**
   * Connect to a specific wallet
   */
  public async connect(walletType: WalletType): Promise<{
    adapter: WalletAdapter;
    connectionState: any;
  }> {
    const adapter = this.adapters.get(walletType);
    if (!adapter) {
      throw new Error(`Adapter for ${walletType} not available`);
    }

    try {
      const connectionState = await adapter.connect();
      this.currentAdapter = adapter;
      return { adapter, connectionState };
    } catch (error) {
      throw new Error(`Failed to connect to ${walletType}: ${error.message}`);
    }
  }

  /**
   * Connect to the best available wallet
   */
  public async connectBest(): Promise<{
    adapter: WalletAdapter;
    connectionState: any;
  }> {
    return await WalletAdapterFactory.connectBestWallet(this.config);
  }

  /**
   * Get current adapter
   */
  public getCurrentAdapter(): WalletAdapter | null {
    return this.currentAdapter;
  }

  /**
   * Get all available adapters
   */
  public getAvailableAdapters(): { type: WalletType; adapter: WalletAdapter }[] {
    return Array.from(this.adapters.entries()).map(([type, adapter]) => ({
      type,
      adapter
    }));
  }

  /**
   * Check if a wallet type is available
   */
  public isAvailable(walletType: WalletType): boolean {
    return this.adapters.has(walletType);
  }

  /**
   * Get all available wallet types
   */
  public getAvailableTypes(): WalletType[] {
    return Array.from(this.adapters.keys());
  }

  /**
   * Switch to a different adapter
   */
  public async switchAdapter(walletType: WalletType): Promise<{
    adapter: WalletAdapter;
    connectionState: any;
  }> {
    // Disconnect current adapter
    if (this.currentAdapter) {
      try {
        await this.currentAdapter.disconnect();
      } catch (error) {
        // Ignore disconnect errors
      }
    }

    // Connect to new adapter
    return await this.connect(walletType);
  }

  /**
   * Disconnect current adapter
   */
  public async disconnect(): Promise<void> {
    if (this.currentAdapter) {
      await this.currentAdapter.disconnect();
      this.currentAdapter = null;
    }
  }

  /**
   * Destroy all adapters
   */
  public async destroy(): Promise<void> {
    for (const adapter of this.adapters.values()) {
      try {
        await adapter.destroy();
      } catch (error) {
        // Ignore destroy errors
      }
    }

    this.adapters.clear();
    this.currentAdapter = null;
  }

  private getWalletTypeFromAdapter(adapter: WalletAdapter): WalletType {
    const name = adapter.name.toLowerCase();
    
    if (name.includes('metamask')) return 'metamask';
    if (name.includes('walletconnect')) return 'walletconnect';
    if (name.includes('rainbow')) return 'rainbow';
    if (name.includes('coinbase')) return 'coinbase';
    if (name.includes('trust')) return 'trust';
    if (name.includes('phantom')) return 'phantom';
    
    throw new Error(`Unknown wallet adapter: ${adapter.name}`);
  }
}

/**
 * Default export with all functionality
 */
export default {
  // Factory methods
  WalletAdapterFactory,
  UniversalWalletManager,
  
  // Individual adapter constructors
  createMetaMaskAdapter,
  createWalletConnectAdapter,
  createRainbowAdapter,
  createCoinbaseAdapter,
  createTrustAdapter,
  createPhantomAdapter,
  
  // Individual adapters
  MetaMaskAdapter,
  WalletConnectAdapter,
  RainbowAdapter,
  CoinbaseAdapter,
  TrustAdapter,
  PhantomAdapter
};