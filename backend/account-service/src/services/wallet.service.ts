import { db } from '../database/connection';
import { redis } from '../database/redis';
import { logger } from '../database/logger';
import { eventStore } from './event-sourcing.service';
import { blockchainService } from '../blockchain/blockchain.service';
import { CacheManager } from '../database/redis';
import { 
  Wallet, 
  CreateWalletRequest, 
  SupportedChain, 
  WalletType, 
  WalletStatus, 
  Balance,
  NotFoundError, 
  ValidationError, 
  ConflictError 
} from '../types';
import { FinancialMath } from '../utils/financial-math';
import { v4 as uuidv4 } from 'uuid';

/**
 * Wallet Service - Multi-wallet management with real-time blockchain verification
 * Supports multiple chains, wallet types, and real-time balance synchronization
 */
export class WalletService {
  private balanceSubscriptions: Map<string, string> = new Map(); // walletId -> subscriptionId

  /**
   * Create a new wallet for a user
   */
  async createWallet(request: CreateWalletRequest): Promise<Wallet> {
    try {
      // Validate request
      this.validateCreateWalletRequest(request);

      // Verify user exists
      const user = await this.getUserById(request.userId);
      if (!user) {
        throw new NotFoundError('User not found');
      }

      // Check maximum wallets per user
      const existingWallets = await this.getWalletsByUser(request.userId);
      if (existingWallets.length >= config.wallet.maxWalletsPerUser) {
        throw new ValidationError(`Maximum ${config.wallet.maxWalletsPerUser} wallets allowed per user`);
      }

      // Validate wallet address format
      this.validateWalletAddress(request.address, request.chain);

      // Check if wallet already exists for this user
      const existingWallet = await this.getWalletByAddress(request.address, request.chain, request.userId);
      if (existingWallet) {
        throw new ConflictError('Wallet already exists for this user and chain');
      }

      // Real-time blockchain verification of wallet address
      const realTimeBalance = await blockchainService.getRealTimeBalance(
        request.address,
        request.chain
      );

      // Generate wallet label if not provided
      const label = request.label || this.generateWalletLabel(request.userId, request.chain);

      // Create wallet in database
      const wallet = await db.transaction(async (client) => {
        // Handle default wallet setting
        if (request.isDefault) {
          // Remove default from other wallets
          await client.query(
            'UPDATE wallets SET is_default = FALSE WHERE user_id = $1 AND chain = $2',
            [request.userId, request.chain]
          );
        }

        const query = `
          INSERT INTO wallets (
            user_id, address, chain, label, type, status, is_default,
            balance_amount, balance_decimals, balance_currency, balance_chain,
            balance_last_updated, balance_confirmation_level, balance_is_synced,
            created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          RETURNING *
        `;

        const values = [
          request.userId,
          request.address.toLowerCase(),
          request.chain,
          label,
          request.type,
          WalletStatus.ACTIVE,
          request.isDefault || false,
          realTimeBalance.amount.toString(),
          realTimeBalance.decimals,
          realTimeBalance.currency,
          realTimeBalance.chain,
          realTimeBalance.lastUpdated,
          realTimeBalance.confirmationLevel,
          realTimeBalance.isSynced
        ];

        const result = await client.query(query, values);
        
        if (result.rows.length === 0) {
          throw new Error('Failed to create wallet');
        }

        return result.rows[0];
      });

      const walletData = this.mapDbRowToWallet(wallet);

      // Cache wallet data
      await CacheManager.cacheUser(request.userId, walletData);

      // Subscribe to real-time balance updates
      await this.subscribeToWalletUpdates(walletData);

      // Create domain events
      await eventStore.createEvent(
        wallet.id,
        'Wallet',
        'WalletCreated',
        {
          userId: request.userId,
          address: request.address,
          chain: request.chain,
          label,
          type: request.type,
          isDefault: request.isDefault,
          initialBalance: realTimeBalance.amount.toString()
        }
      );

      await eventStore.createEvent(
        wallet.id,
        'Wallet',
        'BalanceVerified',
        {
          balance: realTimeBalance.amount.toString(),
          currency: realTimeBalance.currency,
          chain: realTimeBalance.chain,
          blockNumber: realTimeBalance.confirmationLevel,
          verifiedAt: new Date().toISOString()
        }
      );

      logger.info('Wallet created successfully', {
        walletId: wallet.id,
        userId: request.userId,
        address: request.address,
        chain: request.chain,
        label
      });

      return walletData;
    } catch (error) {
      logger.error('Failed to create wallet', {
        userId: request.userId,
        address: request.address,
        chain: request.chain,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get wallet by ID with real-time balance verification
   */
  async getWallet(id: string): Promise<Wallet | null> {
    try {
      const query = `
        SELECT w.*, u.email, u.first_name, u.last_name
        FROM wallets w
        JOIN users u ON w.user_id = u.id
        WHERE w.id = $1 AND w.status != 'DELETED'
      `;

      const result = await db.query(query, [id]);

      if (result.rows.length === 0) {
        return null;
      }

      const wallet = this.mapDbRowToWallet(result.rows[0]);

      // Get real-time balance verification
      const realTimeBalance = await blockchainService.getRealTimeBalance(
        wallet.address,
        wallet.chain
      );

      // Update balance if significantly different
      const cachedBalance = wallet.balance?.amount || FinancialMath.ZERO;
      const balanceDiff = FinancialMath.abs(realTimeBalance.amount.minus(cachedBalance));
      const balanceThreshold = FinancialMath.from('0.001'); // 0.001 token threshold

      if (balanceDiff.gt(balanceThreshold)) {
        await this.updateWalletBalance(wallet.id, realTimeBalance);
        wallet.balance = realTimeBalance;
      }

      return wallet;
    } catch (error) {
      logger.error('Failed to get wallet', {
        walletId: id,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get all wallets for a user
   */
  async getWalletsByUser(userId: string): Promise<Wallet[]> {
    try {
      const query = `
        SELECT w.*, u.email, u.first_name, u.last_name
        FROM wallets w
        JOIN users u ON w.user_id = u.id
        WHERE w.user_id = $1 AND w.status != 'DELETED'
        ORDER BY w.is_default DESC, w.created_at DESC
      `;

      const result = await db.query(query, [userId]);

      const wallets = result.rows.map(row => this.mapDbRowToWallet(row));

      // Update balances with real-time verification
      for (const wallet of wallets) {
        try {
          const realTimeBalance = await blockchainService.getRealTimeBalance(
            wallet.address,
            wallet.chain
          );

          const cachedBalance = wallet.balance?.amount || FinancialMath.ZERO;
          const balanceDiff = FinancialMath.abs(realTimeBalance.amount.minus(cachedBalance));
          const balanceThreshold = FinancialMath.from('0.001');

          if (balanceDiff.gt(balanceThreshold)) {
            await this.updateWalletBalance(wallet.id, realTimeBalance);
            wallet.balance = realTimeBalance;
          }
        } catch (balanceError) {
          logger.warn('Failed to verify wallet balance', {
            walletId: wallet.id,
            address: wallet.address,
            chain: wallet.chain,
            error: balanceError instanceof Error ? balanceError.message : 'Unknown error'
          });
        }
      }

      logger.info('Retrieved user wallets', {
        userId,
        walletCount: wallets.length
      });

      return wallets;
    } catch (error) {
      logger.error('Failed to get user wallets', {
        userId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Update wallet balance with real-time verification
   */
  async updateBalance(walletId: string, balance: Balance): Promise<void> {
    try {
      // Real-time blockchain verification
      const realTimeBalance = await blockchainService.getRealTimeBalance(
        balance.chain === 'ethereum' ? await this.getWalletAddress(walletId) : '',
        balance.chain
      );

      // Update in database
      const query = `
        UPDATE wallets 
        SET balance_amount = $1, balance_decimals = $2, balance_currency = $3,
            balance_chain = $4, balance_last_updated = $5, 
            balance_confirmation_level = $6, balance_is_synced = $7,
            last_synced_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE id = $8
      `;

      const values = [
        realTimeBalance.amount.toString(),
        realTimeBalance.decimals,
        realTimeBalance.currency,
        realTimeBalance.chain,
        realTimeBalance.lastUpdated,
        realTimeBalance.confirmationLevel,
        realTimeBalance.isSynced,
        walletId
      ];

      await db.query(query, values);

      // Create balance snapshot
      await this.createBalanceSnapshot(walletId, realTimeBalance);

      // Create domain event
      await eventStore.createEvent(
        walletId,
        'Wallet',
        'BalanceUpdated',
        {
          oldBalance: balance.amount.toString(),
          newBalance: realTimeBalance.amount.toString(),
          currency: realTimeBalance.currency,
          chain: realTimeBalance.chain,
          verifiedAt: new Date().toISOString()
        }
      );

      logger.balanceUpdate(walletId, balance.amount.toString(), realTimeBalance.amount.toString(), {
        chain: realTimeBalance.chain
      });
    } catch (error) {
      logger.error('Failed to update wallet balance', {
        walletId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Sync wallet balance from blockchain
   */
  async syncWalletBalance(walletId: string): Promise<Balance> {
    try {
      const wallet = await this.getWallet(walletId);
      if (!wallet) {
        throw new NotFoundError('Wallet not found');
      }

      // Get real-time balance from blockchain
      const realTimeBalance = await blockchainService.getRealTimeBalance(
        wallet.address,
        wallet.chain
      );

      // Update wallet in database
      await this.updateWalletBalance(walletId, realTimeBalance);

      logger.blockchainSync(wallet.chain, wallet.address, realTimeBalance.confirmationLevel, {
        walletId,
        balance: realTimeBalance.amount.toString()
      });

      return realTimeBalance;
    } catch (error) {
      logger.error('Failed to sync wallet balance', {
        walletId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Verify wallet ownership through signature verification
   */
  async verifyWalletOwnership(walletId: string, signature: string, message?: string): Promise<boolean> {
    try {
      const wallet = await this.getWallet(walletId);
      if (!wallet) {
        throw new NotFoundError('Wallet not found');
      }

      // In a real implementation, you would:
      // 1. Create a challenge message
      // 2. Use ethers.js to verify the signature
      // 3. Check that the recovered address matches the wallet address

      // Simplified implementation - in production, use proper signature verification
      const recoveredAddress = await this.recoverAddressFromSignature(signature, message || 'Ownership verification');
      
      if (recoveredAddress.toLowerCase() !== wallet.address.toLowerCase()) {
        return false;
      }

      // Create domain event
      await eventStore.createEvent(
        walletId,
        'Wallet',
        'OwnershipVerified',
        {
          verifiedAt: new Date().toISOString(),
          address: wallet.address
        }
      );

      logger.info('Wallet ownership verified', {
        walletId,
        address: wallet.address
      });

      return true;
    } catch (error) {
      logger.error('Failed to verify wallet ownership', {
        walletId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return false;
    }
  }

  /**
   * Subscribe to real-time balance updates for a wallet
   */
  async subscribeToWalletUpdates(wallet: Wallet): Promise<void> {
    try {
      if (this.balanceSubscriptions.has(wallet.id)) {
        return; // Already subscribed
      }

      const subscriptionKey = await blockchainService.subscribeToWallet(
        wallet.address,
        wallet.chain,
        async (realTimeBalance) => {
          try {
            await this.updateWalletBalance(wallet.id, realTimeBalance);
            
            // Emit event for real-time updates
            this.emit('balance-update', {
              walletId: wallet.id,
              balance: realTimeBalance
            });
          } catch (error) {
            logger.error('Error in balance subscription callback', {
              walletId: wallet.id,
              error: error instanceof Error ? error.message : 'Unknown error'
            });
          }
        }
      );

      this.balanceSubscriptions.set(wallet.id, subscriptionKey);
      
      logger.info('Subscribed to wallet balance updates', {
        walletId: wallet.id,
        address: wallet.address,
        chain: wallet.chain
      });
    } catch (error) {
      logger.error('Failed to subscribe to wallet updates', {
        walletId: wallet.id,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * Unsubscribe from wallet updates
   */
  async unsubscribeFromWalletUpdates(walletId: string): Promise<void> {
    try {
      const subscriptionKey = this.balanceSubscriptions.get(walletId);
      
      if (subscriptionKey) {
        const wallet = await this.getWallet(walletId);
        if (wallet) {
          await blockchainService.unsubscribeFromWallet(wallet.address, wallet.chain);
        }
        
        this.balanceSubscriptions.delete(walletId);
        
        logger.info('Unsubscribed from wallet balance updates', {
          walletId
        });
      }
    } catch (error) {
      logger.error('Failed to unsubscribe from wallet updates', {
        walletId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * Get wallet balance history for analytics
   */
  async getBalanceHistory(walletId: string, days: number = 30): Promise<any[]> {
    try {
      const query = `
        SELECT * FROM balance_snapshots 
        WHERE wallet_id = $1 
        AND created_at >= CURRENT_DATE - INTERVAL '${days} days'
        ORDER BY created_at DESC
      `;

      const result = await db.query(query, [walletId]);

      return result.rows;
    } catch (error) {
      logger.error('Failed to get balance history', {
        walletId,
        days,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // Private helper methods

  private validateCreateWalletRequest(request: CreateWalletRequest): void {
    if (!request.userId || !request.address || !request.chain || !request.type) {
      throw new ValidationError('Missing required fields: userId, address, chain, type');
    }

    if (!Object.values(SupportedChain).includes(request.chain)) {
      throw new ValidationError('Unsupported blockchain');
    }

    if (!Object.values(WalletType).includes(request.type)) {
      throw new ValidationError('Invalid wallet type');
    }

    // Validate address format
    this.validateWalletAddress(request.address, request.chain);
  }

  private validateWalletAddress(address: string, chain: SupportedChain): void {
    // Basic format validation
    if (!address || typeof address !== 'string') {
      throw new ValidationError('Invalid wallet address');
    }

    // Ethereum-style address validation (0x followed by 40 hex characters)
    if (chain === SupportedChain.ETHEREUM || chain === SupportedChain.POLYGON || chain === SupportedChain.BSC) {
      const ethAddressRegex = /^0x[a-fA-F0-9]{40}$/;
      if (!ethAddressRegex.test(address)) {
        throw new ValidationError('Invalid Ethereum-style wallet address');
      }
    }
  }

  private generateWalletLabel(userId: string, chain: SupportedChain): string {
    const timestamp = Date.now().toString().slice(-4);
    return `Wallet ${chain}-${timestamp}`;
  }

  private async getUserById(userId: string): Promise<any> {
    const query = 'SELECT * FROM users WHERE id = $1';
    const result = await db.query(query, [userId]);
    return result.rows[0];
  }

  private async getWalletByAddress(address: string, chain: SupportedChain, userId: string): Promise<Wallet | null> {
    const query = `
      SELECT w.*, u.email, u.first_name, u.last_name
      FROM wallets w
      JOIN users u ON w.user_id = u.id
      WHERE w.address = $1 AND w.chain = $2 AND w.user_id = $3
    `;

    const result = await db.query(query, [address.toLowerCase(), chain, userId]);
    
    return result.rows.length > 0 ? this.mapDbRowToWallet(result.rows[0]) : null;
  }

  private async getWalletAddress(walletId: string): Promise<string> {
    const query = 'SELECT address FROM wallets WHERE id = $1';
    const result = await db.query(query, [walletId]);
    
    if (result.rows.length === 0) {
      throw new NotFoundError('Wallet not found');
    }
    
    return result.rows[0].address;
  }

  private async updateWalletBalance(walletId: string, balance: Balance): Promise<void> {
    const query = `
      UPDATE wallets 
      SET balance_amount = $1, balance_decimals = $2, balance_currency = $3,
          balance_chain = $4, balance_last_updated = $5, 
          balance_confirmation_level = $6, balance_is_synced = $7,
          last_synced_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = $8
    `;

    const values = [
      balance.amount.toString(),
      balance.decimals,
      balance.currency,
      balance.chain,
      balance.lastUpdated,
      balance.confirmationLevel,
      balance.isSynced,
      walletId
    ];

    await db.query(query, values);

    // Cache the updated balance
    await CacheManager.cacheBalance(walletId, balance);
  }

  private async createBalanceSnapshot(walletId: string, balance: Balance): Promise<void> {
    try {
      // Get current block number
      const blockNumber = await blockchainService.getBlockNumber(balance.chain);
      const blockHash = await this.getBlockHash(balance.chain, blockNumber);

      const query = `
        INSERT INTO balance_snapshots (
          wallet_id, currency, chain, amount, decimals, 
          block_number, block_hash, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
      `;

      const values = [
        walletId,
        balance.currency,
        balance.chain,
        balance.amount.toString(),
        balance.decimals,
        blockNumber,
        blockHash
      ];

      await db.query(query, values);
    } catch (error) {
      logger.warn('Failed to create balance snapshot', {
        walletId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  private async getBlockHash(chain: SupportedChain, blockNumber: number): Promise<string> {
    try {
      // This would be implemented with actual blockchain calls
      return '0x' + '0'.repeat(64); // Placeholder
    } catch (error) {
      return '0x' + '0'.repeat(64); // Return placeholder hash
    }
  }

  private async recoverAddressFromSignature(signature: string, message: string): Promise<string> {
    try {
      // Simplified implementation - in production use ethers.js
      // const recoveredAddress = ethers.utils.verifyMessage(message, signature);
      // return recoveredAddress;
      
      // Placeholder implementation
      return '0x0000000000000000000000000000000000000000';
    } catch (error) {
      throw new Error('Failed to verify signature');
    }
  }

  private mapDbRowToWallet(row: any): Wallet {
    return {
      id: row.id,
      userId: row.user_id,
      address: row.address,
      chain: row.chain,
      label: row.label,
      type: row.type,
      status: row.status,
      isDefault: row.is_default,
      balance: {
        amount: FinancialMath.from(row.balance_amount || '0'),
        decimals: row.balance_decimals || 18,
        currency: row.balance_currency || 'ETH',
        chain: row.balance_chain,
        lastUpdated: new Date(row.balance_last_updated),
        confirmationLevel: row.balance_confirmation_level || 0,
        isSynced: row.balance_is_synced || false
      },
      lastSyncedAt: row.last_synced_at ? new Date(row.last_synced_at) : undefined,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      metadata: row.metadata
    };
  }
}

// Import config (this would need to be imported properly)
import { config } from '../config';

// Singleton instance
export const walletService = new WalletService();
