/**
 * WalletConnect v2 Adapter
 * Universal wallet connectivity protocol with QR codes and cross-platform support
 */

import { BaseWalletAdapter, WalletAdapterConfig, WalletConnectionState } from '../../base';
import { WalletUtils, NetworkConfig } from '../../base/utils';
import {
  TransactionRequest,
  TransactionResponse,
  BlockchainType
} from '../../../../backend/wallet-service/src/types';

// WalletConnect v2 types (simplified for this implementation)
interface WalletConnectSession {
  topic: string;
  peer: {
    metadata: {
      name: string;
      description: string;
      url: string;
      icons: string[];
    };
  };
  namespaces: Record<string, any>;
  expiry: number;
}

interface WalletConnectProjectConfig {
  projectId: string;
  appName: string;
  appDescription: string;
  appUrl: string;
  appIcon: string;
  chains: number[];
  optionalChains?: number[];
  methods: string[];
  events: string[];
  pairingTopic?: string;
}

interface QRCodeOptions {
  size?: number;
  darkColor?: string;
  lightColor?: string;
  backgroundColor?: string;
  margin?: number;
}

export class WalletConnectAdapter extends BaseWalletAdapter {
  public readonly name = 'WalletConnect';
  public readonly version = '2.0.0';
  public readonly provider: any; // WalletConnect v2 provider
  public readonly config: WalletAdapterConfig;

  private session: WalletConnectSession | null = null;
  private projectConfig: WalletConnectProjectConfig;
  private qrCodeUrl: string = '';
  private reconnectTimer: NodeJS.Timeout | null = null;

  constructor(config: WalletAdapterConfig & { projectConfig: WalletConnectProjectConfig }) {
    super(config);
    
    this.config = {
      supportedChains: [
        BlockchainType.ETHEREUM,
        BlockchainType.POLYGON,
        BlockchainType.BSC
      ],
      ...config
    };

    this.projectConfig = config.projectConfig;

    // Initialize WalletConnect provider
    this.provider = this.initializeProvider();
  }

  private initializeProvider(): any {
    // In a real implementation, you would initialize WalletConnect v2 provider
    // For this example, we'll create a mock provider interface
    
    return {
      isWalletConnect: true,
      connected: false,
      session: null,
      
      async connect() {
        // This would initiate the WalletConnect connection process
        // Including QR code generation and session establishment
        return {
          uri: 'wc:example@2?relay-protocol=irn&symKey=example',
          approval: () => Promise.resolve({})
        };
      },
      
      async disconnect() {
        // Disconnect the session
        return Promise.resolve();
      },
      
      async request(args: { method: string; params?: any[] | object }) {
        // Handle WalletConnect requests
        return Promise.resolve({});
      },
      
      on(event: string, handler: (...args: any[]) => void) {
        // Set up event listeners
      },
      
      removeListener(event: string, handler: (...args: any[]) => void) {
        // Remove event listeners
      }
    };
  }

