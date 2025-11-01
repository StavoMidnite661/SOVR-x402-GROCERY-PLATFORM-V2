import { Router, Request, Response } from 'express';
import { body, param, query } from 'express-validator';
import { validationMiddleware } from '../middleware/validation';
import { db } from '../database/connection';
import { User, UserStatus } from '../types';
import { logger } from '../database/logger';

const router = Router();

/**
 * @swagger
 * /api/users/{id}:
 *   get:
 *     summary: Get user by ID
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: User ID
 *     responses:
 *       200:
 *         description: User details
 *       404:
 *         description: User not found
 *       401:
 *         description: Unauthorized
 */
router.get('/:id',
  [
    param('id').isUUID().withMessage('Valid user ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const user = await getUserById(req.params.id);
      
      if (!user) {
        return res.status(404).json({
          success: false,
          error: 'User not found'
        });
      }

      res.json({
        success: true,
        data: user
      });
    } catch (error) {
      logger.error('Get user error', {
        userId: req.params.id,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

/**
 * @swagger
 * /api/users/{id}/status:
 *   get:
 *     summary: Get user status summary
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: User ID
 *     responses:
 *       200:
 *         description: User status summary
 */
router.get('/:id/status',
  [
    param('id').isUUID().withMessage('Valid user ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const user = await getUserById(req.params.id);
      
      if (!user) {
        return res.status(404).json({
          success: false,
          error: 'User not found'
        });
      }

      // Get account summary
      const accountQuery = `
        SELECT 
          COUNT(*) as total_accounts,
          COUNT(CASE WHEN status = 'ACTIVE' THEN 1 END) as active_accounts,
          SUM(CASE WHEN status = 'ACTIVE' THEN balance_amount::decimal ELSE 0 END) as total_balance
        FROM accounts 
        WHERE user_id = $1
      `;
      
      const accountResult = await db.query(accountQuery, [req.params.id]);
      const accountSummary = accountResult.rows[0];

      // Get wallet summary
      const walletQuery = `
        SELECT 
          COUNT(*) as total_wallets,
          COUNT(CASE WHEN status = 'ACTIVE' THEN 1 END) as active_wallets,
          array_agg(DISTINCT chain) as chains
        FROM wallets 
        WHERE user_id = $1
      `;
      
      const walletResult = await db.query(walletQuery, [req.params.id]);
      const walletSummary = walletResult.rows[0];

      res.json({
        success: true,
        data: {
          user: {
            id: user.id,
            email: user.email,
            firstName: user.first_name,
            lastName: user.last_name,
            status: user.status,
            kycStatus: user.kyc_status,
            amlStatus: user.aml_status,
            riskLevel: user.risk_level,
            createdAt: user.created_at,
            lastLoginAt: user.last_login_at
          },
          accounts: accountSummary,
          wallets: walletSummary
        }
      });
    } catch (error) {
      logger.error('Get user status error', {
        userId: req.params.id,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

/**
 * @swagger
 * /api/users/{id}/accounts:
 *   get:
 *     summary: Get user's accounts summary
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: User ID
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *         description: Number of accounts to return
 *     responses:
 *       200:
 *         description: User accounts
 */
router.get('/:id/accounts',
  [
    param('id').isUUID().withMessage('Valid user ID is required'),
    query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be 1-100'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const limit = parseInt(req.query.limit as string) || 10;
      
      const query = `
        SELECT a.*, w.address as wallet_address, w.chain, w.label as wallet_label
        FROM accounts a
        JOIN wallets w ON a.wallet_id = w.id
        WHERE a.user_id = $1
        ORDER BY a.created_at DESC
        LIMIT $2
      `;
      
      const result = await db.query(query, [req.params.id, limit]);
      
      const accounts = result.rows.map(row => ({
        id: row.id,
        accountNumber: row.account_number,
        accountType: row.account_type,
        status: row.status,
        currency: row.currency,
        balance: {
          amount: row.balance_amount,
          available: row.balance_available,
          pending: row.balance_pending,
          reserved: row.balance_reserved
        },
        wallet: {
          id: row.wallet_id,
          address: row.wallet_address,
          chain: row.chain,
          label: row.wallet_label
        },
        createdAt: row.created_at,
        lastTransactionAt: row.last_transaction_at
      }));

      res.json({
        success: true,
        data: accounts
      });
    } catch (error) {
      logger.error('Get user accounts error', {
        userId: req.params.id,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

/**
 * @swagger
 * /api/users/{id}/activity:
 *   get:
 *     summary: Get user activity summary
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: User ID
 *       - in: query
 *         name: days
 *         schema:
 *           type: integer
 *           default: 30
 *         description: Number of days of activity to retrieve
 *     responses:
 *       200:
 *         description: User activity summary
 */
router.get('/:id/activity',
  [
    param('id').isUUID().withMessage('Valid user ID is required'),
    query('days').optional().isInt({ min: 1, max: 365 }).withMessage('Days must be between 1 and 365'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const days = parseInt(req.query.days as string) || 30;
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);
      
      const query = `
        SELECT 
          COUNT(*) as total_transactions,
          COUNT(CASE WHEN type = 'DEPOSIT' THEN 1 END) as deposits,
          COUNT(CASE WHEN type = 'WITHDRAWAL' THEN 1 END) as withdrawals,
          COUNT(CASE WHEN type = 'TRANSFER' THEN 1 END) as transfers,
          SUM(CASE WHEN type = 'DEPOSIT' THEN amount::decimal ELSE 0 END) as total_deposits,
          SUM(CASE WHEN type = 'WITHDRAWAL' THEN amount::decimal ELSE 0 END) as total_withdrawals,
          COUNT(CASE WHEN status = 'CONFIRMED' THEN 1 END) as confirmed_transactions,
          COUNT(CASE WHEN status = 'FAILED' THEN 1 END) as failed_transactions
        FROM transactions t
        JOIN accounts a ON t.account_id = a.id
        WHERE a.user_id = $1 AND t.created_at >= $2
      `;
      
      const result = await db.query(query, [req.params.id, startDate]);
      const activity = result.rows[0];

      // Get recent transactions
      const recentQuery = `
        SELECT t.*, a.account_number, w.label as wallet_label
        FROM transactions t
        JOIN accounts a ON t.account_id = a.id
        JOIN wallets w ON t.wallet_id = w.id
        WHERE a.user_id = $1
        ORDER BY t.created_at DESC
        LIMIT 10
      `;
      
      const recentResult = await db.query(recentQuery, [req.params.id]);
      
      const recentTransactions = recentResult.rows.map(row => ({
        id: row.id,
        type: row.type,
        amount: row.amount,
        currency: row.currency,
        status: row.status,
        description: row.description,
        createdAt: row.created_at
      }));

      res.json({
        success: true,
        data: {
          summary: {
            ...activity,
            period: {
              days,
              startDate,
              endDate: new Date()
            }
          },
          recentTransactions
        }
      });
    } catch (error) {
      logger.error('Get user activity error', {
        userId: req.params.id,
        days: req.query.days,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

// Helper functions

async function getUserById(id: string): Promise<User | null> {
  const query = `
    SELECT 
      id, email, first_name, last_name, date_of_birth, phone_number,
      kyc_status, kyc_verified_at, aml_status, aml_checked_at,
      sanctions_screened, sanctions_screened_at, risk_score, risk_level,
      status, last_login_at, login_attempts, locked_until,
      created_at, updated_at, metadata
    FROM users 
    WHERE id = $1
  `;
  
  const result = await db.query(query, [id]);
  
  if (result.rows.length === 0) {
    return null;
  }
  
  const row = result.rows[0];
  
  return {
    id: row.id,
    email: row.email,
    passwordHash: '', // Don't return password hash
    firstName: row.first_name,
    lastName: row.last_name,
    dateOfBirth: row.date_of_birth ? new Date(row.date_of_birth) : undefined,
    phoneNumber: row.phone_number,
    kycStatus: row.kyc_status,
    kycVerifiedAt: row.kyc_verified_at ? new Date(row.kyc_verified_at) : undefined,
    amlStatus: row.aml_status,
    amlCheckedAt: row.aml_checked_at ? new Date(row.aml_checked_at) : undefined,
    sanctionsScreened: row.sanctions_screened,
    sanctionsScreenedAt: row.sanctions_screened_at ? new Date(row.sanctions_screened_at) : undefined,
    riskScore: parseFloat(row.risk_score || '0'),
    riskLevel: row.risk_level,
    status: row.status,
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at) : undefined,
    loginAttempts: row.login_attempts || 0,
    lockedUntil: row.locked_until ? new Date(row.locked_until) : undefined,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    metadata: row.metadata
  };
}

export { router as userRoutes };
