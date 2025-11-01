import { Router, Request, Response } from 'express';
import { body, param, query } from 'express-validator';
import { validationResult } from 'express-validator';
import { accountService } from '../services/account.service';
import { validationMiddleware } from '../middleware/validation';
import { Account, CreateAccountRequest, UpdateAccountRequest } from '../types';
import { logger } from '../database/logger';

const router = Router();

/**
 * @swagger
 * /api/accounts:
 *   post:
 *     summary: Create a new account
 *     tags: [Accounts]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - walletId
 *               - accountType
 *               - currency
 *             properties:
 *               userId:
 *                 type: string
 *                 description: User ID
 *               walletId:
 *                 type: string
 *                 description: Wallet ID
 *               accountType:
 *                 type: string
 *                 enum: [CHECKING, SAVINGS, INVESTMENT, CUSTODIAL]
 *               currency:
 *                 type: string
 *                 description: Account currency
 *               dailyLimit:
 *                 type: string
 *                 description: Daily transaction limit
 *               monthlyLimit:
 *                 type: string
 *                 description: Monthly transaction limit
 *               yearlyLimit:
 *                 type: string
 *                 description: Yearly transaction limit
 *     responses:
 *       201:
 *         description: Account created successfully
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 */
router.post('/',
  [
    body('userId').isUUID().withMessage('Valid user ID is required'),
    body('walletId').isUUID().withMessage('Valid wallet ID is required'),
    body('accountType').isIn(['CHECKING', 'SAVINGS', 'INVESTMENT', 'CUSTODIAL'])
      .withMessage('Invalid account type'),
    body('currency').isLength({ min: 3, max: 10 }).withMessage('Currency code required'),
    body('dailyLimit').optional().isNumeric().withMessage('Daily limit must be numeric'),
    body('monthlyLimit').optional().isNumeric().withMessage('Monthly limit must be numeric'),
    body('yearlyLimit').optional().isNumeric().withMessage('Yearly limit must be numeric'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const account: Account = await accountService.createAccount(req.body as CreateAccountRequest);
      res.status(201).json({
        success: true,
        data: account
      });
    } catch (error) {
      logger.error('Create account error', {
        userId: req.body.userId,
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
 * /api/accounts/{id}:
 *   get:
 *     summary: Get account by ID
 *     tags: [Accounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Account ID
 *     responses:
 *       200:
 *         description: Account details
 *       404:
 *         description: Account not found
 *       401:
 *         description: Unauthorized
 */
router.get('/:id',
  [
    param('id').isUUID().withMessage('Valid account ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const account = await accountService.getAccount(req.params.id);
      
      if (!account) {
        return res.status(404).json({
          success: false,
          error: 'Account not found'
        });
      }

      res.json({
        success: true,
        data: account
      });
    } catch (error) {
      logger.error('Get account error', {
        accountId: req.params.id,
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
 * /api/accounts/{id}:
 *   put:
 *     summary: Update account
 *     tags: [Accounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Account ID
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               accountNumber:
 *                 type: string
 *                 description: New account number
 *               status:
 *                 type: string
 *                 enum: [ACTIVE, INACTIVE, FROZEN, CLOSED]
 *               dailyLimit:
 *                 type: string
 *               monthlyLimit:
 *                 type: string
 *               yearlyLimit:
 *                 type: string
 *     responses:
 *       200:
 *         description: Account updated successfully
 *       404:
 *         description: Account not found
 *       401:
 *         description: Unauthorized
 */
router.put('/:id',
  [
    param('id').isUUID().withMessage('Valid account ID is required'),
    body('accountNumber').optional().isLength({ min: 1, max: 50 }).withMessage('Account number must be 1-50 characters'),
    body('status').optional().isIn(['ACTIVE', 'INACTIVE', 'FROZEN', 'CLOSED'])
      .withMessage('Invalid account status'),
    body('dailyLimit').optional().isNumeric().withMessage('Daily limit must be numeric'),
    body('monthlyLimit').optional().isNumeric().withMessage('Monthly limit must be numeric'),
    body('yearlyLimit').optional().isNumeric().withMessage('Yearly limit must be numeric'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const account = await accountService.updateAccount(req.params.id, req.body as UpdateAccountRequest);
      res.json({
        success: true,
        data: account
      });
    } catch (error) {
      logger.error('Update account error', {
        accountId: req.params.id,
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
 * /api/accounts/{id}:
 *   delete:
 *     summary: Delete account (soft delete)
 *     tags: [Accounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Account ID
 *     responses:
 *       204:
 *         description: Account deleted successfully
 *       404:
 *         description: Account not found
 *       401:
 *         description: Unauthorized
 */
router.delete('/:id',
  [
    param('id').isUUID().withMessage('Valid account ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      await accountService.deleteAccount(req.params.id);
      res.status(204).send();
    } catch (error) {
      logger.error('Delete account error', {
        accountId: req.params.id,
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
 * /api/accounts/user/{userId}:
 *   get:
 *     summary: Get all accounts for a user
 *     tags: [Accounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: User ID
 *     responses:
 *       200:
 *         description: User accounts list
 *       401:
 *         description: Unauthorized
 */
router.get('/user/:userId',
  [
    param('userId').isUUID().withMessage('Valid user ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const accounts = await accountService.getAccountsByUser(req.params.userId);
      res.json({
        success: true,
        data: accounts
      });
    } catch (error) {
      logger.error('Get user accounts error', {
        userId: req.params.userId,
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
 * /api/accounts/{id}/check-limits:
 *   post:
 *     summary: Check if account can handle amount
 *     tags: [Accounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Account ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - amount
 *             properties:
 *               amount:
 *                 type: string
 *                 description: Amount to check
 *     responses:
 *       200:
 *         description: Limit check result
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 canHandle:
 *                   type: boolean
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 */
router.post('/:id/check-limits',
  [
    param('id').isUUID().withMessage('Valid account ID is required'),
    body('amount').isNumeric().withMessage('Amount must be numeric'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const canHandle = await accountService.checkLimits(req.params.id, req.body.amount);
      res.json({
        success: true,
        data: { canHandle }
      });
    } catch (error) {
      logger.error('Check limits error', {
        accountId: req.params.id,
        amount: req.body.amount,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

export { router as accountRoutes };
