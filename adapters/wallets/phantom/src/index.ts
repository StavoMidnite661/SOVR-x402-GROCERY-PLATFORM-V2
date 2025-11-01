/**
 * Phantom Wallet Adapter
 * Integration with Phantom wallet for Ethereum and Solana networks
 */

import { BaseWalletAdapter, WalletAdapterConfig, WalletConnectionState } from '../../base';
import { WalletUtils, NetworkConfig } from '../../base/utils';
import {
  TransactionRequest,
  TransactionResponse,
  BlockchainType
} from '../../../../backend/wallet-service/src/types';

interface PhantomProvider {
  isPhantom?: boolean;
  isConnected: () => boolean;
  request: (args: { method: string; params?: any[] | object }) => Promise<any>;
  on: (event: string, handler: (...args: any[]) => void) => void;
  removeListener: (event: string, handler: (...args: any[]) => void) => void;
  selectedAddress?: string;
  chainId?: string;
  publicKey?: string;
}

interface PhantomAccount {
  address: string;
  publicKey: string;
  balance?: string;
  isDefault?: boolean;
}

interface PhantomNetwork {
  chainId: number;
  name: string;
  symbol: string;
  blockExplorerUrl?: string;
  isSolana?: boolean;
}

interface SolanaTransaction {
  fromPublicKey: string;
  toPublicKey: string;
  lamports: number;
  recentBlockhash?: string;
}

export class PhantomAdapter extends BaseWalletAdapter {
  public readonly name = 'Phantom';
  public readonly version = '1.0.0';
  public readonly provider: PhantomProvider;
  public readonly config: WalletAdapterConfig;

  private phantomState: WalletConnectionState & {
    accounts: PhantomAccount[];
    networks: PhantomNetwork[];
    currentNetwork: PhantomNetwork | null;
    isUnlocked: boolean;
    isSolana: boolean;
    publicKey?: string;
  } = {
    isConnected: false,
    accounts: [],
    networks: [],
    currentNetwork: null,
    isUnlocked: false,
    isSolana: false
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

    // Initialize Phantom provider
    this.provider = this.getPhantomProvider();
    
    if (!this.provider) {
      this.log('Phantom provider not found, deep linking may be available');
    } else {
      this.setupProviderListeners();
    }
  }

  private getPhantomProvider(): PhantomProvider | null {
    if (typeof window === 'undefined') {
      return null;
    }

    // Check for Phantom Extension
    const extensionProvider = (window as any).phantom?.ethereum;
    if (extensionProvider?.isPhantom) {
      return extensionProvider;
    }

    // Check for Solana provider
    const solanaProvider = (window as any).phantom?.solana;
    if (solanaProvider?.isPhantom) {
      // Transform Solana provider to match our interface
      return {
        ...solanaProvider,
        request: (args: any) => {
          if (args.method === 'connect') {
            return solanaProvider.connect();
          } else if (args.method === 'disconnect') {
            return solanaProvider.disconnect();
          } else if (args.method === 'signTransaction') {
            return solanaProvider.signTransaction(args.params[0]);
          } else if (args.method === 'signAllTransactions') {
            return solanaProvider.signAllTransactions(args.params);
          } else if (args.method === 'signAndSendTransaction') {
            return solanaProvider.signAndSendTransaction(args.params[0]);
          }
          // For other methods, we might need to handle differently
          return Promise.reject(new Error(`Method ${args.method} not supported for Solana`));
        },
        selectedAddress: solanaProvider.publicKey?.toString(),
        publicKey: solanaProvider.publicKey?.toString(),
        isConnected: () => solanaProvider.connected,
        isPhantom: true
      } as PhantomProvider;
    }

    return null;
  }

