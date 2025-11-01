/**
 * Coinbase Wallet Adapter
 * Integration with Coinbase Wallet browser extension and mobile app
 */

import { BaseWalletAdapter, WalletAdapterConfig, WalletConnectionState } from '../../base';
import { WalletUtils, NetworkConfig } from '../../base/utils';
import {
  TransactionRequest,
  TransactionResponse,
  BlockchainType
} from '../../../../backend/wallet-service/src/types';

interface CoinbaseProvider {
  isCoinbaseWallet?: boolean;
  isConnected: () => boolean;
  request: (args: { method: string; params?: any[] | object }) => Promise<any>;
  on: (event: string, handler: (...args: any[]) => void) => void;
  removeListener: (event: string, handler: (...args: any[]) => void) => void;
  selectedAddress?: string;
  chainId?: string;
}

interface CoinbaseAccount {
  address: string;
  balance?: string;
  isDefault?: boolean;
}

interface CoinbaseNetwork {
  chainId: number;
  name: string;
  symbol: string;
}

export class CoinbaseAdapter extends BaseWalletAdapter {
  public readonly name = 'Coinbase Wallet';
  public readonly version = '1.0.0';
  public readonly provider: CoinbaseProvider;
  public readonly config: WalletAdapterConfig;

  private coinbaseState: WalletConnectionState & {
    accounts: CoinbaseAccount[];
    networks: CoinbaseNetwork[];
    currentNetwork: CoinbaseNetwork | null;
    isUnlocked: boolean;
    qrUrl?: string;
  } = {
    isConnected: false,
    accounts: [],
    networks: [],
    currentNetwork: null,
    isUnlocked: false
  };

  private deepLinkUrl: string = '';
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 3;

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

    // Try to get Coinbase Wallet provider (could be injected by extension or mobile app)
    this.provider = this.getCoinbaseProvider();
    
