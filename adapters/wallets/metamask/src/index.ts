/**
 * MetaMask Wallet Adapter
 * Comprehensive integration with MetaMask browser extension and mobile app
 */

import { BaseWalletAdapter, WalletAdapterConfig, WalletConnectionState, WalletSignature } from '../../base';
import { WalletUtils, NetworkConfig } from '../../base/utils';
import {
  WalletAddress,
  WalletBalance,
  TransactionRequest,
  TransactionResponse,
  BlockchainType
} from '../../../../backend/wallet-service/src/types';

interface MetaMaskProvider {
  isMetaMask?: boolean;
  isConnected: () => boolean;
  request: (args: { method: string; params?: any[] | object }) => Promise<any>;
  on: (event: string, handler: (...args: any[]) => void) => void;
  removeListener: (event: string, handler: (...args: any[]) => void) => void;
  selectedAddress?: string;
  chainId?: string;
}

interface MetaMaskState extends WalletConnectionState {
  isUnlocked: boolean;
  isPermanentlyDisconnected: boolean;
}

export class MetaMaskAdapter extends BaseWalletAdapter {
  public readonly name = 'MetaMask';
  public readonly version = '1.0.0';
  public readonly provider: MetaMaskProvider;
  public readonly config: WalletAdapterConfig;

  private metamaskState: MetaMaskState = {
    isConnected: false,
    isUnlocked: false,
    isPermanentlyDisconnected: false
  };

  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;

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

    // Get MetaMask provider
    this.provider = this.getMetaMaskProvider();
    
    if (!this.provider) {
      throw new Error('MetaMask provider not found. Please install MetaMask extension.');
    }

