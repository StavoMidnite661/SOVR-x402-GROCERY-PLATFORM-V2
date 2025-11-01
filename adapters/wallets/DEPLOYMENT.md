# Deployment and Integration Guide

## Overview

This guide explains how to deploy and integrate the Web3 wallet adapters with the existing wallet service infrastructure. The adapters are designed to work seamlessly with the current wallet service architecture while providing universal wallet connectivity.

## Architecture Integration

### Service Integration

The wallet adapters integrate with the existing wallet service through:

1. **Adapter Layer**: Sits between the frontend and existing wallet service
2. **Provider Abstraction**: Provides unified interface for all wallet types
3. **Event Bridge**: Connects adapter events to wallet service events
4. **State Synchronization**: Maintains consistency with service state

```
Frontend (React/React Native)
        ↓
┌─────────────────────────────┐
│   Wallet Adapter Layer      │
│  ┌─────────────────────┐   │
│  │   UniversalManager  │   │
│  └─────────────────────┘   │
└─────────────────────────────┘
        ↓
┌─────────────────────────────┐
│   Existing Wallet Service   │
│  ┌─────────────────────┐   │
│  │   Core Wallet APIs  │   │
│  └─────────────────────┘   │
└─────────────────────────────┘
```

## Backend Service Integration

### 1. Extend Existing Wallet Service

Update the existing wallet service to support adapter integration:

