import express, { Router } from 'express';
import Joi from 'joi';
import AuthController from '@/controllers/auth.controller';
import { authenticate } from '@/middleware/auth.middleware';
import { authorize } from '@/middleware/authorization.middleware';
import { defaultRateLimit } from '@/middleware/rate-limit.middleware';
import { validate, schemas } from '@/middleware/validation.middleware';

// User management routes
const userRouter = Router();

// GET /api/v1/users/profile - Get user profile
userRouter.get('/profile', 
  authenticate(),
  authorize({ roles: ['user', 'admin'] }),
  (req, res) => {
    const user = (req as any).user;
    res.json({
      status: { code: 200, message: 'Profile retrieved', success: true },
      data: {
        id: user.sub,
        email: user.email,
        roles: user.roles,
        kyc_level: user.kyc_level,
        risk_score: user.risk_score,
        permissions: user.permissions,
      },
      metadata: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  }
);

// PUT /api/v1/users/profile - Update user profile
userRouter.put('/profile',
  authenticate(),
  authorize({ roles: ['user', 'admin'] }),
  validate({
    body: Joi.object({
      email: schemas.email.optional(),
      firstName: Joi.string().min(2).max(50).optional(),
      lastName: Joi.string().min(2).max(50).optional(),
    }),
  }),
  (req, res) => {
    // Update user profile logic here
    res.json({
      status: { code: 200, message: 'Profile updated', success: true },
      data: { message: 'Profile updated successfully' },
      metadata: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  }
);

// Wallet routes
const walletRouter = Router();

// GET /api/v1/wallets - Get user wallets
walletRouter.get('/',
  authenticate(),
  authorize({ roles: ['user', 'admin'] }),
  defaultRateLimit,
  (req, res) => {
    // Mock wallet data
    res.json({
      status: { code: 200, message: 'Wallets retrieved', success: true },
      data: {
        wallets: [
          {
            id: 'wallet-1',
            name: 'Main Wallet',
            type: 'multi_currency',
            currencies: ['USD', 'BTC', 'ETH'],
            balance: {
              USD: 1000.00,
              BTC: 0.1,
              ETH: 1.5,
            },
            is_primary: true,
            status: 'active',
            created_at: new Date().toISOString(),
          },
        ],
        total_count: 1,
      },
      metadata: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  }
);

// GET /api/v1/wallets/:id/balance - Get wallet balance
walletRouter.get('/:id/balance',
  authenticate(),
  authorize({ roles: ['user', 'admin'] }),
  validate({ params: schemas.objectId.keys({ id: schemas.objectId.required() }) }),
  defaultRateLimit,
  (req, res) => {
    res.json({
      status: { code: 200, message: 'Balance retrieved', success: true },
      data: {
        wallet_id: req.params.id,
        balances: {
          USD: { available: 1000.00, locked: 0, pending: 0, usd_equivalent: 1000.00 },
          BTC: { available: 0.1, locked: 0, pending: 0, usd_equivalent: 4500.00 },
          ETH: { available: 1.5, locked: 0, pending: 0, usd_equivalent: 3000.00 },
        },
        last_updated: new Date().toISOString(),
      },
      metadata: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  }
);

// Transaction routes
const transactionRouter = Router();

// GET /api/v1/transactions - Get user transactions
transactionRouter.get('/',
  authenticate(),
  authorize({ roles: ['user', 'admin'] }),
  validate({ query: schemas.pagination }),
  defaultRateLimit,
  (req, res) => {
    res.json({
      status: { code: 200, message: 'Transactions retrieved', success: true },
      data: {
        transactions: [
          {
            id: 'tx-1',
            type: 'transfer',
            status: 'completed',
            amount: 100.00,
            currency: 'USD',
            fee: 2.50,
            from_wallet: 'wallet-1',
            to_wallet: 'wallet-2',
            created_at: new Date().toISOString(),
          },
        ],
        total_count: 1,
        page: parseInt((req.query.page as string) || '1'),
        limit: parseInt((req.query.limit as string) || '20'),
      },
      metadata: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  }
);

// POST /api/v1/transactions - Create transaction
transactionRouter.post('/',
  authenticate(),
  authorize({ roles: ['user', 'admin'], kycLevel: 2 }),
  validate({
    body: schemas.transaction,
  }),
  defaultRateLimit,
  (req, res) => {
    res.json({
      status: { code: 201, message: 'Transaction created', success: true },
      data: {
        transaction_id: 'tx-' + Date.now(),
        status: 'pending',
        fee: 2.50,
        estimated_completion: new Date(Date.now() + 300000).toISOString(),
      },
      metadata: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  }
);

// GET /api/v1/transactions/:id - Get transaction details
transactionRouter.get('/:id',
  authenticate(),
  authorize({ roles: ['user', 'admin'] }),
  validate({ params: schemas.objectId.keys({ id: schemas.objectId.required() }) }),
  defaultRateLimit,
  (req, res) => {
    res.json({
      status: { code: 200, message: 'Transaction retrieved', success: true },
      data: {
        id: req.params.id,
        type: 'transfer',
        status: 'completed',
        amount: 100.00,
        currency: 'USD',
        fee: 2.50,
        from_wallet: 'wallet-1',
        to_wallet: 'wallet-2',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      metadata: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  }
);

// Compliance routes
const complianceRouter = Router();

// GET /api/v1/compliance/status - Get compliance status
complianceRouter.get('/status',
  authenticate(),
  authorize({ roles: ['user', 'admin'] }),
  defaultRateLimit,
  (req, res) => {
    res.json({
      status: { code: 200, message: 'Compliance status retrieved', success: true },
      data: {
        kyc_level: 2,
        kyc_status: 'verified',
        aml_screening: 'passed',
        sanctions_screening: 'passed',
        travel_rule_compliant: true,
        risk_score: 0.3,
        last_review: new Date().toISOString(),
      },
      metadata: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  }
);

// Admin routes
const adminRouter = Router();

// GET /api/v1/admin/stats - System statistics (admin only)
adminRouter.get('/stats',
  authenticate(),
  authorize({ roles: ['admin'] }),
  defaultRateLimit,
  (req, res) => {
    res.json({
      status: { code: 200, message: 'Statistics retrieved', success: true },
      data: {
        total_users: 1250,
        active_users: 890,
        total_transactions: 5670,
        daily_volume: 125000,
        system_health: 'healthy',
        uptime: process.uptime(),
      },
      metadata: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  }
);

// Export all route modules
export {
  userRouter,
  walletRouter,
  transactionRouter,
  complianceRouter,
  adminRouter,
};

// Default export of all routes
const router = express.Router();

// Mount route modules
router.use('/users', userRouter);
router.use('/wallets', walletRouter);
router.use('/transactions', transactionRouter);
router.use('/compliance', complianceRouter);
router.use('/admin', adminRouter);

export default router;
