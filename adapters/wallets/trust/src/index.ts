/**
 * Trust Wallet Adapter
 * Integration with Trust Wallet browser extension and mobile app
 */

import { BaseWalletAdapter, WalletAdapterConfig, WalletConnectionState } from '../../base';
import { WalletUtils, NetworkConfig } from '../../base/utils';
import {
  TransactionRequest,
  TransactionResponse,
  BlockchainType
} from '../../../../backend/wallet-service/src/types';

interface TrustProvider {
  isTrustWallet?: boolean;
  isConnected: () => boolean;
  request: (args: { method: string; params?: any[] | object }) => Promise<any>;
  on: (event: string, handler: (...args: any[]) => void) => void;
  removeListener: (event: string, handler: (...args: any[]) => void) => void;
  selectedAddress?: string;
  chainId?: string;
}

interface TrustAccount {
  address: string;
  balance?: string;
  isDefault?: boolean;
}

interface TrustNetwork {
  chainId: number;
  name: string;
  symbol: string;
  blockExplorerUrl?: string;
}

interface TrustToken {
  contractAddress: string;
  symbol: string;
  name: string;
  decimals: number;
  balance: string;
}

export class TrustAdapter extends BaseWalletAdapter {
  public readonly name = 'Trust Wallet';
  public readonly version = '1.0.0';
  public readonly provider: TrustProvider;
  public readonly config: WalletAdapterConfig;

  private trustState: WalletConnectionState & {
    accounts: TrustAccount[];
    networks: TrustNetwork[];
    currentNetwork: TrustNetwork | null;
    isUnlocked: boolean;
    tokens: TrustToken[];
    qrUrl?: string;
  } = {
    isConnected: false,
    accounts: [],
    networks: [],
    currentNetwork: null,
    isUnlocked: false,
    tokens: []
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

    // Initialize Trust Wallet provider
    this.provider = this.getTrustProvider();
    
    if (!this.provider) {
      this.log('Trust provider not found, deep linking may be available');
    } else {
      this.setupProviderListeners();
    }
  }

  private getTrustProvider(): TrustProvider | null {
    if (typeof window === 'undefined') {
      return null;
    }

    // Check for Trust Wallet Extension
    const extensionProvider = (window as any).trustWallet;
    if (extensionProvider?.isTrustWallet) {
      return extensionProvider;
    }

    // Check for injected ethereum from Trust Wallet
    const ethereum = (window as any).ethereum;
    if (ethereum?.isTrustWallet) {
      return ethereum;
    }

    // Trust Wallet might not always identify itself clearly
    // Additional detection methods might be needed
    return null;
  }