```typescript
// backend/wallet-service/src/adapters/WalletAdapterService.ts
import { 
  UniversalWalletManager,
  WalletAdapter,
  WalletConnectionState 
} from '../../../adapters/wallets';
import { IWallet, ICustodialWallet, INonCustodialWallet } from '../interfaces';
import { WalletBalance, TransactionRequest, BlockchainType } from '../types';

export class WalletAdapterService {
  private walletManagers: Map<string, UniversalWalletManager> = new Map();
  private adapterInstances: Map<string, WalletAdapter> = new Map();

  constructor() {
    this.initializeServices();
  }

  /**
   * Initialize wallet adapter for user session
   */
  public async initializeUserWallet(userId: string): Promise<string> {
    const walletManager = new UniversalWalletManager({
      network: process.env.WALLET_NETWORK || 'mainnet',
      supportedChains: ['ethereum', 'polygon', 'bsc'],
      autoDetect: true,
      priority: 'metamask',
      fallbackEnabled: true
    });

    const availableWallets = await walletManager.initialize();
    
    this.walletManagers.set(userId, walletManager);
    
    return walletManager.getAvailableTypes().join(', ');
  }

  /**
   * Connect user to best available wallet
   */
  public async connectUserWallet(
    userId: string, 
    walletType?: string
  ): Promise<{ 
    adapter: WalletAdapter; 
    connectionState: WalletConnectionState;
    walletId: string;
  }> {
    const walletManager = this.walletManagers.get(userId);
    if (!walletManager) {
      throw new Error('User wallet not initialized');
    }

    const { adapter, connectionState } = walletType 
      ? await walletManager.connect(walletType as any)
      : await walletManager.connectBest();

    // Create corresponding wallet in existing service
    const walletId = await this.createServiceWallet(userId, adapter, connectionState);
    
    this.adapterInstances.set(walletId, adapter);
    
    // Set up event forwarding
    this.setupEventForwarding(userId, walletId, adapter);

    return { adapter, connectionState, walletId };
  }

  /**
   * Get wallet balance through adapter
   */
  public async getWalletBalance(walletId: string): Promise<WalletBalance> {
    const adapter = this.adapterInstances.get(walletId);
    if (!adapter) {
      throw new Error('Adapter not found');
    }

    const balanceData = await adapter.getBalance();
    
    // Store in existing service
    await this.updateServiceBalance(walletId, balanceData);
    
    return balanceData;
  }

  /**
   * Send transaction through adapter
   */
  public async sendTransaction(
    walletId: string,
    transaction: TransactionRequest
  ): Promise<any> {
    const adapter = this.adapterInstances.get(walletId);
    if (!adapter) {
      throw new Error('Adapter not found');
    }

    const txResponse = await adapter.sendTransaction(transaction);
    
    // Record in existing service
    await this.recordServiceTransaction(walletId, txResponse);
    
    return txResponse;
  }

  /**
   * Get transaction history through adapter
   */
  public async getTransactionHistory(
    walletId: string,
    limit: number = 50
  ): Promise<any[]> {
    const adapter = this.adapterInstances.get(walletId);
    if (!adapter) {
      throw new Error('Adapter not found');
    }

    return await adapter.getTransactionHistory(limit);
  }

  /**
   * Sign message through adapter
   */
  public async signMessage(
    walletId: string,
    message: string
  ): Promise<any> {
    const adapter = this.adapterInstances.get(walletId);
    if (!adapter) {
      throw new Error('Adapter not found');
    }

    return await adapter.signMessage!(message);
  }

  /**
   * Switch blockchain network
   */
  public async switchNetwork(
    walletId: string,
    chainId: string
  ): Promise<void> {
    const adapter = this.adapterInstances.get(walletId);
    if (!adapter) {
      throw new Error('Adapter not found');
    }

    await adapter.switchChain(chainId);
  }

  /**
   * Disconnect user wallet
   */
  public async disconnectUserWallet(userId: string): Promise<void> {
    const walletManager = this.walletManagers.get(userId);
    if (walletManager) {
      await walletManager.disconnect();
      this.walletManagers.delete(userId);
    }

    // Clean up adapter instances
    for (const [walletId, adapter] of this.adapterInstances) {
      if (adapter.getAccount() === userId) {
        await adapter.destroy();
        this.adapterInstances.delete(walletId);
      }
    }
  }

  // Private helper methods

  private async createServiceWallet(
    userId: string,
    adapter: WalletAdapter,
    connectionState: WalletConnectionState
  ): Promise<string> {
    // Create wallet using existing service
    // This would integrate with the existing CustodialWallet or NonCustodialWallet classes
    
    const walletData = {
      userId,
      adapterType: adapter.name,
      account: connectionState.account,
      chainId: connectionState.chainId,
      connectedAt: connectionState.lastConnected
    };

    // Store in existing wallet repository
    // return await this.walletRepository.create(walletData);
    
    // Mock return for now
    return `wallet_${userId}_${Date.now()}`;
  }

  private setupEventForwarding(
    userId: string,
    walletId: string,
    adapter: WalletAdapter
  ): void {
    // Forward adapter events to existing service events
    
    adapter.on('accountChanged', async (account) => {
      await this.handleAccountChange(userId, walletId, account);
    });

    adapter.on('chainChanged', async (chainId) => {
      await this.handleChainChange(userId, walletId, chainId);
    });

    adapter.on('balanceChanged', async (balance) => {
      await this.handleBalanceChange(userId, walletId, balance);
    });

    adapter.on('transactionConfirmed', async (tx) => {
      await this.handleTransactionConfirmed(userId, walletId, tx);
    });

    adapter.on('disconnected', async () => {
      await this.handleDisconnection(userId, walletId);
    });
  }

  private async updateServiceBalance(
    walletId: string,
    balance: WalletBalance
  ): Promise<void> {
    // Update balance in existing service
    // await this.balanceService.updateBalance(walletId, balance);
  }

  private async recordServiceTransaction(
    walletId: string,
    txResponse: any
  ): Promise<void> {
    // Record transaction in existing service
    // await this.transactionService.recordTransaction(walletId, txResponse);
  }

  // Event handlers
  private async handleAccountChange(
    userId: string,
    walletId: string,
    account: string
  ): Promise<void> {
    console.log(`Account changed for user ${userId}: ${account}`);
    // Update in existing service
  }

  private async handleChainChange(
    userId: string,
    walletId: string,
    chainId: string
  ): Promise<void> {
    console.log(`Chain changed for user ${userId}: ${chainId}`);
    // Update in existing service
  }

  private async handleBalanceChange(
    userId: string,
    walletId: string,
    balance: WalletBalance
  ): Promise<void> {
    console.log(`Balance changed for user ${userId}: ${balance.nativeBalance}`);
    // Update in existing service
  }

  private async handleTransactionConfirmed(
    userId: string,
    walletId: string,
    tx: any
  ): Promise<void> {
    console.log(`Transaction confirmed for user ${userId}: ${tx.hash}`);
    // Update in existing service
  }

  private async handleDisconnection(
    userId: string,
    walletId: string
  ): Promise<void> {
    console.log(`Wallet disconnected for user ${userId}`);
    // Update in existing service
  }

  private initializeServices(): void {
    // Initialize any required services
  }
}

// Singleton instance
export const walletAdapterService = new WalletAdapterService();
```