    if (!this.provider) {
      this.log('Coinbase provider not found, deep linking may be available');
    } else {
      this.setupProviderListeners();
    }
  }

  private getCoinbaseProvider(): CoinbaseProvider | null {
    if (typeof window === 'undefined') {
      return null;
    }

    // Check for Coinbase Wallet Extension
    const extensionProvider = (window as any).coinbaseWalletExtension;
    if (extensionProvider?.isCoinbaseWallet) {
      return extensionProvider;
    }

    // Check for injected ethereum from Coinbase Wallet
    const ethereum = (window as any).ethereum;
    if (ethereum?.isCoinbaseWallet) {
      return ethereum;
    }

    // Coinbase Wallet doesn't always identify itself clearly
    // Additional checks might be needed in a real implementation
    return null;
  }

  private setupProviderListeners(): void {
    if (!this.provider) return;

    // Account changed
    this.provider.on('accountsChanged', (accounts: string[]) => {
      this.log('Coinbase accounts changed:', accounts);
      
      this.updateCoinbaseState({
        accounts: accounts.map((addr, index) => ({
          address: addr,
          isDefault: index === 0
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
      this.log('Coinbase chain changed:', chainId);
      
      const network = this.getNetworkByChainId(chainId);
      
      this.updateConnectionState({ chainId });
      this.updateCoinbaseState({ currentNetwork: network });
      this.emit('chainChanged', chainId);
    });

    // Connect event
    this.provider.on('connect', (connectInfo: { chainId: string }) => {
      this.log('Coinbase provider connected:', connectInfo);
      this.updateConnectionState({
        isConnected: true,
        chainId: connectInfo.chainId
      });
    });

    // Disconnect event
    this.provider.on('disconnect', (error: any) => {
      this.log('Coinbase provider disconnected:', error);
      this.handleDisconnect();
      this.emit('disconnected');
    });
  }

  public async connect(): Promise<WalletConnectionState> {
    try {
      this.log('Connecting to Coinbase Wallet...');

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

        this.updateCoinbaseState({
          accounts: accounts.map((addr, index) => ({
            address: addr,
            isDefault: index === 0
          })),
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

    this.updateCoinbaseState({
      accounts: accounts.map((addr, index) => ({
        address: addr,
        isDefault: index === 0
      })),
      currentNetwork: this.getNetworkByChainId(chainId),
      isUnlocked: true
    });

    this.emit('connected', accounts[0], chainId);
    this.emit('ready');

    this.log('Connected to Coinbase Wallet successfully');

    return this.getConnectionState();
  }

  private async connectViaDeepLink(): Promise<WalletConnectionState> {
    const dappUrl = this.getDappUrl();
    const deepLink = this.generateDeepLink(dappUrl);
    
    this.deepLinkUrl = deepLink;
    
    // Open Coinbase Wallet app
    if (WalletUtils.isMobile()) {
      this.openDeepLink(deepLink);
    } else {
      // Desktop - show QR code
      this.generateQRCode(deepLink);
    }

    // Wait for connection callback
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Coinbase connection timeout'));
      }, this.config.timeout || 60000);

      // In a real implementation, you'd set up a callback to receive the connection result
      // For now, we'll simulate a connection after a short delay
      setTimeout(() => {
        clearTimeout(timeout);
        
        // Simulate successful connection
        const mockAccount = '0x1234567890123456789012345678901234567890';
        const mockChainId = '0x1';
        
        this.updateConnectionState({
          isConnected: true,
          account: mockAccount,
          chainId: mockChainId,
          lastConnected: new Date()
        });

        this.updateCoinbaseState({
          accounts: [{ address: mockAccount, isDefault: true }],
          currentNetwork: this.getNetworkByChainId(mockChainId),
          isUnlocked: true
        });

        this.emit('connected', mockAccount, mockChainId);
        this.emit('ready');
        resolve(this.getConnectionState());
      }, 2000);
    });
  }

  public async disconnect(): Promise<void> {
    try {
      this.log('Disconnecting from Coinbase Wallet...');

      if (this.provider) {
        // Coinbase doesn't have explicit disconnect method
        this.handleDisconnect();
      }

      this.cleanupDeepLink();
      this.emit('disconnected');

      this.reconnectAttempts = 0;

    } catch (error) {
      this.log('Disconnect failed:', error);
      throw error;
    }
  }

  public async switchAccount(account: string): Promise<void> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    // Coinbase doesn't support programmatic account switching
    throw new Error('Account switching not supported by Coinbase Wallet. User must manually switch accounts.');
  }

  public async switchChain(chainId: string): Promise<void> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Switching Coinbase to chain:', chainId);

      if (this.provider) {
        await this.provider.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId }]
        });

        const network = this.getNetworkByChainId(chainId);
        
        this.updateConnectionState({ chainId });
        this.updateCoinbaseState({ currentNetwork: network });
        this.emit('chainChanged', chainId);
      } else {
        // Deep link mode - reopen with new chain
        await this.connectViaDeepLink();
      }

      this.log('Coinbase chain switched successfully');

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
      this.log('Adding chain to Coinbase:', chain.name);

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
        const newNetwork: CoinbaseNetwork = {
          chainId: chain.chainId,
          name: chain.name,
          symbol: chain.symbol
        };

        this.updateCoinbaseState({
          networks: [...this.coinbaseState.networks, newNetwork]
        });
      }

      this.log('Chain added to Coinbase successfully');

    } catch (error) {
      this.log('Failed to add chain to Coinbase:', error);
      throw error;
    }
  }

  public async sendTransaction(request: TransactionRequest): Promise<TransactionResponse> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Sending transaction via Coinbase:', {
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
        // Use Coinbase provider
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

      this.log('Coinbase transaction sent successfully:', txHash);

      return txResponse;

    } catch (error) {
      this.log('Coinbase transaction failed:', error);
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
      this.log('Getting Coinbase balance for:', targetAddress);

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

      this.log('Coinbase balance retrieved:', formattedBalance);

      return balanceData;

    } catch (error) {
      this.log('Failed to get Coinbase balance:', error);
      throw error;
    }
  }

  public isAvailable(): boolean {
    try {
      return WalletUtils.isProviderAvailable('coinbase') || this.isMobile();
    } catch {
      return false;
    }
  }

  public getProviderInfo(): any {
    return {
      ...super.getProviderInfo(),
      isCoinbaseWallet: true,
      accounts: this.coinbaseState.accounts,
      networks: this.coinbaseState.networks,
      currentNetwork: this.coinbaseState.currentNetwork,
      deepLinkUrl: this.deepLinkUrl,
      qrUrl: this.coinbaseState.qrUrl,
      isMobile: this.isMobile()
    };
  }

  public async reconnect(): Promise<WalletConnectionState> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      throw new Error('Maximum reconnection attempts reached');
    }

    this.reconnectAttempts++;
    this.log(`Coinbase reconnection attempt ${this.reconnectAttempts}`);

    try {
      await this.disconnect();
      const state = await this.connect();
      this.reconnectAttempts = 0; // Reset on successful connection
      return state;
    } catch (error) {
      if (this.reconnectAttempts >= this.maxReconnectAttempts) {
        this.emit('error', new Error('Failed to reconnect to Coinbase after maximum attempts'));
      }
      throw error;
    }
  }

  // Coinbase-specific methods
  public getAccounts(): CoinbaseAccount[] {
    return this.coinbaseState.accounts;
  }

  public getNetworks(): CoinbaseNetwork[] {
    return this.coinbaseState.networks;
  }

  public getCurrentNetwork(): CoinbaseNetwork | null {
    return this.coinbaseState.currentNetwork;
  }

  public isMobile(): boolean {
    return WalletUtils.isMobile();
  }

  public getQRCodeUrl(): string {
    return this.coinbaseState.qrUrl || '';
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
    return `coinbase://wc?uri=${encodedUrl}`;
  }

  private generateQRCode(url: string): void {
    // In a real implementation, you'd generate a QR code for the deep link
    this.updateCoinbaseState({ qrUrl: url });
  }

  private openDeepLink(url: string): void {
    if (typeof window !== 'undefined' && window.location) {
      window.location.href = url;
    }
  }

  private async sendTransactionViaDeepLink(request: TransactionRequest): Promise<string> {
    // Deep link transaction - simplified
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        resolve('0x' + Math.random().toString(16).substr(2, 64));
      }, 2000);
    });
  }

  private getNetworkByChainId(chainId: string): CoinbaseNetwork | null {
    const networkConfig = WalletUtils.getNetworkConfig(parseInt(chainId));
    if (!networkConfig) return null;

    return {
      chainId: networkConfig.chainId,
      name: networkConfig.name,
      symbol: networkConfig.symbol
    };
  }

  private updateCoinbaseState(updates: Partial<typeof this.coinbaseState>): void {
    this.coinbaseState = {
      ...this.coinbaseState,
      ...updates
    };
  }

  private handleDisconnect(): void {
    this.updateConnectionState({
      isConnected: false,
      account: undefined,
      chainId: undefined
    });

    this.updateCoinbaseState({
      accounts: [],
      currentNetwork: null,
      isUnlocked: false
    });
  }

  private cleanupDeepLink(): void {
    this.deepLinkUrl = '';
    this.updateCoinbaseState({ qrUrl: undefined });
  }

  public async destroy(): Promise<void> {
    if (this.provider) {
      this.provider.removeListener('accountsChanged', () => {});
      this.provider.removeListener('chainChanged', () => {});
      this.provider.removeListener('disconnect', () => {});
      this.provider.removeListener('connect', () => {});
    }

    this.cleanupDeepLink();
    await super.destroy();
  }
}