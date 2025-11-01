import { db } from '../database/connection';
import { redis } from '../database/redis';
import { logger } from '../database/logger';
import { eventStore } from './event-sourcing.service';
import { blockchainService } from '../blockchain/blockchain.service';
import { CacheManager } from '../database/redis';
import { 
  Account, 
  CreateAccountRequest, 
  UpdateAccountRequest, 
  AccountStatus, 
  AccountType, 
  Balance,
  NotFoundError, 
  ValidationError, 
  ConflictError,
  AccountServiceError 
} from '../types';
import { FinancialMath } from '../utils/financial-math';
import { v4 as uuidv4 } from 'uuid';

/**
 * Account Service - Core business logic for account management
 * Implements real-time blockchain verification and comprehensive account operations
 */
export class AccountService {
  /**
   * Create a new account with blockchain verification
   */
  async createAccount(request: CreateAccountRequest): Promise<Account> {
    try {
      // Validate request
      this.validateCreateAccountRequest(request);

      // Verify wallet exists and belongs to user
      const wallet = await this.getWalletById(request.walletId);
      if (!wallet) {
        throw new NotFoundError('Wallet not found');
      }

      if (wallet.userId !== request.userId) {
        throw new ValidationError('Wallet does not belong to user');
      }

      // Verify user has KYC and AML clearance
      const user = await this.getUserById(request.userId);
      if (!user) {
        throw new NotFoundError('User not found');
      }

      if (user.kycStatus !== 'VERIFIED') {
        throw new ValidationError('User KYC not verified');
      }

      if (user.amlStatus === 'BLOCKED' || user.amlStatus === 'FLAGGED') {
        throw new ValidationError('User AML status not acceptable');
      }

      // Generate unique account number
      const accountNumber = await this.generateAccountNumber();

      // Real-time blockchain verification - get current balance from blockchain
      const realTimeBalance = await blockchainService.getRealTimeBalance(
        wallet.address,
        wallet.chain
      );

      // Create account in database
      const account = await db.transaction(async (client) => {
        const query = `
          INSERT INTO accounts (
            user_id, wallet_id, account_number, account_type, status,
            currency, balance_amount, balance_available, daily_limit,
            monthly_limit, yearly_limit, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          RETURNING *
        `;

        const values = [
          request.userId,
          request.walletId,
          accountNumber,
          request.accountType,
          AccountStatus.ACTIVE,
          request.currency,
          realTimeBalance.amount.toString(),
          realTimeBalance.amount.toString(),
          request.dailyLimit || '1000000',
          request.monthlyLimit || '25000000',
          request.yearlyLimit || '100000000'
        ];

        const result = await client.query(query, values);
        
        if (result.rows.length === 0) {
          throw new Error('Failed to create account');
        }

        return result.rows[0];
      });

      // Cache account data
      const accountData = this.mapDbRowToAccount(account);
      await CacheManager.cacheAccount(account.id, accountData);

      // Create domain events for event sourcing
      await eventStore.createEvent(
        account.id,
        'Account',
        'AccountCreated',
        {
          userId: request.userId,
          walletId: request.walletId,
          accountNumber,
          accountType: request.accountType,
          currency: request.currency,
          initialBalance: realTimeBalance.amount.toString()
        }
      );

      await eventStore.createEvent(
        account.id,
        'Account',
        'BalanceVerified',
        {
          balance: realTimeBalance.amount.toString(),
          currency: realTimeBalance.currency,
          chain: realTimeBalance.chain,
          blockNumber: realTimeBalance.confirmationLevel,
          verifiedAt: new Date().toISOString()
        }
      );

      logger.info('Account created successfully', {
        accountId: account.id,
        userId: request.userId,
        accountNumber,
        accountType: request.accountType
      });

      return accountData;
    } catch (error) {
      logger.error('Failed to create account', {
        userId: request.userId,
        walletId: request.walletId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get account by ID with real-time balance verification
   */
  async getAccount(id: string): Promise<Account | null> {
    try {
      // Try cache first
      let account = await CacheManager.getCachedAccount(id);

      if (!account) {
        // Fetch from database
        const query = `
          SELECT a.*, 
                 u.email, u.first_name, u.last_name, u.kyc_status, u.aml_status,
                 w.address, w.chain, w.label as wallet_label
          FROM accounts a
          JOIN users u ON a.user_id = u.id
          JOIN wallets w ON a.wallet_id = w.id
          WHERE a.id = $1
        `;

        const result = await db.query(query, [id]);

        if (result.rows.length === 0) {
          return null;
        }

        account = this.mapDbRowToAccount(result.rows[0]);
        
        // Cache the account
        await CacheManager.cacheAccount(id, account);
      }

      // Get real-time balance from blockchain if needed
      const realTimeBalance = await blockchainService.getRealTimeBalance(
        account.walletId || '',
        (account.balance?.chain as any) || 'ethereum'
      );

      // Update balance if significantly different
      const cachedBalance = account.balance?.amount || FinancialMath.ZERO;
      const balanceDiff = FinancialMath.abs(realTimeBalance.amount.minus(cachedBalance));
      const balanceThreshold = FinancialMath.from('0.001'); // 0.001 token threshold

      if (balanceDiff.gt(balanceThreshold)) {
        await this.updateAccountBalance(account.id, realTimeBalance);
        account.balance = realTimeBalance;
      }

      return account;
    } catch (error) {
      logger.error('Failed to get account', {
        accountId: id,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Update account information
   */
  async updateAccount(id: string, request: UpdateAccountRequest): Promise<Account> {
    try {
      const account = await this.getAccount(id);
      if (!account) {
        throw new NotFoundError('Account not found');
      }

      const updates: string[] = [];
      const values: any[] = [];
      let paramCount = 1;

      if (request.accountNumber) {
        // Check if account number is unique
        const existingAccount = await this.getAccountByNumber(request.accountNumber);
        if (existingAccount && existingAccount.id !== id) {
          throw new ConflictError('Account number already exists');
        }

        updates.push(`account_number = $${paramCount++}`);
        values.push(request.accountNumber);
      }

      if (request.status) {
        updates.push(`status = $${paramCount++}`);
        values.push(request.status);
      }

      if (request.dailyLimit !== undefined) {
        updates.push(`daily_limit = $${paramCount++}`);
        values.push(request.dailyLimit);
      }

      if (request.monthlyLimit !== undefined) {
        updates.push(`monthly_limit = $${paramCount++}`);
        values.push(request.monthlyLimit);
      }

      if (request.yearlyLimit !== undefined) {
        updates.push(`yearly_limit = $${paramCount++}`);
        values.push(request.yearlyLimit);
      }

      if (updates.length === 0) {
        return account; // No updates
      }

      updates.push(`updated_at = CURRENT_TIMESTAMP`);
      values.push(id);

      const query = `
        UPDATE accounts 
        SET ${updates.join(', ')}
        WHERE id = $${paramCount}
        RETURNING *
      `;

      const result = await db.query(query, values);

      if (result.rows.length === 0) {
        throw new NotFoundError('Account not found after update');
      }

      const updatedAccount = this.mapDbRowToAccount(result.rows[0]);

      // Cache updated account
      await CacheManager.cacheAccount(id, updatedAccount);

      // Create domain event
      await eventStore.createEvent(
        id,
        'Account',
        'AccountUpdated',
        {
          previousStatus: account.status,
          newStatus: updatedAccount.status,
          updates: request
        }
      );

      logger.info('Account updated successfully', {
        accountId: id,
        updates
      });

      return updatedAccount;
    } catch (error) {
      logger.error('Failed to update account', {
        accountId: id,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Delete account (soft delete by setting status to CLOSED)
   */
  async deleteAccount(id: string): Promise<void> {
    try {
      const account = await this.getAccount(id);
      if (!account) {
        throw new NotFoundError('Account not found');
      }

      // Update status to CLOSED
      await this.updateAccount(id, { status: AccountStatus.CLOSED });

      // Create domain event
      await eventStore.createEvent(
        id,
        'Account',
        'AccountDeleted',
        {
          accountNumber: account.accountNumber,
          deletedAt: new Date().toISOString()
        }
      );

      // Invalidate cache
      await CacheManager.invalidateCache(`account:${id}`);

      logger.info('Account deleted successfully', {
        accountId: id,
        accountNumber: account.accountNumber
      });
    } catch (error) {
      logger.error('Failed to delete account', {
        accountId: id,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get all accounts for a user
   */
  async getAccountsByUser(userId: string): Promise<Account[]> {
    try {
      const query = `
        SELECT a.*, 
               u.email, u.first_name, u.last_name, u.kyc_status, u.aml_status,
               w.address, w.chain, w.label as wallet_label
        FROM accounts a
        JOIN users u ON a.user_id = u.id
        JOIN wallets w ON a.wallet_id = w.id
        WHERE a.user_id = $1 AND a.status != 'CLOSED'
        ORDER BY a.created_at DESC
      `;

      const result = await db.query(query, [userId]);

      const accounts = result.rows.map(row => this.mapDbRowToAccount(row));

      logger.info('Retrieved user accounts', {
        userId,
        accountCount: accounts.length
      });

      return accounts;
    } catch (error) {
      logger.error('Failed to get user accounts', {
        userId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Update account balance with real-time verification
   */
  async updateBalance(accountId: string, amount: string, type: 'available' | 'pending' | 'reserved'): Promise<void> {
    try {
      const account = await this.getAccount(accountId);
      if (!account) {
        throw new NotFoundError('Account not found');
      }

      // Real-time blockchain verification
      const realTimeBalance = await blockchainService.getRealTimeBalance(
        account.walletId || '',
        account.balance?.chain as any
      );

      // Validate balance update
      this.validateBalanceUpdate(amount, realTimeBalance.amount);

      // Update in database
      const columnMap = {
        available: 'balance_available',
        pending: 'balance_pending',
        reserved: 'balance_reserved'
      };

      const column = columnMap[type];
      const query = `
        UPDATE accounts 
        SET ${column} = $1, last_transaction_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE id = $2
      `;

      await db.query(query, [amount, accountId]);

      // Update total balance
      const availableBalance = await this.getAccountBalance(accountId, 'available');
      const pendingBalance = await this.getAccountBalance(accountId, 'pending');
      const reservedBalance = await this.getAccountBalance(accountId, 'reserved');

      const totalBalance = FinancialMath.add(
        FinancialMath.add(availableBalance, pendingBalance),
        reservedBalance
      );

      await db.query(
        'UPDATE accounts SET balance_amount = $1 WHERE id = $2',
        [totalBalance.toString(), accountId]
      );

      // Update cache
      const updatedAccount = await this.getAccount(accountId);
      if (updatedAccount) {
        await CacheManager.cacheAccount(accountId, updatedAccount);
      }

      // Create balance snapshot for audit trail
      await this.createBalanceSnapshot(accountId, realTimeBalance);

      // Create domain event
      await eventStore.createEvent(
        accountId,
        'Account',
        'BalanceUpdated',
        {
          type,
          oldBalance: account.balance?.amount?.toString() || '0',
          newBalance: amount,
          realTimeVerifiedBalance: realTimeBalance.amount.toString(),
          chain: realTimeBalance.chain
        }
      );

      logger.balanceUpdate(accountId, account.balance?.amount?.toString() || '0', amount, {
        type,
        verifiedBalance: realTimeBalance.amount.toString()
      });
    } catch (error) {
      logger.error('Failed to update account balance', {
        accountId,
        type,
        amount,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Check if account can handle the requested amount (limits and balances)
   */
  async checkLimits(accountId: string, amount: string): Promise<boolean> {
    try {
      const account = await this.getAccount(accountId);
      if (!account) {
        throw new NotFoundError('Account not found');
      }

      if (account.status !== AccountStatus.ACTIVE) {
        return false;
      }

      const amountBN = FinancialMath.from(amount);

      // Check available balance
      if (FinancialMath.gt(amountBN, account.balance?.amount || FinancialMath.ZERO)) {
        return false;
      }

      // Check daily limit
      if (account.dailyLimit && 
          FinancialMath.gt(FinancialMath.add(account.dailyUsed || FinancialMath.ZERO, amountBN), account.dailyLimit)) {
        return false;
      }

      // Check monthly limit
      if (account.monthlyLimit && 
          FinancialMath.gt(FinancialMath.add(account.monthlyUsed || FinancialMath.ZERO, amountBN), account.monthlyLimit)) {
        return false;
      }

      // Check yearly limit
      if (account.yearlyLimit && 
          FinancialMath.gt(FinancialMath.add(account.yearlyUsed || FinancialMath.ZERO, amountBN), account.yearlyLimit)) {
        return false;
      }

      return true;
    } catch (error) {
      logger.error('Failed to check account limits', {
        accountId,
        amount,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // Private helper methods

  private validateCreateAccountRequest(request: CreateAccountRequest): void {
    if (!request.userId || !request.walletId || !request.accountType || !request.currency) {
      throw new ValidationError('Missing required fields: userId, walletId, accountType, currency');
    }

    if (!Object.values(AccountType).includes(request.accountType)) {
      throw new ValidationError('Invalid account type');
    }

    // Validate limits if provided
    if (request.dailyLimit && FinancialMath.lt(FinancialMath.from(request.dailyLimit), FinancialMath.ZERO)) {
      throw new ValidationError('Daily limit must be positive');
    }

    if (request.monthlyLimit && FinancialMath.lt(FinancialMath.from(request.monthlyLimit), FinancialMath.ZERO)) {
      throw new ValidationError('Monthly limit must be positive');
    }

    if (request.yearlyLimit && FinancialMath.lt(FinancialMath.from(request.yearlyLimit), FinancialMath.ZERO)) {
      throw new ValidationError('Yearly limit must be positive');
    }
  }

  private validateBalanceUpdate(newAmount: string, realTimeBalance: any): void {
    const newAmountBN = FinancialMath.from(newAmount);
    
    // Basic validation
    if (newAmountBN.lt(FinancialMath.ZERO)) {
      throw new ValidationError('Balance cannot be negative');
    }

    // Validate against real-time blockchain balance
    const tolerance = FinancialMath.from('0.01'); // 1% tolerance
    const difference = FinancialMath.abs(newAmountBN.minus(realTimeBalance));
    
    if (difference.gt(FinancialMath.percentage(realTimeBalance, tolerance))) {
      throw new ValidationError('Balance update significantly differs from blockchain verification');
    }
  }

  private async getWalletById(walletId: string): Promise<any> {
    const query = 'SELECT * FROM wallets WHERE id = $1';
    const result = await db.query(query, [walletId]);
    return result.rows[0];
  }

  private async getUserById(userId: string): Promise<any> {
    const query = 'SELECT * FROM users WHERE id = $1';
    const result = await db.query(query, [userId]);
    return result.rows[0];
  }

  private async getAccountByNumber(accountNumber: string): Promise<Account | null> {
    const query = 'SELECT * FROM accounts WHERE account_number = $1';
    const result = await db.query(query, [accountNumber]);
    return result.rows.length > 0 ? this.mapDbRowToAccount(result.rows[0]) : null;
  }

  private async generateAccountNumber(): Promise<string> {
    const query = 'SELECT generate_account_number() as account_number';
    const result = await db.query(query);
    return result.rows[0].account_number;
  }

  private async getAccountBalance(accountId: string, type: 'available' | 'pending' | 'reserved'): Promise<any> {
    const columnMap = {
      available: 'balance_available',
      pending: 'balance_pending',
      reserved: 'balance_reserved'
    };

    const query = `SELECT ${columnMap[type]} FROM accounts WHERE id = $1`;
    const result = await db.query(query, [accountId]);
    
    return result.rows.length > 0 ? FinancialMath.from(result.rows[0][columnMap[type]]) : FinancialMath.ZERO;
  }

  private async createBalanceSnapshot(accountId: string, balance: Balance): Promise<void> {
    // This would create a balance snapshot record for audit trail
    // Implementation would depend on the specific requirements
  }

  private mapDbRowToAccount(row: any): Account {
    return {
      id: row.id,
      userId: row.user_id,
      walletId: row.wallet_id,
      accountNumber: row.account_number,
      accountType: row.account_type,
      status: row.status,
      currency: row.currency,
      balance: {
        amount: FinancialMath.from(row.balance_amount || '0'),
        decimals: 18,
        currency: row.currency,
        chain: row.balance_chain,
        lastUpdated: new Date(row.balance_last_updated),
        confirmationLevel: row.balance_confirmation_level,
        isSynced: row.balance_is_synced
      },
      availableBalance: FinancialMath.from(row.balance_available || '0'),
      pendingBalance: FinancialMath.from(row.balance_pending || '0'),
      reservedBalance: FinancialMath.from(row.balance_reserved || '0'),
      dailyLimit: row.daily_limit ? FinancialMath.from(row.daily_limit) : undefined,
      monthlyLimit: row.monthly_limit ? FinancialMath.from(row.monthly_limit) : undefined,
      yearlyLimit: row.yearly_limit ? FinancialMath.from(row.yearly_limit) : undefined,
      dailyUsed: FinancialMath.from(row.daily_used || '0'),
      monthlyUsed: FinancialMath.from(row.monthly_used || '0'),
      yearlyUsed: FinancialMath.from(row.yearly_used || '0'),
      lastTransactionAt: row.last_transaction_at ? new Date(row.last_transaction_at) : undefined,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      metadata: row.metadata
    };
  }
}

// Singleton instance
export const accountService = new AccountService();