### 2. Update REST API Endpoints

Extend existing API endpoints to support adapter operations:

```typescript
// backend/wallet-service/src/controllers/AdapterController.ts
import { Request, Response } from 'express';
import { walletAdapterService } from '../adapters/WalletAdapterService';

export class AdapterController {
  /**
   * Initialize wallet adapter for user
   */
  public async initializeAdapter(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.params;
      const availableWallets = await walletAdapterService.initializeUserWallet(userId);
      
      res.json({
        success: true,
        data: { availableWallets },
        message: 'Wallet adapter initialized successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          code: 'ADAPTER_INITIALIZATION_FAILED',
          message: error.message
        }
      });
    }
  }

  /**
   * Connect to wallet
   */
  public async connectWallet(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.params;
      const { walletType } = req.body;
      
      const { adapter, connectionState, walletId } = await walletAdapterService.connectUserWallet(
        userId,
        walletType
      );
      
      res.json({
        success: true,
        data: {
          walletId,
          adapter: {
            name: adapter.name,
            isConnected: adapter.isConnected(),
            account: connectionState.account,
            chainId: connectionState.chainId
          }
        },
        message: 'Wallet connected successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          code: 'WALLET_CONNECTION_FAILED',
          message: error.message
        }
      });
    }
  }

  /**
   * Get wallet balance
   */
  public async getBalance(req: Request, res: Response): Promise<void> {
    try {
      const { walletId } = req.params;
      const balance = await walletAdapterService.getWalletBalance(walletId);
      
      res.json({
        success: true,
        data: balance,
        message: 'Balance retrieved successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          code: 'BALANCE_FETCH_FAILED',
          message: error.message
        }
      });
    }
  }

  /**
   * Send transaction
   */
  public async sendTransaction(req: Request, res: Response): Promise<void> {
    try {
      const { walletId } = req.params;
      const transaction = req.body;
      
      const txResponse = await walletAdapterService.sendTransaction(walletId, transaction);
      
      res.json({
        success: true,
        data: txResponse,
        message: 'Transaction sent successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          code: 'TRANSACTION_FAILED',
          message: error.message
        }
      });
    }
  }

  /**
   * Sign message
   */
  public async signMessage(req: Request, res: Response): Promise<void> {
    try {
      const { walletId } = req.params;
      const { message } = req.body;
      
      const signature = await walletAdapterService.signMessage(walletId, message);
      
      res.json({
        success: true,
        data: signature,
        message: 'Message signed successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          code: 'SIGNING_FAILED',
          message: error.message
        }
      });
    }
  }

  /**
   * Switch network
   */
  public async switchNetwork(req: Request, res: Response): Promise<void> {
    try {
      const { walletId } = req.params;
      const { chainId } = req.body;
      
      await walletAdapterService.switchNetwork(walletId, chainId);
      
      res.json({
        success: true,
        message: 'Network switched successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          code: 'NETWORK_SWITCH_FAILED',
          message: error.message
        }
      });
    }
  }

  /**
   * Disconnect wallet
   */
  public async disconnectWallet(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.params;
      
      await walletAdapterService.disconnectUserWallet(userId);
      
      res.json({
        success: true,
        message: 'Wallet disconnected successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: {
          code: 'DISCONNECTION_FAILED',
          message: error.message
        }
      });
    }
  }
}
```

