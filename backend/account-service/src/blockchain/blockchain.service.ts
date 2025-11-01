import { ethers } from 'ethers';
import { WebSocketProvider } from 'ethers';
import { EventEmitter } from 'events';
import { config } from '../config';
import { logger } from '../database/logger';
import { BlockchainEvent, BlockchainEventType, Balance, SupportedChain, Transaction, TransactionStatus } from '../types';
import { FinancialMath } from '../utils/financial-math';
import { CacheManager } from '../database/redis';

/**
 * Real-time blockchain service for account verification and synchronization
 * Provides live blockchain integration with WebSocket connections for real-time updates
 */
export class BlockchainService extends EventEmitter {
  private providers: Map<SupportedChain, {
    http: ethers.JsonRpcProvider;
    ws: WebSocketProvider;
  }> = new Map();
  private subscriptions: Map<string, any> = new Map(); // subscription IDs
  private isHealthy: boolean = true;

  constructor() {
    super();
    this.initializeProviders();
  }

  private initializeProviders(): void {
    try {
      // Initialize Ethereum provider
      const ethHttp = new ethers.JsonRpcProvider(config.blockchain.networks.ethereum.rpc);
      const ethWs = new WebSocketProvider(config.blockchain.networks.ethereum.ws);
      this.providers.set(SupportedChain.ETHEREUM, { http: ethHttp, ws: ethWs });

      // Initialize Polygon provider
      const polygonHttp = new ethers.JsonRpcProvider(config.blockchain.networks.polygon.rpc);
      const polygonWs = new WebSocketProvider(config.blockchain.networks.polygon.ws);
      this.providers.set(SupportedChain.POLYGON, { http: polygonHttp, ws: polygonWs });

      // Initialize BSC provider
      const bscHttp = new ethers.JsonRpcProvider(config.blockchain.networks.bsc.rpc);
      const bscWs = new WebSocketProvider(config.blockchain.networks.bsc.ws);
      this.providers.set(SupportedChain.BSC, { http: bscHttp, ws: bscWs });

      this.setupProviderEvents();
      logger.info('Blockchain providers initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize blockchain providers', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      this.isHealthy = false;
    }
  }

  private setupProviderEvents(): void {
    for (const [chain, providers] of this.providers) {
      providers.ws.on('error', (error) => {
        logger.error(`WebSocket error on ${chain}`, {
          error: error.message
        });
      });

      providers.ws.on('close', () => {
        logger.warn(`WebSocket connection closed for ${chain}`);
      });
    }
  }

  /**
   * Get real-time balance from blockchain (NOT cached)
   */
  async getRealTimeBalance(address: string, chain: SupportedChain): Promise<Balance> {
    try {
      const provider = this.providers.get(chain);
      if (!provider) {
        throw new Error(`Unsupported chain: ${chain}`);
      }

      const balanceWei = await provider.http.getBalance(address);
      const blockNumber = await provider.http.getBlockNumber();
      
      // Convert from wei to ether (18 decimals)
      const balance = FinancialMath.fromWei(balanceWei.toString(), 18);

      const balanceData: Balance = {
        amount: balance,
        decimals: 18,
        currency: 'ETH',
        chain,
        lastUpdated: new Date(),
        confirmationLevel: blockNumber,
        isSynced: true
      };

      // Log blockchain sync
      logger.blockchainSync(chain, address, blockNumber, {
        balance: balance.toString()
      });

      return balanceData;
    } catch (error) {
      logger.error('Failed to get real-time balance', {
        address,
        chain,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Subscribe to real-time balance updates for a wallet
   */
  async subscribeToWallet(walletAddress: string, chain: SupportedChain, callback: (balance: Balance) => void): Promise<string> {
    try {
      const provider = this.providers.get(chain);
      if (!provider) {
        throw new Error(`Unsupported chain: ${chain}`);
      }

      // Subscribe to balance changes via WebSocket
      const subscriptionId = await provider.ws.on('block', async (blockNumber) => {
        try {
          const balanceWei = await provider.http.getBalance(walletAddress);
          const balance = FinancialMath.fromWei(balanceWei.toString(), 18);
          
          const balanceData: Balance = {
            amount: balance,
            decimals: 18,
            currency: 'ETH',
            chain,
            lastUpdated: new Date(),
            confirmationLevel: blockNumber,
            isSynced: true
          };

          callback(balanceData);

          // Cache the updated balance
          await CacheManager.cacheBalance(`${walletAddress}:${chain}`, balanceData);
        } catch (error) {
          logger.error('Error in balance subscription callback', {
            walletAddress,
            chain,
            error: error instanceof Error ? error.message : 'Unknown error'
          });
        }
      });

      const subscriptionKey = `${walletAddress}:${chain}`;
      this.subscriptions.set(subscriptionKey, subscriptionId);
      
      logger.info('Subscribed to wallet balance updates', {
        walletAddress,
        chain
      });

      return subscriptionKey;
    } catch (error) {
      logger.error('Failed to subscribe to wallet', {
        walletAddress,
        chain,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Unsubscribe from wallet updates
   */
  async unsubscribeFromWallet(walletAddress: string, chain: SupportedChain): Promise<void> {
    const subscriptionKey = `${walletAddress}:${chain}`;
    const subscription = this.subscriptions.get(subscriptionKey);
    
    if (subscription) {
      try {
        await subscription.remove();
        this.subscriptions.delete(subscriptionKey);
        
        logger.info('Unsubscribed from wallet updates', {
          walletAddress,
          chain
        });
      } catch (error) {
        logger.error('Error unsubscribing from wallet', {
          walletAddress,
          chain,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }
  }

  /**
   * Get transaction history from blockchain
   */
  async getTransactionHistory(
    address: string,
    chain: SupportedChain,
    limit: number = 100,
    startBlock?: number
  ): Promise<Transaction[]> {
    try {
      const provider = this.providers.get(chain);
      if (!provider) {
        throw new Error(`Unsupported chain: ${chain}`);
      }

      const filter = {
        fromBlock: startBlock || (await provider.http.getBlockNumber()) - 10000,
        toBlock: 'latest',
        address: null, // All transactions
        topics: [] // All events
      };

      const logs = await provider.http.getLogs({
        fromBlock: filter.fromBlock,
        toBlock: filter.toBlock,
        address: address,
        topics: []
      });

      const transactions: Transaction[] = [];

      for (let i = 0; i < Math.min(logs.length, limit); i++) {
        const log = logs[i];
        
        try {
          const tx = await provider.http.getTransaction(log.transactionHash);
          if (tx) {
            const status = tx.blockNumber ? TransactionStatus.CONFIRMED : TransactionStatus.PENDING;
            
            const transaction: Transaction = {
              id: `${log.transactionHash}-${i}`,
              accountId: '', // Will be set by the account service
              walletId: '', // Will be set by the account service
              transactionHash: log.transactionHash,
              blockNumber: tx.blockNumber || undefined,
              type: tx.to?.toLowerCase() === address.toLowerCase() ? 
                TransactionType.DEPOSIT : TransactionType.TRANSFER,
              amount: FinancialMath.fromWei(tx.value.toString(), 18),
              fee: tx.gasPrice ? 
                FinancialMath.fromWei(tx.gasPrice.mul(tx.gasLimit).toString(), 18) : 
                FinancialMath.ZERO,
              currency: 'ETH',
              chain,
              status,
              fromAddress: tx.from,
              toAddress: tx.to || '',
              confirmations: tx.blockNumber ? 
                await this.getConfirmations(tx.blockNumber, chain) : 0,
              requiredConfirmations: config.blockchain.confirmations,
              createdAt: new Date(tx.blockTimestamp || Date.now()),
              updatedAt: new Date()
            };

            transactions.push(transaction);
          }
        } catch (txError) {
          logger.warn('Error processing transaction', {
            transactionHash: log.transactionHash,
            error: txError instanceof Error ? txError.message : 'Unknown error'
          });
        }
      }

      logger.info('Retrieved transaction history', {
        address,
        chain,
        count: transactions.length,
        limit
      });

      return transactions;
    } catch (error) {
      logger.error('Failed to get transaction history', {
        address,
        chain,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Verify transaction status on blockchain
   */
  async verifyTransaction(txHash: string, chain: SupportedChain): Promise<boolean> {
    try {
      const provider = this.providers.get(chain);
      if (!provider) {
        throw new Error(`Unsupported chain: ${chain}`);
      }

      const receipt = await provider.http.getTransactionReceipt(txHash);
      
      if (!receipt) {
        return false; // Transaction not found or pending
      }

      return receipt.status === 1; // 1 = success, 0 = failure
    } catch (error) {
      logger.error('Failed to verify transaction', {
        txHash,
        chain,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return false;
    }
  }

  /**
   * Get confirmations count for a block
   */
  private async getConfirmations(blockNumber: number, chain: SupportedChain): Promise<number> {
    try {
      const provider = this.providers.get(chain);
      if (!provider) {
        return 0;
      }

      const currentBlock = await provider.http.getBlockNumber();
      return Math.max(0, currentBlock - blockNumber + 1);
    } catch (error) {
      logger.error('Failed to get confirmations', {
        blockNumber,
        chain,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return 0;
    }
  }

  /**
   * Subscribe to specific contract events (ERC-20 transfers, etc.)
   */
  async subscribeToContractEvents(
    contractAddress: string,
    chain: SupportedChain,
    eventFilter: any,
    callback: (event: any) => void
  ): Promise<string> {
    try {
      const provider = this.providers.get(chain);
      if (!provider) {
        throw new Error(`Unsupported chain: ${chain}`);
      }

      const subscriptionId = provider.ws.on(eventFilter, callback);
      
      logger.info('Subscribed to contract events', {
        contractAddress,
        chain,
        eventFilter
      });

      return subscriptionId;
    } catch (error) {
      logger.error('Failed to subscribe to contract events', {
        contractAddress,
        chain,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get current block number for a chain
   */
  async getBlockNumber(chain: SupportedChain): Promise<number> {
    try {
      const provider = this.providers.get(chain);
      if (!provider) {
        throw new Error(`Unsupported chain: ${chain}`);
      }

      return await provider.http.getBlockNumber();
    } catch (error) {
      logger.error('Failed to get block number', {
        chain,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Check if blockchain is responsive
   */
  async healthCheck(chain?: SupportedChain): Promise<boolean> {
    try {
      if (chain) {
        const provider = this.providers.get(chain);
        if (!provider) return false;
        
        const blockNumber = await provider.http.getBlockNumber();
        return blockNumber > 0;
      } else {
        // Check all chains
        const checks = await Promise.allSettled(
          Array.from(this.providers.keys()).map(async (chain) => {
            const provider = this.providers.get(chain);
            if (!provider) return false;
            
            const blockNumber = await provider.http.getBlockNumber();
            return blockNumber > 0;
          })
        );

        return checks.some(check => check.status === 'fulfilled' && check.value);
      }
    } catch (error) {
      logger.error('Blockchain health check failed', {
        chain,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return false;
    }
  }

  /**
   * Get network gas price
   */
  async getGasPrice(chain: SupportedChain): Promise<string> {
    try {
      const provider = this.providers.get(chain);
      if (!provider) {
        throw new Error(`Unsupported chain: ${chain}`);
      }

      const gasPrice = await provider.http.getFeeData();
      return gasPrice.gasPrice?.toString() || '0';
    } catch (error) {
      logger.error('Failed to get gas price', {
        chain,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return '0';
    }
  }

  /**
   * Close all connections
   */
  async close(): Promise<void> {
    try {
      // Unsubscribe from all subscriptions
      for (const [key, subscription] of this.subscriptions) {
        try {
          await subscription.remove();
        } catch (error) {
          logger.warn('Error removing subscription', {
            subscriptionKey: key,
            error: error instanceof Error ? error.message : 'Unknown error'
          });
        }
      }
      this.subscriptions.clear();

      // Close WebSocket providers
      for (const [chain, providers] of this.providers) {
        try {
          await providers.ws.disconnect();
        } catch (error) {
          logger.warn('Error disconnecting WebSocket provider', {
            chain,
            error: error instanceof Error ? error.message : 'Unknown error'
          });
        }
      }

      logger.info('Blockchain service connections closed');
    } catch (error) {
      logger.error('Error closing blockchain service', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  getHealthStatus(): boolean {
    return this.isHealthy;
  }
}

// Singleton instance
export const blockchainService = new BlockchainService();