  private setupProviderListeners(): void {
    if (!this.provider) return;

    // Account changed (Ethereum)
    this.provider.on('accountsChanged', (accounts: string[]) => {
      this.log('Phantom accounts changed:', accounts);
      
      this.updatePhantomState({
        accounts: accounts.map((addr, index) => ({
          address: addr,
          publicKey: addr, // Use address as public key for Ethereum
          isDefault: index === 0
        })),
        isSolana: false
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

    // Connect event (Ethereum)
    this.provider.on('connect', (connectInfo: { chainId: string }) => {
      this.log('Phantom provider connected:', connectInfo);
      this.updateConnectionState({
        isConnected: true,
        chainId: connectInfo.chainId
      });
      this.updatePhantomState({ isSolana: false });
    });

    // Disconnect event
    this.provider.on('disconnect', (error: any) => {
      this.log('Phantom provider disconnected:', error);
      this.handleDisconnect();
      this.emit('disconnected');
    });

    // Solana-specific events
    if ((window as any).phantom?.solana) {
      const solanaProvider = (window as any).phantom.solana;
      
      solanaProvider.on('accountChanged', (publicKey: any) => {
        this.log('Phantom Solana account changed:', publicKey?.toString());
        
        if (publicKey) {
          const address = publicKey.toString();
          this.updateConnectionState({
            account: address,
            isConnected: true
          });
          this.updatePhantomState({
            accounts: [{
              address,
              publicKey: address,
              isDefault: true
            }],
            isSolana: true,
            publicKey: address
          });
          
          this.emit('accountChanged', address);
          this.emit('connected', address, 'solana');
        } else {
          this.emit('disconnected');
        }
      });
    }
  }

  public async connect(): Promise<WalletConnectionState> {
    try {
      this.log('Connecting to Phantom wallet...');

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
    try {
      // Check if already connected
      if (this.provider.isConnected()) {
        let account: string;
        
        if (this.phantomState.isSolana) {
          // Solana connection
          account = this.provider.publicKey || '';
          this.updateConnectionState({
            isConnected: true,
            account,
            chainId: 'solana'
          });
        } else {
          // Ethereum connection
          const accounts = await this.provider.request({
            method: 'eth_accounts'
          });
          
          if (accounts.length > 0) {
            const chainId = await this.provider.request({
              method: 'eth_chainId'
            });
            account = accounts[0];
            
            this.updateConnectionState({
              isConnected: true,
              account,
              chainId
            });
          }
        }

        if (account) {
          this.updatePhantomState({
            accounts: [{
              address: account,
              publicKey: account,
              isDefault: true
            }],
            isUnlocked: true
          });

          this.emit('connected', account, this.connectionState.chainId || '1');
          return this.getConnectionState();
        }
      }

      // Request connection
      if (this.phantomState.isSolana) {
        // Solana connection
        await this.provider.request({ method: 'connect' });
        const publicKey = this.provider.publicKey!;
        
        this.updateConnectionState({
          isConnected: true,
          account: publicKey,
          chainId: 'solana',
          lastConnected: new Date()
        });

        this.updatePhantomState({
          accounts: [{
            address: publicKey,
            publicKey,
            isDefault: true
          }],
          isSolana: true,
          publicKey,
          isUnlocked: true
        });

        this.emit('connected', publicKey, 'solana');
      } else {
        // Ethereum connection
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

        this.updatePhantomState({
          accounts: accounts.map((addr, index) => ({
            address: addr,
            publicKey: addr,
            isDefault: index === 0
          })),
          isUnlocked: true
        });

        this.emit('connected', accounts[0], chainId);
      }

      this.emit('ready');
      this.log('Connected to Phantom successfully');

      return this.getConnectionState();

    } catch (error) {
      this.log('Provider connection failed:', error);
      throw error;
    }
  }

  private async connectViaDeepLink(): Promise<WalletConnectionState> {
    const dappUrl = this.getDappUrl();
    const deepLink = this.generateDeepLink(dappUrl);
    
    this.deepLinkUrl = deepLink;
    
    // Open Phantom app or show QR code
    if (WalletUtils.isMobile()) {
      this.openDeepLink(deepLink);
    } else {
      this.generateQRCode(deepLink);
    }

    // Wait for connection callback
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Phantom connection timeout'));
      }, this.config.timeout || 60000);

      // Simulate connection for demo purposes
      setTimeout(() => {
        clearTimeout(timeout);
        
        const mockAccount = '0xabcdef1234567890abcdef1234567890abcdef12';
        const mockChainId = '0x1';
        
        this.updateConnectionState({
          isConnected: true,
          account: mockAccount,
          chainId: mockChainId,
          lastConnected: new Date()
        });

        this.updatePhantomState({
          accounts: [{ address: mockAccount, publicKey: mockAccount, isDefault: true }],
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
      this.log('Disconnecting from Phantom...');

      if (this.provider) {
        if (this.phantomState.isSolana) {
          await this.provider.request({ method: 'disconnect' });
        }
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

    // Phantom doesn't support programmatic account switching
    throw new Error('Account switching not supported by Phantom. User must manually switch accounts.');
  }

  public async switchChain(chainId: string): Promise<void> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Switching Phantom to chain:', chainId);

      if (!this.phantomState.isSolana && this.provider) {
        await this.provider.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId }]
        });

        const network = this.getNetworkByChainId(chainId);
        
        this.updateConnectionState({ chainId });
        this.updatePhantomState({ currentNetwork: network });
        this.emit('chainChanged', chainId);
      } else {
        // For Solana, switching chains is different
        this.log('Solana chain switching not supported');
      }

      this.log('Phantom chain switched successfully');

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
    if (!this.isConnected() || this.phantomState.isSolana) {
      throw new Error('Chain addition not supported for current network');
    }

    try {
      this.log('Adding chain to Phantom:', chain.name);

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
        const newNetwork: PhantomNetwork = {
          chainId: chain.chainId,
          name: chain.name,
          symbol: chain.symbol,
          blockExplorerUrl: chain.blockExplorerUrl
        };

        this.updatePhantomState({
          networks: [...this.phantomState.networks, newNetwork]
        });
      }

      this.log('Chain added to Phantom successfully');

    } catch (error) {
      this.log('Failed to add chain to Phantom:', error);
      throw error;
    }
  }

  public async sendTransaction(request: TransactionRequest): Promise<TransactionResponse> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Sending transaction via Phantom:', {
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

      if (this.phantomState.isSolana) {
        // Solana transaction
        const solanaTx = this.convertToSolanaTransaction(enrichedRequest);
        const result = await this.provider.request({
          method: 'signAndSendTransaction',
          params: [solanaTx]
        });
        txHash = result.signature;
      } else {
        // Ethereum transaction
        txHash = await this.provider.request({
          method: 'eth_sendTransaction',
          params: [enrichedRequest]
        });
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

      this.log('Phantom transaction sent successfully:', txHash);

      return txResponse;

    } catch (error) {
      this.log('Phantom transaction failed:', error);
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
      this.log('Getting Phantom balance for:', targetAddress);

      let balance: string;

      if (this.phantomState.isSolana) {
        // Solana balance
        // In a real implementation, you'd use Solana RPC
        balance = '1000000000'; // Mock 1 SOL in lamports
      } else {
        // Ethereum balance
        if (this.provider) {
          balance = await this.provider.request({
            method: 'eth_getBalance',
            params: [targetAddress, 'latest']
          });
        } else {
          balance = '0';
        }
      }

      const chainId = this.connectionState.chainId || (this.phantomState.isSolana ? 'solana' : '1');
      const blockchain = this.phantomState.isSolana ? 
        BlockchainType.BITCOIN : // Use BITCOIN as placeholder for Solana
        WalletUtils.chainIdToBlockchain(chainId);
      const formattedBalance = this.phantomState.isSolana ?
        WalletUtils.formatBalance(balance, 9) : // SOL uses 9 decimals
        WalletUtils.formatBalance(balance, 18);

      const balanceData = {
        walletAddress: targetAddress,
        blockchain,
        network: this.config.network,
        nativeBalance: formattedBalance,
        tokenBalances: [],
        lastUpdated: new Date()
      };

      this.emit('balanceChanged', balanceData);

      this.log('Phantom balance retrieved:', formattedBalance);

      return balanceData;

    } catch (error) {
      this.log('Failed to get Phantom balance:', error);
      throw error;
    }
  }

  public isAvailable(): boolean {
    try {
      return WalletUtils.isProviderAvailable('phantom') || this.isMobile();
    } catch {
      return false;
    }
  }

  public getProviderInfo(): any {
    return {
      ...super.getProviderInfo(),
      isPhantom: true,
      accounts: this.phantomState.accounts,
      networks: this.phantomState.networks,
      currentNetwork: this.phantomState.currentNetwork,
      isSolana: this.phantomState.isSolana,
      deepLinkUrl: this.deepLinkUrl,
      qrUrl: this.phantomState.qrUrl,
      isMobile: this.isMobile()
    };
  }

  public async reconnect(): Promise<WalletConnectionState> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      throw new Error('Maximum reconnection attempts reached');
    }