  public async connect(): Promise<WalletConnectionState> {
    try {
      this.log('Initiating WalletConnect connection...');

      // Check if already connected
      if (this.session) {
        this.updateConnectionState({
          isConnected: true,
          account: this.getConnectedAccount(),
          chainId: this.getConnectedChainId(),
          connectionId: this.session.topic
        });
        
        return this.getConnectionState();
      }

      // Initialize connection
      const connection = await this.provider.connect();
      
      // Generate QR code
      this.qrCodeUrl = connection.uri;
      
      // Wait for approval (this would be handled by the wallet)
      this.log('Waiting for wallet connection via QR code...');

      // Set up approval handler
      const approvedSession = await this.waitForApproval();
      
      if (!approvedSession) {
        throw new Error('Connection was rejected or timed out');
      }

      this.session = approvedSession;
      
      const account = this.getConnectedAccount();
      const chainId = this.getConnectedChainId();

      this.updateConnectionState({
        isConnected: true,
        account,
        chainId,
        connectionId: this.session.topic,
        provider: this.provider,
        lastConnected: new Date()
      });

      this.setupSessionListeners();
      this.emit('connected', account, chainId);
      this.emit('ready');

      this.log('WalletConnect session established:', {
        topic: this.session.topic,
        wallet: this.session.peer.metadata.name,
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
      this.log('Disconnecting WalletConnect session...');

      if (this.session) {
        await this.provider.disconnect({
          topic: this.session.topic,
          reason: {
            code: 6000,
            message: 'User disconnected'
          }
        });
      }

      this.cleanup();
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

    // WalletConnect v2 supports account switching through session update
    try {
      await this.provider.updateSession({
        topics: [this.session!.topic],
        namespaces: {
          eip155: {
            accounts: [`eip155:${this.getConnectedChainId()}:${account}`],
            methods: ['eth_sendTransaction', 'eth_signTransaction'],
            events: ['chainChanged', 'accountsChanged']
          }
        }
      });

      this.updateConnectionState({ account });
      this.emit('accountChanged', account);

    } catch (error) {
      this.log('Account switch failed:', error);
      throw error;
    }
  }

  public async switchChain(chainId: string): Promise<void> {
    if (!this.isConnected()) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Switching to chain:', chainId);

      // Get current accounts
      const accounts = await this.provider.request({
        topic: this.session!.topic,
        chainId: `eip155:${this.getConnectedChainId()}`,
        request: {
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: `0x${parseInt(chainId).toString(16)}` }]
        }
      });

      // Update session with new chain
      await this.provider.updateSession({
        topics: [this.session!.topic],
        namespaces: {
          eip155: {
            accounts: [`eip155:${chainId}:${this.getConnectedAccount()}`],
            methods: ['eth_sendTransaction', 'eth_signTransaction'],
            events: ['chainChanged', 'accountsChanged']
          }
        }
      });

      this.updateConnectionState({ chainId });
      this.emit('chainChanged', chainId);

      this.log('Chain switched successfully');

    } catch (error: any) {
      if (error.code === 4902) {
        // Chain not added - need to add it first
        await this.addChainToWallet(chainId);
        await this.switchChain(chainId); // Retry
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
      this.log('Adding chain to wallet:', chain.name);

      await this.provider.request({
        topic: this.session!.topic,
        chainId: `eip155:${this.getConnectedChainId()}`,
        request: {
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
        }
      });

      this.log('Chain added successfully');

    } catch (error) {
      this.log('Failed to add chain:', error);
      throw error;
    }
  }

  public async sendTransaction(request: TransactionRequest): Promise<TransactionResponse> {
    if (!this.isConnected() || !this.session) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Sending transaction via WalletConnect:', {
        from: request.from,
        to: request.to,
        value: request.value
      });

      // Validate and enrich transaction
      WalletUtils.validateTransactionRequest(request);
      const enrichedRequest = await WalletUtils.enrichTransactionRequest(
        this.provider,
        request
      );

