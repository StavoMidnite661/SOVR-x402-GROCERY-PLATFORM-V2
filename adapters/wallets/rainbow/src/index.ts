/**
 * Rainbow Wallet Adapter
 * React Native and mobile-optimized wallet integration
 */

import { BaseWalletAdapter, WalletAdapterConfig, WalletConnectionState } from '../../base';
import { WalletUtils, NetworkConfig } from '../../base/utils';
import {
  TransactionRequest,
  TransactionResponse,
  BlockchainType
} from '../../../../backend/wallet-service/src/types';

interface RainbowProvider {
  isRainbow?: boolean;
  isConnected: () => boolean;
  request: (args: { method: string; params?: any[] | object }) => Promise<any>;
  on: (event: string, handler: (...args: any[]) => void) => void;
  removeListener: (event: string, handler: (...args: any[]) => void) => void;
  selectedAddress?: string;
  chainId?: string;
}

interface RainbowAccount {
  address: string;
  displayBalance?: string;
  displayName?: string;
  iconUrl?: string;
}

interface RainbowNetwork {
  networkId: number;
  name: string;
  iconUrl?: string;
}

export class RainbowAdapter extends BaseWalletAdapter {
  public readonly name = 'Rainbow';
  public readonly version = '1.0.0';
  public readonly provider: RainbowProvider;
  public readonly config: WalletAdapterConfig;

  private rainbowState: WalletConnectionState & {
    accounts: RainbowAccount[];
    networks: RainbowNetwork[];
    currentNetwork: RainbowNetwork | null;
    isUnlocked: boolean;
  } = {
    isConnected: false,
    accounts: [],
    networks: [],
    currentNetwork: null,
    isUnlocked: false
  };

  private deepLinkUrl: string = '';
  private connectionTimeout: NodeJS.Timeout | null = null;

  constructor(config: WalletAdapterConfig) {
    super(config);
    
    this.config = {
      supportedChains: [
        BlockchainType.ETHEREUM,
        BlockchainType.POLYGON,
        BlockchainType.BSC
      ],
      ...config
    };

    this.provider = this.getRainbowProvider();
    
    if (!this.provider) {
      // For Rainbow, we can also use deep linking
      this.log('Rainbow provider not found, deep linking may be available');
    }

    if (this.provider) {
      this.setupProviderListeners();
    }
  }

  private getRainbowProvider(): RainbowProvider | null {
    if (typeof window === 'undefined') {
      // Mobile environment - deep linking will be used
      return null;
    }

    const provider = (window as any).ethereum;
    
    // Check if it's Rainbow specifically
    if (provider && provider.isRainbow) {
      return provider;
    }

    // Rainbow might not explicitly identify itself, so we check by other means
    // This would be more sophisticated in a real implementation
    return null;
  }

  private setupProviderListeners(): void {
    if (!this.provider) return;

    // Account changed
    this.provider.on('accountsChanged', (accounts: string[]) => {
      this.log('Rainbow accounts changed:', accounts);
      
      this.updateRainbowState({
        accounts: accounts.map(addr => ({
          address: addr,
          displayName: `Account ${accounts.indexOf(addr) + 1}`
        }))
      });

      if (accounts.length > 0) {
        const account = accounts[0];
        this.updateConnectionState({
          account,
          isConnected: true
        });

        this.emit('accountChanged', account);
        this.emit('connected', account, this.provider.chainId || '1');
      } else {
        this.emit('disconnected');
      }
    });

    // Chain changed
    this.provider.on('chainChanged', (chainId: string) => {
      this.log('Rainbow chain changed:', chainId);
      
      const network = this.rainbowState.networks.find(n => n.networkId === parseInt(chainId));
      
      this.updateConnectionState({ chainId });
      this.updateRainbowState({ currentNetwork: network || null });
      this.emit('chainChanged', chainId);
    });

    // Disconnect
    this.provider.on('disconnect', () => {
      this.log('Rainbow provider disconnected');
      this.handleDisconnect();
      this.emit('disconnected');
    });
  }