### 3. Update Routes

```typescript
// backend/wallet-service/src/routes/adapter.ts
import { Router } from 'express';
import { AdapterController } from '../controllers/AdapterController';

const router = Router();
const adapterController = new AdapterController();

// Initialize adapter
router.post('/initialize/:userId', adapterController.initializeAdapter);

// Connect to wallet
router.post('/connect/:userId', adapterController.connectWallet);

// Get balance
router.get('/balance/:walletId', adapterController.getBalance);

// Send transaction
router.post('/transaction/:walletId', adapterController.sendTransaction);

// Sign message
router.post('/sign/:walletId', adapterController.signMessage);

// Switch network
router.post('/network/:walletId', adapterController.switchNetwork);

// Disconnect
router.post('/disconnect/:userId', adapterController.disconnectWallet);

export default router;
```

## Frontend Integration

### React Integration

```typescript
// frontend/src/services/WalletService.ts
import { 
  UniversalWalletManager, 
  WalletAdapter, 
  WalletConnectionState 
} from '@adapters/wallets';

export class WalletService {
  private walletManager: UniversalWalletManager | null = null;
  private currentAdapter: WalletAdapter | null = null;
  private eventCallbacks: Map<string, Function[]> = new Map();

  constructor() {
    this.initializeEventSystem();
  }

  /**
   * Initialize wallet service
   */
  public async initialize(userPreferences?: {
    preferredWallet?: string;
    network?: 'mainnet' | 'testnet';
    autoConnect?: boolean;
  }): Promise<string[]> {
    this.walletManager = new UniversalWalletManager({
      network: userPreferences?.network || 'mainnet',
      supportedChains: ['ethereum', 'polygon', 'bsc'],
      autoDetect: true,
      priority: userPreferences?.preferredWallet as any || 'auto',
      fallbackEnabled: true
    });

    const availableWallets = await this.walletManager.initialize();
    return availableWallets;
  }

  /**
   * Connect to best available wallet
   */
  public async connectBest(): Promise<{
    adapter: WalletAdapter;
    connectionState: WalletConnectionState;
  }> {
    if (!this.walletManager) {
      throw new Error('Wallet service not initialized');
    }

    const { adapter, connectionState } = await this.walletManager.connectBest();
    this.currentAdapter = adapter;
    
    this.setupAdapterEvents(adapter);
    
    return { adapter, connectionState };
  }

  /**
   * Connect to specific wallet
   */
  public async connectToWallet(walletType: string): Promise<{
    adapter: WalletAdapter;
    connectionState: WalletConnectionState;
  }> {
    if (!this.walletManager) {
      throw new Error('Wallet service not initialized');
    }

    const { adapter, connectionState } = await this.walletManager.connect(walletType as any);
    this.currentAdapter = adapter;
    
    this.setupAdapterEvents(adapter);
    
    return { adapter, connectionState };
  }

  /**
   * Get current adapter
   */
  public getCurrentAdapter(): WalletAdapter | null {
    return this.currentAdapter;
  }

  /**
   * Check if wallet is connected
   */
  public isConnected(): boolean {
    return this.currentAdapter?.isConnected() || false;
  }

  /**
   * Get current account
   */
  public async getCurrentAccount(): Promise<string | null> {
    return this.currentAdapter?.getAccount() || null;
  }

  /**
   * Send transaction
   */
  public async sendTransaction(transaction: {
    from: string;
    to: string;
    value: string;
    blockchain: string;
    network: string;
    data?: string;
  }) {
    if (!this.currentAdapter) {
      throw new Error('No wallet connected');
    }

    return await this.currentAdapter.sendTransaction(transaction);
  }

  /**
   * Sign message
   */
  public async signMessage(message: string) {
    if (!this.currentAdapter) {
      throw new Error('No wallet connected');
    }

    return await this.currentAdapter.signMessage!(message);
  }

  /**
   * Switch network
   */
  public async switchNetwork(chainId: string) {
    if (!this.currentAdapter) {
      throw new Error('No wallet connected');
    }

    await this.currentAdapter.switchChain(chainId);
  }

  /**
   * Get balance
   */
  public async getBalance() {
    if (!this.currentAdapter) {
      throw new Error('No wallet connected');
    }

    return await this.currentAdapter.getBalance();
  }

  /**
   * Disconnect wallet
   */
  public async disconnect() {
    if (this.walletManager) {
      await this.walletManager.disconnect();
    }
    
    this.currentAdapter = null;
  }

  /**
   * Event system
   */
  public on(event: string, callback: Function): void {
    if (!this.eventCallbacks.has(event)) {
      this.eventCallbacks.set(event, []);
    }
    this.eventCallbacks.get(event)!.push(callback);
  }

  public off(event: string, callback: Function): void {
    const callbacks = this.eventCallbacks.get(event);
    if (callbacks) {
      const index = callbacks.indexOf(callback);
      if (index > -1) {
        callbacks.splice(index, 1);
      }
    }
  }

  private emit(event: string, ...args: any[]): void {
    const callbacks = this.eventCallbacks.get(event);
    if (callbacks) {
      callbacks.forEach(callback => callback(...args));
    }
  }

  private initializeEventSystem(): void {
    // Initialize global event system
  }

  private setupAdapterEvents(adapter: WalletAdapter): void {
    adapter.on('connected', (account, chainId) => {
      this.emit('wallet_connected', account, chainId);
    });

    adapter.on('disconnected', () => {
      this.emit('wallet_disconnected');
    });

    adapter.on('accountChanged', (account) => {
      this.emit('account_changed', account);
    });

    adapter.on('chainChanged', (chainId) => {
      this.emit('chain_changed', chainId);
    });

    adapter.on('balanceChanged', (balance) => {
      this.emit('balance_changed', balance);
    });

    adapter.on('transactionConfirmed', (tx) => {
      this.emit('transaction_confirmed', tx);
    });

    adapter.on('transactionFailed', (error, tx) => {
      this.emit('transaction_failed', error, tx);
    });

    adapter.on('error', (error) => {
      this.emit('wallet_error', error);
    });
  }
}

// Singleton instance
export const walletService = new WalletService();
```

