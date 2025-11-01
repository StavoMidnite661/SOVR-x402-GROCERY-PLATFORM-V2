import { Router, Request, Response } from 'express';
import { body, param, query } from 'express-validator';
import { validationMiddleware } from '../middleware/validation';
import { Transaction, TransferRequest, TransactionStatus, TransactionType, SupportedChain } from '../types';
import { logger } from '../database/logger';
import { db } from '../database/connection';
import { blockchainService } from '../blockchain/blockchain.service';
import { webSocketService } from '../services/websocket.service';

const router = Router();

/**
 * @swagger
 * /api/transactions:
 *   post:
 *     summary: Create a new transaction
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - fromAccountId
 *               - toAddress
 *               - amount
 *               - currency
 *               - chain
 *             properties:
 *               fromAccountId:
 *                 type: string
 *                 description: Source account ID
 *               toAddress:
 *                 type: string
 *                 description: Destination wallet address
 *               amount:
 *                 type: string
 *                 description: Transaction amount
 *               currency:
 *                 type: string
 *                 description: Transaction currency
 *               chain:
 *                 type: string
 *                 enum: [ethereum, polygon, bsc, arbitrum, optimism]
 *               description:
 *                 type: string
 *                 description: Transaction description
 *               memo:
 *                 type: string
 *                 description: Transaction memo
 *     responses:
 *       201:
 *         description: Transaction created successfully
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 */
router.post('/',
  [
    body('fromAccountId').isUUID().withMessage('Valid account ID is required'),
    body('toAddress').isLength({ min: 10 }).withMessage('Valid destination address is required'),
    body('amount').isNumeric().withMessage('Amount must be numeric'),
    body('currency').isLength({ min: 3, max: 10 }).withMessage('Valid currency code is required'),
    body('chain').isIn(Object.values(SupportedChain)).withMessage('Unsupported blockchain'),
    body('description').optional().isLength({ max: 255 }).withMessage('Description too long'),
    body('memo').optional().isLength({ max: 255 }).withMessage('Memo too long'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const transaction = await createTransaction(req.body as TransferRequest);
      res.status(201).json({
        success: true,
        data: transaction
      });
    } catch (error) {
      logger.error('Create transaction error', {
        fromAccountId: req.body.fromAccountId,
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
 * /api/transactions/{id}:
 *   get:
 *     summary: Get transaction by ID
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Transaction ID
 *     responses:
 *       200:
 *         description: Transaction details
 *       404:
 *         description: Transaction not found
 *       401:
 *         description: Unauthorized
 */
router.get('/:id',
  [
    param('id').isUUID().withMessage('Valid transaction ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const transaction = await getTransactionById(req.params.id);
      
      if (!transaction) {
        return res.status(404).json({
          success: false,
          error: 'Transaction not found'
        });
      }

      res.json({
        success: true,
        data: transaction
      });
    } catch (error) {
      logger.error('Get transaction error', {
        transactionId: req.params.id,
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
 * /api/transactions/account/{accountId}:
 *   get:
 *     summary: Get transactions for an account
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: accountId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Account ID
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 *         description: Number of transactions to return
 *       - in: query
 *         name: offset
 *         schema:
 *           type: integer
 *           default: 0
 *         description: Number of transactions to skip
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [PENDING, CONFIRMING, CONFIRMED, FAILED, CANCELLED]
 *         description: Filter by transaction status
 *       - in: query
 *         name: type
 *         schema:
 *           type: string
 *           enum: [TRANSFER, DEPOSIT, WITHDRAWAL, FEE, REWARD, AIRDROP]
 *         description: Filter by transaction type
 *     responses:
 *       200:
 *         description: Account transactions
 *       401:
 *         description: Unauthorized
 */
router.get('/account/:accountId',
  [
    param('accountId').isUUID().withMessage('Valid account ID is required'),
    query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be 1-100'),
    query('offset').optional().isInt({ min: 0 }).withMessage('Offset must be non-negative'),
    query('status').optional().isIn(Object.values(TransactionStatus)).withMessage('Invalid status'),
    query('type').optional().isIn(Object.values(TransactionType)).withMessage('Invalid type'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const transactions = await getTransactionsByAccount(req.params.accountId, {
        limit: parseInt(req.query.limit as string) || 50,
        offset: parseInt(req.query.offset as string) || 0,
        status: req.query.status as TransactionStatus,
        type: req.query.type as TransactionType
      });
      
      res.json({
        success: true,
        data: transactions
      });
    } catch (error) {
      logger.error('Get account transactions error', {
        accountId: req.params.accountId,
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
 * /api/transactions/{id}/verify:
 *   post:
 *     summary: Verify transaction on blockchain
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Transaction ID
 *     responses:
 *       200:
 *         description: Verification result
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 verified:
 *                   type: boolean
 *                 confirmations:
 *                   type: number
 *       401:
 *         description: Unauthorized
 */
router.post('/:id/verify',
  [
    param('id').isUUID().withMessage('Valid transaction ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const verification = await verifyTransaction(req.params.id);
      res.json({
        success: true,
        data: verification
      });
    } catch (error) {
      logger.error('Verify transaction error', {
        transactionId: req.params.id,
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

async function createTransaction(request: TransferRequest): Promise<Transaction> {
  // Get account details
  const accountQuery = `
    SELECT a.*, w.address as wallet_address, w.chain, u.id as user_id
    FROM accounts a
    JOIN wallets w ON a.wallet_id = w.id
    JOIN users u ON a.user_id = u.id
    WHERE a.id = $1 AND a.status = 'ACTIVE'
  `;
  
  const accountResult = await db.query(accountQuery, [request.fromAccountId]);
  
  if (accountResult.rows.length === 0) {
    throw new Error('Account not found or inactive');
  }
  
  const account = accountResult.rows[0];
  
  // Verify balance (real-time from blockchain)
  const realTimeBalance = await blockchainService.getRealTimeBalance(account.wallet_address, account.chain);
  
  if (parseFloat(request.amount) > parseFloat(realTimeBalance.amount.toString())) {
    throw new Error('Insufficient balance');
  }
  
  // Create transaction record
  const transactionQuery = `
    INSERT INTO transactions (
      account_id, wallet_id, to_address, amount, currency, chain,
      type, status, required_confirmations, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    RETURNING *
  `;
  
  const transactionResult = await db.query(transactionQuery, [
    request.fromAccountId,
    account.wallet_id,
    request.toAddress,
    request.amount,
    request.currency,
    request.chain,
    TransactionType.TRANSFER,
    TransactionStatus.PENDING,
    12 // Required confirmations
  ]);
  
  const transaction = transactionResult.rows[0];
  
  // Send real-time notification
  await webSocketService.sendTransactionUpdate(account.user_id, transaction.id, {
    id: transaction.id,
    amount: transaction.amount,
    currency: transaction.currency,
    status: transaction.status,
    createdAt: transaction.created_at
  });
  
  logger.transactionProcessed('pending', transaction.status, {
    fromAccount: request.fromAccountId,
    toAddress: request.toAddress,
    amount: request.amount,
    currency: request.currency,
    method: 'internal'
  });
  
  return {
    id: transaction.id,
    accountId: transaction.account_id,
    walletId: transaction.wallet_id,
    transactionHash: transaction.transaction_hash,
    blockNumber: transaction.block_number,
    type: transaction.type,
    amount: transaction.amount,
    fee: transaction.fee || '0',
    currency: transaction.currency,
    chain: transaction.chain,
    status: transaction.status,
    fromAddress: account.wallet_address,
    toAddress: transaction.to_address,
    description: transaction.description,
    memo: transaction.memo,
    confirmations: transaction.confirmations || 0,
    requiredConfirmations: transaction.required_confirmations || 12,
    createdAt: transaction.created_at,
    updatedAt: transaction.updated_at
  };
}

async function getTransactionById(id: string): Promise<Transaction | null> {
  const query = `
    SELECT t.*, a.account_number, w.address as wallet_address, w.label as wallet_label
    FROM transactions t
    JOIN accounts a ON t.account_id = a.id
    JOIN wallets w ON t.wallet_id = w.id
    WHERE t.id = $1
  `;
  
  const result = await db.query(query, [id]);
  
  if (result.rows.length === 0) {
    return null;
  }
  
  const row = result.rows[0];
  
  return {
    id: row.id,
    accountId: row.account_id,
    walletId: row.wallet_id,
    transactionHash: row.transaction_hash,
    blockNumber: row.block_number,
    type: row.type,
    amount: row.amount,
    fee: row.fee || '0',
    currency: row.currency,
    chain: row.chain,
    status: row.status,
    fromAddress: row.from_address,
    toAddress: row.to_address,
    description: row.description,
    memo: row.memo,
    confirmations: row.confirmations || 0,
    requiredConfirmations: row.required_confirmations || 12,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function getTransactionsByAccount(accountId: string, options: {
  limit: number;
  offset: number;
  status?: TransactionStatus;
  type?: TransactionType;
}): Promise<Transaction[]> {
  const conditions = ['account_id = $1'];
  const values = [accountId];
  let paramCount = 2;
  
  if (options.status) {
    conditions.push(`status = $${paramCount++}`);
    values.push(options.status);
  }
  
  if (options.type) {
    conditions.push(`type = $${paramCount++}`);
    values.push(options.type);
  }
  
  const query = `
    SELECT t.*, a.account_number, w.address as wallet_address, w.label as wallet_label
    FROM transactions t
    JOIN accounts a ON t.account_id = a.id
    JOIN wallets w ON t.wallet_id = w.id
    WHERE ${conditions.join(' AND ')}
    ORDER BY t.created_at DESC
    LIMIT $${paramCount++} OFFSET $${paramCount++}
  `;
  
  values.push(options.limit.toString(), options.offset.toString());
  
  const result = await db.query(query, values);
  
  return result.rows.map(row => ({
    id: row.id,
    accountId: row.account_id,
    walletId: row.wallet_id,
    transactionHash: row.transaction_hash,
    blockNumber: row.block_number,
    type: row.type,
    amount: row.amount,
    fee: row.fee || '0',
    currency: row.currency,
    chain: row.chain,
    status: row.status,
    fromAddress: row.from_address,
    toAddress: row.to_address,
    description: row.description,
    memo: row.memo,
    confirmations: row.confirmations || 0,
    requiredConfirmations: row.required_confirmations || 12,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }));
}

async function verifyTransaction(transactionId: string): Promise<{ verified: boolean; confirmations: number }> {
  // Get transaction details
  const query = 'SELECT transaction_hash, chain, confirmations FROM transactions WHERE id = $1';
  const result = await db.query(query, [transactionId]);
  
  if (result.rows.length === 0) {
    throw new Error('Transaction not found');
  }
  
  const transaction = result.rows[0];
  
  if (!transaction.transaction_hash) {
    throw new Error('Transaction hash not available');
  }
  
  // Verify on blockchain
  const verified = await blockchainService.verifyTransaction(transaction.transaction_hash, transaction.chain);
  
  // Update confirmations count
  const newConfirmations = await blockchainService.getConfirmations(
    transaction.confirmations || 0,
    transaction.chain
  );
  
  await db.query(
    'UPDATE transactions SET confirmations = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
    [newConfirmations, transactionId]
  );
  
  return {
    verified,
    confirmations: newConfirmations
  };
}

export { router as transactionRoutes };