      // Send transaction through WalletConnect
      const txHash = await this.provider.request({
        topic: this.session.topic,
        chainId: `eip155:${request.blockchain === BlockchainType.ETHEREUM ? 1 : request.blockchain === BlockchainType.POLYGON ? 137 : 56}`,
        request: {
          method: 'eth_sendTransaction',
          params: [enrichedRequest]
        }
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
    if (!this.isConnected() || !this.session) {
      throw new Error('Wallet not connected');
    }

    try {
      this.log('Signing transaction via WalletConnect');

      const signature = await this.provider.request({
        topic: this.session.topic,
        chainId: `eip155:${request.blockchain === BlockchainType.ETHEREUM ? 1 : 137}`,
        request: {
          method: 'eth_signTransaction',
          params: [request]
        }
      });

      this.log('Transaction signed successfully');

      return signature;

    } catch (error) {
      this.log('Transaction signing failed:', error);
      throw error;
    }
  }

  public async getBalance(address?: string): Promise<any> {
    const targetAddress = address || this.getConnectedAccount();
    if (!targetAddress) {
      throw new Error('No address available for balance query');
    }

    try {
      this.log('Getting balance via WalletConnect for:', targetAddress);

      const balance = await this.provider.request({
        topic: this.session!.topic,
        chainId: `eip155:${this.getConnectedChainId()}`,
        request: {
          method: 'eth_getBalance',
          params: [targetAddress, 'latest']
        }
      });

      const blockchain = WalletUtils.chainIdToBlockchain(this.getConnectedChainId().toString());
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

      this.log('Balance retrieved:', formattedBalance);

      return balanceData;

    } catch (error) {
      this.log('Failed to get balance:', error);
      throw error;
    }
  }

  public isAvailable(): boolean {
    // WalletConnect is always available as it works with any compatible wallet
    return true;
  }

  public getProviderInfo(): any {
    return {
      ...super.getProviderInfo(),
      protocol: 'WalletConnect v2',
      session: this.session,
      projectId: this.projectConfig.projectId,
      qrCodeUrl: this.qrCodeUrl,
      supportedChains: this.projectConfig.chains
    };
  }

  // WalletConnect-specific methods
  public getQRCodeUrl(): string {
    return this.qrCodeUrl;
  }

  public async generateQRCode(options?: QRCodeOptions): Promise<string> {
    if (!this.qrCodeUrl) {
      throw new Error('No QR code URL available. Connect first to generate QR code.');
    }

    try {
      // In a real implementation, you'd use a QR code library
      // For this example, we'll return a placeholder
      return await WalletUtils.generateQRCode(this.qrCodeUrl);
    } catch (error) {
      throw new Error(`Failed to generate QR code: ${error.message}`);
    }
  }

  public async getConnectedWallets(): Promise<any[]> {
    if (!this.session) {
      return [];
    }

    return [{
      name: this.session.peer.metadata.name,
      icon: this.session.peer.metadata.icons[0],
      url: this.session.peer.metadata.url,
      description: this.session.peer.metadata.description
    }];
  }

  public async restoreSession(): Promise<boolean> {
    try {
      // In a real implementation, you'd restore from storage
      const stored = localStorage.getItem('walletconnect_session');
      if (stored) {
        this.session = JSON.parse(stored);
        this.updateConnectionState({
          isConnected: true,
          account: this.getConnectedAccount(),
          chainId: this.getConnectedChainId(),
          connectionId: this.session.topic
        });
        return true;
      }
      return false;
    } catch (error) {
      this.log('Failed to restore session:', error);
      return false;
    }
  }

  public async persistSession(): Promise<void> {
    if (this.session) {
      localStorage.setItem('walletconnect_session', JSON.stringify(this.session));
    }
  }

  private async waitForApproval(): Promise<WalletConnectSession | null> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Connection timeout'));
      }, this.config.timeout || 30000);

      // Set up approval listener
      this.provider.on('session_proposal', (proposal: any) => {
        clearTimeout(timeout);
        // In a real implementation, you'd handle the proposal here
        resolve({
          topic: proposal.topic,
          peer: proposal.params.proposer,
          namespaces: proposal.params.namespaces,
          expiry: proposal.params.expiry
        });
      });

      this.provider.on('session_reject', (rejectReason: any) => {
        clearTimeout(timeout);
        reject(new Error('Connection rejected'));
      });
    });
  }

  private setupSessionListeners(): void {
    if (!this.provider) return;

    this.provider.on('session_update', (event: any) => {
      this.log('Session updated:', event);
      this.session = event;
      
      const account = this.getConnectedAccount();
      const chainId = this.getConnectedChainId();
      
      this.updateConnectionState({
        account,
        chainId
      });
    });

    this.provider.on('session_delete', (event: any) => {
      this.log('Session deleted:', event);
      this.cleanup();
      this.emit('disconnected');
    });
  }

  private getConnectedAccount(): string | null {
    if (!this.session || !this.session.namespaces.eip155?.accounts?.length) {
      return null;
    }
    
    const account = this.session.namespaces.eip155.accounts[0];
    return account.split(':')[2]; // Extract address from "eip155:chainId:address"
  }

  private getConnectedChainId(): number {
    if (!this.session || !this.session.namespaces.eip155?.accounts?.length) {
      return 1; // Default to Ethereum mainnet
    }
    
    const account = this.session.namespaces.eip155.accounts[0];
    return parseInt(account.split(':')[1]); // Extract chainId from "eip155:chainId:address"
  }

  private async addChainToWallet(chainId: string): Promise<void> {
    const networkConfig = WalletUtils.getNetworkConfig(parseInt(chainId));
    if (!networkConfig) {
      throw new Error(`Chain ${chainId} configuration not found`);
    }

    await this.addChain(networkConfig);
  }

  private cleanup(): void {
    this.session = null;
    this.qrCodeUrl = '';
    
    this.updateConnectionState({
      isConnected: false,
      account: undefined,
      chainId: undefined,
      connectionId: undefined
    });

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  public async destroy(): Promise<void> {
    this.cleanup();
    
    if (this.provider) {
      this.provider.removeListener('session_proposal', () => {});
      this.provider.removeListener('session_reject', () => {});
      this.provider.removeListener('session_update', () => {});
      this.provider.removeListener('session_delete', () => {});
    }

    await super.destroy();
  }
}