### React Component Example

```typescript
// frontend/src/components/WalletConnector.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { walletService } from '../services/WalletService';

interface WalletConnectorProps {
  onWalletConnected?: (account: string, adapter: any) => void;
  onWalletDisconnected?: () => void;
}

export const WalletConnector: React.FC<WalletConnectorProps> = ({
  onWalletConnected,
  onWalletDisconnected
}) => {
  const [isInitialized, setIsInitialized] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [account, setAccount] = useState<string | null>(null);
  const [adapter, setAdapter] = useState<any>(null);
  const [balance, setBalance] = useState<string | null>(null);
  const [availableWallets, setAvailableWallets] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Initialize wallet service
  useEffect(() => {
    const initialize = async () => {
      try {
        const wallets = await walletService.initialize();
        setAvailableWallets(wallets);
        setIsInitialized(true);
      } catch (err) {
        setError(err.message);
      }
    };

    initialize();
  }, []);

  // Set up event listeners
  useEffect(() => {
    const handleWalletConnected = (account: string, chainId: string) => {
      setIsConnected(true);
      setAccount(account);
      setError(null);
      onWalletConnected?.(account, walletService.getCurrentAdapter());
      
      // Get balance
      walletService.getBalance().then(balance => {
        setBalance(balance.nativeBalance);
      });
    };

    const handleWalletDisconnected = () => {
      setIsConnected(false);
      setAccount(null);
      setBalance(null);
      onWalletDisconnected?.();
    };

    const handleAccountChanged = (newAccount: string) => {
      setAccount(newAccount);
    };

    const handleChainChanged = (chainId: string) => {
      // Refresh balance on chain change
      walletService.getBalance().then(balance => {
        setBalance(balance.nativeBalance);
      });
    };

    const handleBalanceChanged = (balanceData: any) => {
      setBalance(balanceData.nativeBalance);
    };

    const handleError = (error: Error) => {
      setError(error.message);
    };

    // Register event listeners
    walletService.on('wallet_connected', handleWalletConnected);
    walletService.on('wallet_disconnected', handleWalletDisconnected);
    walletService.on('account_changed', handleAccountChanged);
    walletService.on('chain_changed', handleChainChanged);
    walletService.on('balance_changed', handleBalanceChanged);
    walletService.on('wallet_error', handleError);

    // Cleanup
    return () => {
      walletService.off('wallet_connected', handleWalletConnected);
      walletService.off('wallet_disconnected', handleWalletDisconnected);
      walletService.off('account_changed', handleAccountChanged);
      walletService.off('chain_changed', handleChainChanged);
      walletService.off('balance_changed', handleBalanceChanged);
      walletService.off('wallet_error', handleError);
    };
  }, [onWalletConnected, onWalletDisconnected]);

  const connectWallet = useCallback(async (walletType?: string) => {
    if (loading) return;
    
    setLoading(true);
    setError(null);

    try {
      const result = walletType 
        ? await walletService.connectToWallet(walletType)
        : await walletService.connectBest();
      
      setAdapter(result.adapter);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [loading]);

  const disconnectWallet = useCallback(async () => {
    setLoading(true);
    
    try {
      await walletService.disconnect();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const sendTestTransaction = useCallback(async () => {
    if (!account) return;
    
    setLoading(true);
    setError(null);
    
    try {
      const tx = await walletService.sendTransaction({
        from: account,
        to: '0x1234567890123456789012345678901234567890',
        value: '0x1', // Small test amount
        blockchain: 'ethereum',
        network: 'mainnet'
      });
      
      console.log('Transaction sent:', tx.hash);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [account]);

  if (!isInitialized) {
    return <div>Initializing wallet service...</div>;
  }

  if (error) {
    return (
      <div className="error">
        <p>Error: {error}</p>
        <button onClick={() => setError(null)}>Dismiss</button>
      </div>
    );
  }

  return (
    <div className="wallet-connector">
      {!isConnected ? (
        <div className="wallet-selector">
          <h3>Select a wallet:</h3>
          <div className="wallet-buttons">
            <button 
              onClick={() => connectWallet()}
              disabled={loading}
            >
              {loading ? 'Connecting...' : 'Auto Connect'}
            </button>
            
            {availableWallets.map(walletType => (
              <button
                key={walletType}
                onClick={() => connectWallet(walletType)}
                disabled={loading}
                className={`wallet-${walletType}`}
              >
                {loading ? 'Connecting...' : `Connect ${walletType}`}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="wallet-info">
          <div className="connection-status">
            <span className="status-indicator connected"></span>
            Connected to {adapter?.name}
          </div>
          
          <div className="account-info">
            <p><strong>Account:</strong> {account}</p>
            <p><strong>Balance:</strong> {balance} ETH</p>
          </div>
          
          <div className="actions">
            <button onClick={sendTestTransaction} disabled={loading}>
              {loading ? 'Sending...' : 'Send Test Transaction'}
            </button>
            <button onClick={disconnectWallet} disabled={loading}>
              {loading ? 'Disconnecting...' : 'Disconnect'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default WalletConnector;
```