  private setupProviderListeners(): void {
    if (!this.provider) return;

    // Account changed
    this.provider.on('accountsChanged', (accounts: string[]) => {
      this.log('Trust accounts changed:', accounts);
      
      this.updateTrustState({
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
      this.log('Trust chain changed:', chainId);
      
      const network = this.getNetworkByChainId(chainId);
      
      this.updateConnectionState({ chainId });
      this.updateTrustState({ currentNetwork: network });
      this.emit('chainChanged', chainId);
    });

    // Connect event
    this.provider.on('connect', (connectInfo: { chainId: string }) => {
      this.log('Trust provider connected:', connectInfo);
      this.updateConnectionState({
        isConnected: true,
        chainId: connectInfo.chainId
      });
    });

    // Disconnect event
    this.provider.on('disconnect', (error: any) => {
      this.log('Trust provider disconnected:', error);
      this.handleDisconnect();
      this.emit('disconnected');
    });
  }

  public async connect(): Promise<WalletConnectionState> {
    try {
      this.log('Connecting to Trust Wallet...');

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

        this.updateTrustState({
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

    this.updateTrustState({
      accounts: accounts.map((addr, index) => ({
        address: addr,
        isDefault: index === 0
      })),
      currentNetwork: this.getNetworkByChainId(chainId),
      isUnlocked: true
    });

    this.emit('connected', accounts[0], chainId);
    this.emit('ready');

    this.log('Connected to Trust Wallet successfully');

    return this.getConnectionState();
  }

  private async connectViaDeepLink(): Promise<WalletConnectionState> {
    const dappUrl = this.getDappUrl();
    const deepLink = this.generateDeepLink(dappUrl);
    
    this.deepLinkUrl = deepLink;
    
    // Open Trust Wallet app or show QR code
    if (WalletUtils.isMobile()) {
      this.openDeepLink(deepLink);
    } else {
      this.generateQRCode(deepLink);
    }

    // Wait for connection callback
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Trust connection timeout'));
      }, this.config.timeout || 60000);

      // Simulate connection for demo purposes
      setTimeout(() => {
        clearTimeout(timeout);
        
        const mockAccount = '0x9876543210987654321098765432109876543210';
        const mockChainId = '0x1';
        
        this.updateConnectionState({
          isConnected: true,
          account: mockAccount,
          chainId: mockChainId,
          lastConnected: new Date()
        });

        this.updateTrustState({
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
      this.log('Disconnecting from Trust Wallet...');

      if (this.provider) {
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

    // Trust doesn't support programmatic account switching
    throw new Error('Account switching not supported by Trust Wallet. User must manually switch accounts.');
  }

  public async switchChain(chainId: string): Promise<void> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Switching Trust to chain:', chainId);

      if (this.provider) {
        await this.provider.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId }]
        });

        const network = this.getNetworkByChainId(chainId);
        
        this.updateConnectionState({ chainId });
        this.updateTrustState({ currentNetwork: network });
        this.emit('chainChanged', chainId);
      } else {
        await this.connectViaDeepLink();
      }

      this.log('Trust chain switched successfully');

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
      this.log('Adding chain to Trust:', chain.name);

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
        const newNetwork: TrustNetwork = {
          chainId: chain.chainId,
          name: chain.name,
          symbol: chain.symbol,
          blockExplorerUrl: chain.blockExplorerUrl
        };

        this.updateTrustState({
          networks: [...this.trustState.networks, newNetwork]
        });
      }

      this.log('Chain added to Trust successfully');

    } catch (error) {
      this.log('Failed to add chain to Trust:', error);
      throw error;
    }
  }

  public async sendTransaction(request: TransactionRequest): Promise<TransactionResponse> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Sending transaction via Trust:', {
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
        txHash = await this.provider.request({
          method: 'eth_sendTransaction',
          params: [enrichedRequest]
        });
      } else {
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

      this.log('Trust transaction sent successfully:', txHash);

      return txResponse;

    } catch (error) {
      this.log('Trust transaction failed:', error);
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
      this.log('Getting Trust balance for:', targetAddress);

      let balance: string;

      if (this.provider) {
        balance = await this.provider.request({
          method: 'eth_getBalance',
          params: [targetAddress, 'latest']
        });
      } else {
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
        tokenBalances: this.trustState.tokens,
        lastUpdated: new Date()
      };

      this.emit('balanceChanged', balanceData);

      this.log('Trust balance retrieved:', formattedBalance);

      return balanceData;

    } catch (error) {
      this.log('Failed to get Trust balance:', error);
      throw error;
    }
  }

  public async getTokenBalances(address?: string): Promise<TrustToken[]> {
    const targetAddress = address || this.connectionState.account;
    if (!targetAddress) {
      throw new Error('No address available for token balance query');
    }

    try {
      this.log('Getting Trust token balances for:', targetAddress);

      // In a real implementation, you'd query token contracts
      // For now, return mock data
      const mockTokens: TrustToken[] = [
        {
          contractAddress: '0xa0b86a33e6789d168cf97d30a06a7c68c1a2b7e8',
          symbol: 'USDC',
          name: 'USD Coin',
          decimals: 6,
          balance: '1000000' // $1.00
        }
      ];

      this.updateTrustState({ tokens: mockTokens });
      return mockTokens;

    } catch (error) {
      this.log('Failed to get Trust token balances:', error);
      throw error;
    }
  }

  public isAvailable(): boolean {
    try {
      return WalletUtils.isProviderAvailable('trust') || this.isMobile();
    } catch {
      return false;
    }
  }

  public getProviderInfo(): any {
    return {
      ...super.getProviderInfo(),
      isTrustWallet: true,
      accounts: this.trustState.accounts,
      networks: this.trustState.networks,
      currentNetwork: this.trustState.currentNetwork,
      tokens: this.trustState.tokens,
      deepLinkUrl: this.deepLinkUrl,
      qrUrl: this.trustState.qrUrl,
      isMobile: this.isMobile()
    };
  }

  public async reconnect(): Promise<WalletConnectionState> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      throw new Error('Maximum reconnection attempts reached');
    }

    this.reconnectAttempts++;
    this.log(`Trust reconnection attempt ${this.reconnectAttempts}`);

    try {
      await this.disconnect();
      const state = await this.connect();
      this.reconnectAttempts = 0;
      return state;
    } catch (error) {
      if (this.reconnectAttempts >= this.maxReconnectAttempts) {
        this.emit('error', new Error('Failed to reconnect to Trust after maximum attempts'));
      }
      throw error;
    }
  }

  // Trust-specific methods
  public getAccounts(): TrustAccount[] {
    return this.trustState.accounts;
  }

  public getNetworks(): TrustNetwork[] {
    return this.trustState.networks;
  }

  public getCurrentNetwork(): TrustNetwork | null {
    return this.trustState.currentNetwork;
  }

  public getTokens(): TrustToken[] {
    return this.trustState.tokens;
  }

  public isMobile(): boolean {
    return WalletUtils.isMobile();
  }

  public getQRCodeUrl(): string {
    return this.trustState.qrUrl || '';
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
    return `trust://wc?uri=${encodedUrl}`;
  }

  private generateQRCode(url: string): void {
    this.updateTrustState({ qrUrl: url });
  }

  private openDeepLink(url: string): void {
    if (typeof window !== 'undefined' && window.location) {
      window.location.href = url;
    }
  }

  private async sendTransactionViaDeepLink(request: TransactionRequest): Promise<string> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        resolve('0x' + Math.random().toString(16).substr(2, 64));
      }, 2000);
    });
  }

  private getNetworkByChainId(chainId: string): TrustNetwork | null {
    const networkConfig = WalletUtils.getNetworkConfig(parseInt(chainId));
    if (!networkConfig) return null;

    return {
      chainId: networkConfig.chainId,
      name: networkConfig.name,
      symbol: networkConfig.symbol,
      blockExplorerUrl: networkConfig.blockExplorerUrl
    };
  }

  private updateTrustState(updates: Partial<typeof this.trustState>): void {
    this.trustState = {
      ...this.trustState,
      ...updates
    };
  }

  private handleDisconnect(): void {
    this.updateConnectionState({
      isConnected: false,
      account: undefined,
      chainId: undefined
    });

    this.updateTrustState({
      accounts: [],
      currentNetwork: null,
      isUnlocked: false,
      tokens: []
    });
  }

  private cleanupDeepLink(): void {
    this.deepLinkUrl = '';
    this.updateTrustState({ qrUrl: undefined });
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