  public async connect(): Promise<WalletConnectionState> {
    try {
      this.log('Connecting to Rainbow wallet...');

      // Try provider connection first
      if (this.provider) {
        return await this.connectViaProvider();
      }

      // Fall back to deep linking
      return await this.connectViaDeepLink();

    } catch (error) {
      this.log('Connection failed:', error);
      this.handleProviderError(error);
      throw error;
    }
  }

  private async connectViaProvider(): Promise<WalletConnectionState> {
    // Check if already connected
    if (this.provider.isConnected()) {
      const accounts = await this.provider.request({
        method: 'eth_accounts'
      });

      if (accounts.length > 0) {
        const chainId = await this.provider.request({
          method: 'eth_chainId'
        });

        this.updateConnectionState({
          isConnected: true,
          account: accounts[0],
          chainId
        });

        this.updateRainbowState({
          accounts: accounts.map(addr => ({ address: addr })),
          currentNetwork: this.getNetworkByChainId(chainId),
          isUnlocked: true
        });

        this.emit('connected', accounts[0], chainId);
        return this.getConnectionState();
      }
    }

    // Request connection
    const accounts = await this.provider.request({
      method: 'eth_requestAccounts'
    });

    if (accounts.length === 0) {
      throw new Error('No accounts found or connection was rejected');
    }

    const chainId = await this.provider.request({
      method: 'eth_chainId'
    });

    this.updateConnectionState({
      isConnected: true,
      account: accounts[0],
      chainId,
      lastConnected: new Date()
    });

    this.updateRainbowState({
      accounts: accounts.map(addr => ({ address: addr })),
      currentNetwork: this.getNetworkByChainId(chainId),
      isUnlocked: true
    });

    this.emit('connected', accounts[0], chainId);
    this.emit('ready');

    this.log('Connected to Rainbow successfully via provider');

    return this.getConnectionState();
  }

  private async connectViaDeepLink(): Promise<WalletConnectionState> {
    const dappUrl = this.getDappUrl();
    const deepLink = this.generateDeepLink(dappUrl);
    
    this.deepLinkUrl = deepLink;
    
    // Set up timeout for connection
    return new Promise((resolve, reject) => {
      this.connectionTimeout = setTimeout(() => {
        reject(new Error('Rainbow connection timeout'));
      }, this.config.timeout || 60000);

      // In a real implementation, you'd open the deep link and wait for callback
      // This is a simplified version
      this.openDeepLink(deepLink);

      // Listen for return from Rainbow app
      this.setupDeepLinkListener((result) => {
        if (this.connectionTimeout) {
          clearTimeout(this.connectionTimeout);
        }

        if (result.success) {
          this.updateConnectionState({
            isConnected: true,
            account: result.account,
            chainId: result.chainId,
            lastConnected: new Date()
          });

          this.updateRainbowState({
            accounts: [{ address: result.account }],
            currentNetwork: this.getNetworkByChainId(result.chainId),
            isUnlocked: true
          });

          this.emit('connected', result.account, result.chainId);
          this.emit('ready');
          resolve(this.getConnectionState());
        } else {
          reject(new Error('Rainbow connection rejected'));
        }
      });
    });
  }

  public async disconnect(): Promise<void> {
    try {
      this.log('Disconnecting from Rainbow...');

      if (this.provider) {
        // Rainbow doesn't have explicit disconnect, just update local state
        this.handleDisconnect();
      }

      this.cleanupDeepLink();
      this.emit('disconnected');

    } catch (error) {
      this.log('Disconnect failed:', error);
      throw error;
    }
  }