## Deployment Instructions

### 1. Build Adapters

```bash
cd adapters/wallets
npm install
npm run build
```

### 2. Deploy to npm Registry

```bash
npm publish
```

### 3. Update Backend Service

```bash
cd backend/wallet-service
npm install @adapters/wallets@latest
```

### 4. Update Frontend

```bash
cd frontend
npm install @adapters/wallets@latest
```

### 5. Environment Variables

Update environment variables for wallet service:

```bash
# Backend environment variables
WALLET_NETWORK=mainnet
WALLETCONNECT_PROJECT_ID=your-project-id
ADAPTER_DEBUG=true
MAX_RECONNECT_ATTEMPTS=3

# Frontend environment variables
REACT_APP_WALLET_NETWORK=mainnet
REACT_APP_WALLETCONNECT_PROJECT_ID=your-project-id
```

### 6. Docker Deployment

Create Dockerfiles for both backend and frontend:

```dockerfile
# Backend Dockerfile
FROM node:16-alpine
WORKDIR /app
COPY backend/wallet-service/package*.json ./
RUN npm ci --only=production
COPY backend/wallet-service/dist ./dist
COPY backend/wallet-service/node_modules ./node_modules
EXPOSE 3000
CMD ["npm", "start"]
```

### 7. Kubernetes Deployment

