import { Router, Request, Response } from 'express';
import { body, param, query } from 'express-validator';
import { validationMiddleware } from '../middleware/validation';
import { walletService } from '../services/wallet.service';
import { CreateWalletRequest, SupportedChain, WalletType } from '../types';
import { logger } from '../database/logger';

const router = Router();

/**
 * @swagger
 * /api/wallets:
 *   post:
 *     summary: Create a new wallet
 *     tags: [Wallets]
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
 *               - address
 *               - chain
 *               - type
 *             properties:
 *               userId:
 *                 type: string
 *                 description: User ID
 *               address:
 *                 type: string
 *                 description: Wallet address
 *               chain:
 *                 type: string
 *                 enum: [ethereum, polygon, bsc, arbitrum, optimism]
 *               label:
 *                 type: string
 *                 description: Wallet label
 *               type:
 *                 type: string
 *                 enum: [EXTERNAL, HOT, COLD]
 *               isDefault:
 *                 type: boolean
 *                 description: Set as default wallet for this chain
 *     responses:
 *       201:
 *         description: Wallet created successfully
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 */
router.post('/',
  [
    body('userId').isUUID().withMessage('Valid user ID is required'),
    body('address').isLength({ min: 10 }).withMessage('Valid wallet address is required'),
    body('chain').isIn(Object.values(SupportedChain))
      .withMessage('Unsupported blockchain'),
    body('label').optional().isLength({ min: 1, max: 100 }).withMessage('Label must be 1-100 characters'),
    body('type').isIn(Object.values(WalletType))
      .withMessage('Invalid wallet type'),
    body('isDefault').optional().isBoolean().withMessage('isDefault must be boolean'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const wallet = await walletService.createWallet(req.body as CreateWalletRequest);
      res.status(201).json({
        success: true,
        data: wallet
      });
    } catch (error) {
      logger.error('Create wallet error', {
        userId: req.body.userId,
        address: req.body.address,
        chain: req.body.chain,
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
 * /api/wallets/{id}:
 *   get:
 *     summary: Get wallet by ID
 *     tags: [Wallets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Wallet ID
 *     responses:
 *       200:
 *         description: Wallet details
 *       404:
 *         description: Wallet not found
 *       401:
 *         description: Unauthorized
 */
router.get('/:id',
  [
    param('id').isUUID().withMessage('Valid wallet ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const wallet = await walletService.getWallet(req.params.id);
      
      if (!wallet) {
        return res.status(404).json({
          success: false,
          error: 'Wallet not found'
        });
      }

      res.json({
        success: true,
        data: wallet
      });
    } catch (error) {
      logger.error('Get wallet error', {
        walletId: req.params.id,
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
 * /api/wallets/user/{userId}:
 *   get:
 *     summary: Get all wallets for a user
 *     tags: [Wallets]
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
 *         description: User wallets list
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
      const wallets = await walletService.getWalletsByUser(req.params.userId);
      res.json({
        success: true,
        data: wallets
      });
    } catch (error) {
      logger.error('Get user wallets error', {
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
 * /api/wallets/{id}/sync:
 *   post:
 *     summary: Sync wallet balance from blockchain
 *     tags: [Wallets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Wallet ID
 *     responses:
 *       200:
 *         description: Balance synced successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     amount:
 *                       type: string
 *                     currency:
 *                       type: string
 *                     chain:
 *                       type: string
 *                     lastUpdated:
 *                       type: string
 *                       format: date-time
 *       401:
 *         description: Unauthorized
 */
router.post('/:id/sync',
  [
    param('id').isUUID().withMessage('Valid wallet ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const balance = await walletService.syncWalletBalance(req.params.id);
      res.json({
        success: true,
        data: balance
      });
    } catch (error) {
      logger.error('Sync wallet balance error', {
        walletId: req.params.id,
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
 * /api/wallets/{id}/verify-ownership:
 *   post:
 *     summary: Verify wallet ownership through signature
 *     tags: [Wallets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Wallet ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - signature
 *             properties:
 *               signature:
 *                 type: string
 *                 description: Signature to verify
 *               message:
 *                 type: string
 *                 description: Message that was signed
 *     responses:
 *       200:
 *         description: Ownership verification result
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 verified:
 *                   type: boolean
 *       401:
 *         description: Unauthorized
 */
router.post('/:id/verify-ownership',
  [
    param('id').isUUID().withMessage('Valid wallet ID is required'),
    body('signature').isLength({ min: 1 }).withMessage('Signature is required'),
    body('message').optional().isLength({ min: 1 }).withMessage('Message must be valid'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const verified = await walletService.verifyWalletOwnership(
        req.params.id,
        req.body.signature,
        req.body.message
      );
      res.json({
        success: true,
        data: { verified }
      });
    } catch (error) {
      logger.error('Verify wallet ownership error', {
        walletId: req.params.id,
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
 * /api/wallets/{id}/balance-history:
 *   get:
 *     summary: Get wallet balance history
 *     tags: [Wallets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Wallet ID
 *       - in: query
 *         name: days
 *         schema:
 *           type: integer
 *           default: 30
 *         description: Number of days of history to retrieve
 *     responses:
 *       200:
 *         description: Balance history
 *       401:
 *         description: Unauthorized
 */
router.get('/:id/balance-history',
  [
    param('id').isUUID().withMessage('Valid wallet ID is required'),
    query('days').optional().isInt({ min: 1, max: 365 }).withMessage('Days must be between 1 and 365'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const days = parseInt(req.query.days as string) || 30;
      const history = await walletService.getBalanceHistory(req.params.id, days);
      res.json({
        success: true,
        data: history
      });
    } catch (error) {
      logger.error('Get balance history error', {
        walletId: req.params.id,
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

/**
 * @swagger
 * /api/wallets/{id}/subscribe:
 *   post:
 *     summary: Subscribe to real-time balance updates
 *     tags: [Wallets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Wallet ID
 *     responses:
 *       200:
 *         description: Subscription established
 *       401:
 *         description: Unauthorized
 */
router.post('/:id/subscribe',
  [
    param('id').isUUID().withMessage('Valid wallet ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const wallet = await walletService.getWallet(req.params.id);
      if (!wallet) {
        return res.status(404).json({
          success: false,
          error: 'Wallet not found'
        });
      }

      await walletService.subscribeToWalletUpdates(wallet);
      res.json({
        success: true,
        message: 'Subscribed to real-time balance updates'
      });
    } catch (error) {
      logger.error('Subscribe to wallet updates error', {
        walletId: req.params.id,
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
 * /api/wallets/{id}/unsubscribe:
 *   post:
 *     summary: Unsubscribe from real-time balance updates
 *     tags: [Wallets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Wallet ID
 *     responses:
 *       200:
 *         description: Unsubscribed successfully
 *       401:
 *         description: Unauthorized
 */
router.post('/:id/unsubscribe',
  [
    param('id').isUUID().withMessage('Valid wallet ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      await walletService.unsubscribeFromWalletUpdates(req.params.id);
      res.json({
        success: true,
        message: 'Unsubscribed from real-time balance updates'
      });
    } catch (error) {
      logger.error('Unsubscribe from wallet updates error', {
        walletId: req.params.id,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

export { router as walletRoutes };