    this.setupProviderListeners();
  }

  private getMetaMaskProvider(): MetaMaskProvider {
    if (typeof window === 'undefined') {
      throw new Error('MetaMask can only be used in browser environment');
    }

    // Try multiple ways to get MetaMask provider
    let provider = (window as any).ethereum;

    // Check if it's actually MetaMask
    if (provider && !provider.isMetaMask) {
      // Some wallets inject ethereum but aren't MetaMask
      // We need to check for MetaMask specifically
      throw new Error('MetaMask provider not detected');
    }

    return provider;
  }

  private setupProviderListeners(): void {
    if (!this.provider) return;

    // Account changed
    this.provider.on('accountsChanged', (accounts: string[]) => {
      this.log('Accounts changed:', accounts);
      
      const account = accounts.length > 0 ? accounts[0] : null;
      this.updateConnectionState({
        account,
        isConnected: !!account
      });

      if (account) {
        this.emit('accountChanged', account);
        this.emit('connected', account, this.provider.chainId || '1');
      } else {
        this.emit('disconnected');
      }
    });

    // Chain changed
    this.provider.on('chainChanged', (chainId: string) => {
      this.log('Chain changed:', chainId);
      
      this.updateConnectionState({ chainId });
      this.emit('chainChanged', chainId);
    });

    // Disconnect
    this.provider.on('disconnect', (error: any) => {
      this.log('Provider disconnected:', error);
      this.handleDisconnect();
    });

    // Connect
    this.provider.on('connect', (connectInfo: { chainId: string }) => {
      this.log('Provider connected:', connectInfo);
      this.updateConnectionState({
        isConnected: true,
        chainId: connectInfo.chainId
      });
    });
  }

  public async connect(): Promise<WalletConnectionState> {
    try {
      this.log('Attempting to connect to MetaMask...');

      // Check if already connected
      if (this.provider.isConnected()) {
        const accounts = await this.provider.request({
          method: 'eth_accounts'
        });

        if (accounts.length > 0) {
          this.updateConnectionState({
            isConnected: true,
            account: accounts[0],
            chainId: this.provider.chainId
          });
          
          this.emit('connected', accounts[0], this.provider.chainId || '1');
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

      this.emit('connected', accounts[0], chainId);
      this.emit('ready');

      this.log('Connected successfully:', {
        account: accounts[0],
        chainId
      });

      return this.getConnectionState();

    } catch (error) {
      this.log('Connection failed:', error);
      this.handleProviderError(error);
      throw error;
    }
  }

  public async disconnect(): Promise<void> {
    try {
      this.log('Disconnecting from MetaMask...');

      // MetaMask doesn't have a direct disconnect method
      // We just update our local state
      this.handleDisconnect();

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

    // MetaMask doesn't support programmatic account switching
    // User needs to manually switch accounts in the extension
    throw new Error('Account switching not supported by MetaMask API. User must manually switch accounts.');
  }

  public async switchChain(chainId: string): Promise<void> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Switching to chain:', chainId);

      await this.provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId }]
      });

      this.updateConnectionState({ chainId });
      this.emit('chainChanged', chainId);

      this.log('Chain switched successfully');

    } catch (error: any) {
      // If the chain hasn't been added, we need to add it first
      if (error.code === 4902) {
        const networkConfig = WalletUtils.getNetworkConfig(parseInt(chainId));
        
        if (!networkConfig) {
          throw new Error(`Chain ${chainId} not supported`);
        }

        await this.addChain(networkConfig);
        await this.switchChain(chainId); // Retry after adding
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
      this.log('Adding chain:', chain.name);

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

      this.log('Chain added successfully');

    } catch (error) {
      this.log('Failed to add chain:', error);
      throw error;
    }
  }

  public async sendTransaction(request: TransactionRequest): Promise<TransactionResponse> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Sending transaction:', {
        from: request.from,
        to: request.to,
        value: request.value
      });

      // Validate and enrich the transaction
      WalletUtils.validateTransactionRequest(request);
      const enrichedRequest = await WalletUtils.enrichTransactionRequest(
        this.provider,
        request
      );

      const txHash = await this.provider.request({
        method: 'eth_sendTransaction',
        params: [enrichedRequest]
      });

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

      this.log('Transaction sent successfully:', txHash);

      return txResponse;

    } catch (error) {
      this.log('Transaction failed:', error);
      this.emit('transactionFailed', error as Error, request);
      throw error;
    }
  }

  public async signTransaction(request: TransactionRequest): Promise<string> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Signing transaction');

      const signature = await this.provider.request({
        method: 'eth_signTransaction',
        params: [request]
      });

      this.log('Transaction signed successfully');

      return signature;

    } catch (error) {
      this.log('Transaction signing failed:', error);
      throw error;
    }
  }

  public async getBalance(address?: string): Promise<WalletBalance> {
    const targetAddress = address || this.connectionState.account;
    if (!targetAddress) {
      throw new Error('No address available for balance query');
    }

    try {
      this.log('Getting balance for:', targetAddress);

      const [balance, chainId] = await Promise.all([
        this.provider.request({
          method: 'eth_getBalance',
          params: [targetAddress, 'latest']
        }),
        this.provider.request({
          method: 'eth_chainId'
        })
      ]);

      const blockchain = WalletUtils.chainIdToBlockchain(chainId);
      const formattedBalance = WalletUtils.formatBalance(balance, 18);

      const balanceData: WalletBalance = {
        walletAddress: targetAddress,
        blockchain,
        network: this.config.network,
        nativeBalance: formattedBalance,
        tokenBalances: [],
        lastUpdated: new Date()
      };

      this.emit('balanceChanged', balanceData);

      this.log('Balance retrieved:', formattedBalance);

      return balanceData;

    } catch (error) {
      this.log('Failed to get balance:', error);
      throw error;
    }
  }

  public isAvailable(): boolean {
    try {
      return WalletUtils.isProviderAvailable('metamask');
    } catch {
      return false;
    }
  }

  public getProviderInfo(): any {
    return {
      ...super.getProviderInfo(),
      isMetaMask: true,
      isUnlocked: this.metamaskState.isUnlocked,
      isPermanentlyDisconnected: this.metamaskState.isPermanentlyDisconnected,
      provider: 'MetaMask'
    };
  }

  public async reconnect(): Promise<WalletConnectionState> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      throw new Error('Maximum reconnection attempts reached');
    }

    this.reconnectAttempts++;
    this.log(`Reconnection attempt ${this.reconnectAttempts}`);

    try {
      await super.reconnect();
      this.reconnectAttempts = 0; // Reset on successful connection
      return this.getConnectionState();
    } catch (error) {
      if (this.reconnectAttempts >= this.maxReconnectAttempts) {
        this.emit('error', new Error('Failed to reconnect after maximum attempts'));
      }
      throw error;
    }
  }

  public async destroy(): Promise<void> {
    // Remove provider listeners
    if (this.provider) {
      this.provider.removeListener('accountsChanged', () => {});
      this.provider.removeListener('chainChanged', () => {});
      this.provider.removeListener('disconnect', () => {});
      this.provider.removeListener('connect', () => {});
    }

    await super.destroy();
  }

  private handleDisconnect(): void {
    this.updateConnectionState({
      isConnected: false,
      account: undefined,
      chainId: undefined
    });

    this.metamaskState = {
      ...this.metamaskState,
      isConnected: false,
      account: undefined,
      chainId: undefined
    };
  }

  // MetaMask-specific methods
  public async getPermissions(): Promise<any[]> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      return await this.provider.request({
        method: 'wallet_getPermissions'
      });
    } catch (error) {
      throw new Error(`Failed to get permissions: ${error.message}`);
    }
  }

  public async requestPermissions(permissions: string[]): Promise<any[]> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      return await this.provider.request({
        method: 'wallet_requestPermissions',
        params: [{ eth_accounts: {} }]
      });
    } catch (error) {
      throw new Error(`Failed to request permissions: ${error.message}`);
    }
  }

  public async watchAsset(asset: {
    address: string;
    symbol: string;
    decimals: number;
    image?: string;
  }): Promise<boolean> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      await this.provider.request({
        method: 'wallet_watchAsset',
        params: {
          type: 'ERC20',
          options: asset
        }
      });

      return true;
    } catch (error) {
      throw new Error(`Failed to watch asset: ${error.message}`);
    }
  }
}