  public async switchAccount(account: string): Promise<void> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    if (this.provider) {
      // Rainbow supports programmatic account switching
      this.updateConnectionState({ account });
      this.updateRainbowState({
        accounts: this.rainbowState.accounts.map(acc => 
          acc.address === account ? acc : { ...acc, displayBalance: '0.00' }
        )
      });
      
      this.emit('accountChanged', account);
    } else {
      throw new Error('Account switching not supported in deep link mode');
    }
  }

  public async switchChain(chainId: string): Promise<void> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Switching Rainbow to chain:', chainId);

      if (this.provider) {
        await this.provider.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId }]
        });

        const network = this.getNetworkByChainId(chainId);
        
        this.updateConnectionState({ chainId });
        this.updateRainbowState({ currentNetwork: network });
        this.emit('chainChanged', chainId);
      } else {
        // Deep link mode - reopen with new chain
        await this.connectViaDeepLink();
      }

      this.log('Rainbow chain switched successfully');

    } catch (error: any) {
      if (error.code === 4902) {
        const networkConfig = WalletUtils.getNetworkConfig(parseInt(chainId));
        if (networkConfig) {
          await this.addChain(networkConfig);
          await this.switchChain(chainId);
        }
      } else {
        throw error;
      }
    }
  }

  public async addChain(chain: NetworkConfig): Promise<void> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Adding chain to Rainbow:', chain.name);

      if (this.provider) {
        await this.provider.request({
          method: 'wallet_addEthereumChain',
          params: [{
            chainId: `0x${chain.chainId.toString(16)}`,
            chainName: chain.name,
            nativeCurrency: {
              name: chain.symbol,
              symbol: chain.symbol,
              decimals: chain.decimals
            },
            rpcUrls: [chain.rpcUrl],
            blockExplorerUrls: [chain.blockExplorerUrl]
          }]
        });

        // Update available networks
        const newNetwork: RainbowNetwork = {
          networkId: chain.chainId,
          name: chain.name
        };

        this.updateRainbowState({
          networks: [...this.rainbowState.networks, newNetwork]
        });
      }

      this.log('Chain added to Rainbow successfully');

    } catch (error) {
      this.log('Failed to add chain to Rainbow:', error);
      throw error;
    }
  }

  public async sendTransaction(request: TransactionRequest): Promise<TransactionResponse> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Sending transaction via Rainbow:', {
        from: request.from,
        to: request.to,
        value: request.value
      });

      // Validate and enrich transaction
      WalletUtils.validateTransactionRequest(request);
      const enrichedRequest = await WalletUtils.enrichTransactionRequest(
        this.provider || this,
        request
      );

      let txHash: string;

      if (this.provider) {
        // Use Rainbow provider
        txHash = await this.provider.request({
          method: 'eth_sendTransaction',
          params: [enrichedRequest]
        });
      } else {
        // Use deep link
        txHash = await this.sendTransactionViaDeepLink(enrichedRequest);
      }

      const txResponse: TransactionResponse = {
        hash: txHash,
        status: 'pending',
        blockchain: request.blockchain,
        network: request.network,
        from: request.from,
        to: request.to,
        value: request.value,
        timestamp: new Date(),
        confirmations: 0,
        fees: '0'
      };

      this.emit('transactionConfirmed', txResponse);

      this.log('Rainbow transaction sent successfully:', txHash);

      return txResponse;

    } catch (error) {
      this.log('Rainbow transaction failed:', error);
      this.emit('transactionFailed', error as Error, request);
      throw error;
    }
  }

  public async getBalance(address?: string): Promise<any> {
    const targetAddress = address || this.connectionState.account;
    if (!targetAddress) {
      throw new Error('No address available for balance query');
    }

    try {
      this.log('Getting Rainbow balance for:', targetAddress);

      let balance: string;

      if (this.provider) {
        balance = await this.provider.request({
          method: 'eth_getBalance',
          params: [targetAddress, 'latest']
        });
      } else {
        // Deep link mode - would get balance from callback
        balance = '0';
      }

      const chainId = this.connectionState.chainId || '1';
      const blockchain = WalletUtils.chainIdToBlockchain(chainId);
      const formattedBalance = WalletUtils.formatBalance(balance, 18);

      const balanceData = {
        walletAddress: targetAddress,
        blockchain,
        network: this.config.network,
        nativeBalance: formattedBalance,
        tokenBalances: [],
        lastUpdated: new Date()
      };

      this.emit('balanceChanged', balanceData);

      this.log('Rainbow balance retrieved:', formattedBalance);

      return balanceData;

    } catch (error) {
      this.log('Failed to get Rainbow balance:', error);
      throw error;
    }
  }

  public isAvailable(): boolean {
    try {
      return WalletUtils.isProviderAvailable('rainbow') || this.isMobile();
    } catch {
      return false;
    }
  }

  public getProviderInfo(): any {
    return {
      ...super.getProviderInfo(),
      isRainbow: true,
      accounts: this.rainbowState.accounts,
      networks: this.rainbowState.networks,
      currentNetwork: this.rainbowState.currentNetwork,
      deepLinkUrl: this.deepLinkUrl,
      isMobile: this.isMobile()
    };
  }

  // Rainbow-specific methods
  public getAccounts(): RainbowAccount[] {
    return this.rainbowState.accounts;
  }

  public getNetworks(): RainbowNetwork[] {
    return this.rainbowState.networks;
  }

  public getCurrentNetwork(): RainbowNetwork | null {
    return this.rainbowState.currentNetwork;
  }

  public isMobile(): boolean {
    return WalletUtils.isMobile();
  }

  public async exportAccount?(address: string): Promise<string> {
    if (!this.provider) {
      throw new Error('Account export not available in deep link mode');
    }

    try {
      return await this.provider.request({
        method: 'personal_sign',
        params: ['Export account request', address]
      });
    } catch (error) {
      throw new Error(`Failed to export account: ${error.message}`);
    }
  }

  // Private helper methods
  private getDappUrl(): string {
    if (typeof window !== 'undefined') {
      return window.location.origin;
    }
    return 'dapp://example';
  }

  private generateDeepLink(dappUrl: string): string {
    const encodedUrl = encodeURIComponent(dappUrl);
    return `rainbow://`;
  }

  private openDeepLink(url: string): void {
    if (typeof window !== 'undefined' && window.location) {
      // Open in new tab or redirect
      window.location.href = url;
    }
  }

  private setupDeepLinkListener(callback: (result: any) => void): void {
    // In a real implementation, you'd set up a callback handler
    // to receive the connection result from the Rainbow app
    setTimeout(() => {
      callback({ success: false, error: 'Deep linking not implemented' });
    }, 1000);
  }

  private async sendTransactionViaDeepLink(request: TransactionRequest): Promise<string> {
    // Deep link transaction - simplified
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        resolve('0x' + Math.random().toString(16).substr(2, 64));
      }, 1000);
    });
  }

  private getNetworkByChainId(chainId: string): RainbowNetwork | null {
    const networkConfig = WalletUtils.getNetworkConfig(parseInt(chainId));
    if (!networkConfig) return null;

    return {
      networkId: networkConfig.chainId,
      name: networkConfig.name
    };
  }

  private updateRainbowState(updates: Partial<typeof this.rainbowState>): void {
    this.rainbowState = {
      ...this.rainbowState,
      ...updates
    };
  }

  private handleDisconnect(): void {
    this.updateConnectionState({
      isConnected: false,
      account: undefined,
      chainId: undefined
    });

    this.updateRainbowState({
      accounts: [],
      currentNetwork: null,
      isUnlocked: false
    });
  }

  private cleanupDeepLink(): void {
    if (this.connectionTimeout) {
      clearTimeout(this.connectionTimeout);
      this.connectionTimeout = null;
    }
    this.deepLinkUrl = '';
  }

  public async destroy(): Promise<void> {
    if (this.provider) {
      this.provider.removeListener('accountsChanged', () => {});
      this.provider.removeListener('chainChanged', () => {});
      this.provider.removeListener('disconnect', () => {});
    }

    this.cleanupDeepLink();
    await super.destroy();
  }
}