    this.reconnectAttempts++;
    this.log(`Phantom reconnection attempt ${this.reconnectAttempts}`);

    try {
      await this.disconnect();
      const state = await this.connect();
      this.reconnectAttempts = 0;
      return state;
    } catch (error) {
      if (this.reconnectAttempts >= this.maxReconnectAttempts) {
        this.emit('error', new Error('Failed to reconnect to Phantom after maximum attempts'));
      }
      throw error;
    }
  }

  // Phantom-specific methods
  public getAccounts(): PhantomAccount[] {
    return this.phantomState.accounts;
  }

  public getNetworks(): PhantomNetwork[] {
    return this.phantomState.networks;
  }

  public getCurrentNetwork(): PhantomNetwork | null {
    return this.phantomState.currentNetwork;
  }

  public isSolana(): boolean {
    return this.phantomState.isSolana;
  }

  public isMobile(): boolean {
    return WalletUtils.isMobile();
  }

  public getQRCodeUrl(): string {
    return this.phantomState.qrUrl || '';
  }

  // Solana-specific methods
  public async signSolanaTransaction(transaction: any): Promise<any> {
    if (!this.phantomState.isSolana) {
      throw new Error('Not connected to Solana network');
    }

    try {
      return await this.provider.request({
        method: 'signTransaction',
        params: [transaction]
      });
    } catch (error) {
      throw new Error(`Failed to sign Solana transaction: ${error.message}`);
    }
  }

  public async signAllSolanaTransactions(transactions: any[]): Promise<any[]> {
    if (!this.phantomState.isSolana) {
      throw new Error('Not connected to Solana network');
    }

    try {
      return await this.provider.request({
        method: 'signAllTransactions',
        params: [transactions]
      });
    } catch (error) {
      throw new Error(`Failed to sign Solana transactions: ${error.message}`);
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
    return `https://phantom.app/ul/browse/${encodedUrl}`;
  }

  private generateQRCode(url: string): void {
    this.updatePhantomState({ qrUrl: url });
  }

  private openDeepLink(url: string): void {
    if (typeof window !== 'undefined' && window.location) {
      window.location.href = url;
    }
  }

  private convertToSolanaTransaction(request: TransactionRequest): any {
    // Convert Ethereum transaction format to Solana format
    return {
      fromPublicKey: request.from,
      toPublicKey: request.to,
      lamports: parseInt(request.value, 16) || 0
    };
  }

  private getNetworkByChainId(chainId: string): PhantomNetwork | null {
    if (chainId === 'solana') {
      return {
        chainId: 0,
        name: 'Solana',
        symbol: 'SOL',
        isSolana: true
      };
    }

    const networkConfig = WalletUtils.getNetworkConfig(parseInt(chainId));
    if (!networkConfig) return null;

    return {
      chainId: networkConfig.chainId,
      name: networkConfig.name,
      symbol: networkConfig.symbol,
      blockExplorerUrl: networkConfig.blockExplorerUrl
    };
  }

  private updatePhantomState(updates: Partial<typeof this.phantomState>): void {
    this.phantomState = {
      ...this.phantomState,
      ...updates
    };
  }

  private handleDisconnect(): void {
    this.updateConnectionState({
      isConnected: false,
      account: undefined,
      chainId: undefined
    });

    this.updatePhantomState({
      accounts: [],
      currentNetwork: null,
      isUnlocked: false,
      isSolana: false,
      publicKey: undefined
    });
  }

  private cleanupDeepLink(): void {
    this.deepLinkUrl = '';
    this.updatePhantomState({ qrUrl: undefined });
  }

  public async destroy(): Promise<void> {
    if (this.provider) {
      this.provider.removeListener('accountsChanged', () => {});
      this.provider.removeListener('chainChanged', () => {});
      this.provider.removeListener('disconnect', () => {});
      this.provider.removeListener('connect', () => {});
    }

    if ((window as any).phantom?.solana) {
      const solanaProvider = (window as any).phantom.solana;
      solanaProvider.removeListener('accountChanged', () => {});
    }

    this.cleanupDeepLink();
    await super.destroy();
  }
}