```yaml
# wallet-adapter-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: wallet-adapter-service
spec:
  replicas: 3
  selector:
    matchLabels:
      app: wallet-adapter
  template:
    metadata:
      labels:
        app: wallet-adapter
    spec:
      containers:
      - name: wallet-adapter
        image: wallet-adapter:latest
        ports:
        - containerPort: 3000
        env:
        - name: WALLET_NETWORK
          value: "mainnet"
        - name: WALLETCONNECT_PROJECT_ID
          valueFrom:
            secretKeyRef:
              name: wallet-secrets
              key: walletconnect-project-id
```

## Monitoring and Logging

### Health Checks

```typescript
// backend/wallet-service/src/health/AdapterHealthCheck.ts
import { Request, Response } from 'express';
import { walletAdapterService } from '../adapters/WalletAdapterService';

export class AdapterHealthCheck {
  public async check(req: Request, res: Response): Promise<void> {
    try {
      // Test adapter initialization
      const testWalletManager = new UniversalWalletManager({
        network: 'mainnet',
        supportedChains: ['ethereum']
      });
      
      await testWalletManager.initialize();
      
      res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        adapters: {
          available: testWalletManager.getAvailableTypes(),
          count: testWalletManager.getAvailableTypes().length
        }
      });
    } catch (error) {
      res.status(503).json({
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        error: error.message
      });
    }
  }
}
```

### Metrics

```typescript
// Collect adapter usage metrics
const metrics = {
  connectionAttempts: 0,
  successfulConnections: 0,
  failedConnections: 0,
  transactionsSent: 0,
  errorsByType: new Map<string, number>()
};
```

## Security Considerations

### 1. Secure Configuration

- Store WalletConnect project ID in environment variables
- Use HTTPS for all communications
- Implement proper CORS policies
- Validate all user inputs

### 2. Transaction Security

- Always validate transactions before signing
- Implement transaction simulation
- Set appropriate gas limits
- Monitor for suspicious activities

### 3. Session Management

- Implement proper session timeouts
- Clean up disconnected sessions
- Use secure storage for sensitive data
- Implement rate limiting

## Troubleshooting

### Common Issues

1. **MetaMask not detected**: Ensure extension is installed and enabled
2. **WalletConnect QR code not showing**: Check project ID configuration
3. **Transaction failing**: Verify network settings and gas configuration
4. **Connection timeout**: Adjust timeout settings and check network

### Debug Mode

Enable debug logging:

```typescript
const adapter = new MetaMaskAdapter({
  network: 'mainnet',
  debug: true, // Enable detailed logging
  supportedChains: ['ethereum']
});
```

### Error Monitoring

Set up error tracking for production:

```typescript
// Integrate with monitoring service
import { captureException } from '@sentry/node';

adapter.on('error', (error) => {
  captureException(error, {
    tags: {
      wallet_type: adapter.name,
      user_id: getCurrentUserId()
    }
  });
});
```

This deployment guide provides a comprehensive roadmap for integrating the wallet adapters into your existing infrastructure while maintaining security, performance, and reliability.