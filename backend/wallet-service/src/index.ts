/**
 * Main Wallet Management Service
 * Orchestrates all wallet operations and provides API endpoints
 */

import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { RateLimiterRedis } from 'rate-limiter-flexible';
import Redis from 'ioredis';
import { createServer } from 'http';
import { Server } from 'socket.io';
import Joi from 'joi';
import { v4 as uuidv4 } from 'uuid';

import { WalletFactory } from './wallet';
import { BlockchainProviderManager } from '../chains';
import { HSMManager } from '../security/hsm';
import { SecureStorageManager } from '../storage';
import { auditLogger } from '../security/audit';
import { securityManager } from '../security/encryption';

import {
  WalletCreationRequest,
  WalletResponse,
  TransactionRequest,
  TransactionResponse,
  HealthCheck,
  PaginatedResponse,
  ErrorResponse,
  SuccessResponse,
  AuditLogEntry,
  SecurityEvent,
  WalletAddress,
  WalletBalance,
  BlockchainType,
  WalletType
} from '../types';

export class WalletManagementService {
  private app: express.Application;
  private server: any;
  private io: Server;
  private redis: Redis;
  private rateLimiter: RateLimiterRedis;
  private walletFactory: WalletFactory;
  private blockchainProvider: BlockchainProviderManager;
  private hsmManager: HSMManager;
  private storageManager: SecureStorageManager;

  constructor() {
    this.app = express();
    this.initializeMiddleware();
    this.initializeServices();
    this.initializeRoutes();
    this.initializeSocketIO();
  }

  private initializeMiddleware(): void {
    // Security middleware
    this.app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "https:"],
        },
      },
    }));

    this.app.use(cors({
      origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3000'],
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID']
    }));

    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true }));

    // Request ID middleware
    this.app.use((req: Request, res: Response, next: NextFunction) => {
      const requestId = req.headers['x-request-id'] || uuidv4();
      (req as any).requestId = requestId;
      res.setHeader('X-Request-ID', requestId as string);
      next();
    });

    // Rate limiting
    this.redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
    this.rateLimiter = new RateLimiterRedis({
      storeClient: this.redis,
      keyPrefix: 'wallet_service',
      points: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
      duration: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 minutes
    });

    this.app.use(async (req: Request, res: Response, next: NextFunction) => {
      try {
        const key = req.ip || 'anonymous';
        await this.rateLimiter.consume(key);
        next();
      } catch {
        res.status(429).json(this.createErrorResponse(
          'RATE_LIMIT_EXCEEDED',
          'Too many requests',
          req
        ));
      }
    });

    // Error handling middleware
    this.app.use(this.errorHandler);
  }

  private initializeServices(): void {
    // Initialize core services
    this.walletFactory = WalletFactory.getInstance();
    this.blockchainProvider = BlockchainProviderManager.getInstance();
    this.hsmManager = HSMManager.getInstance();
    this.storageManager = SecureStorageManager.getInstance({
      database: {
        host: process.env.DATABASE_HOST || 'localhost',
        port: parseInt(process.env.DATABASE_PORT || '5432'),
        database: process.env.DATABASE_NAME || 'wallet_db',
        user: process.env.DATABASE_USER || 'user',
        password: process.env.DATABASE_PASSWORD || 'password',
        maxConnections: 10
      },
      redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
        password: process.env.REDIS_PASSWORD,
        db: 0
      },
      cache: {
        ttl: parseInt(process.env.CACHE_TTL || '300'),
        checkPeriod: 60
      },
      encryption: {
        enabled: true,
        algorithm: 'aes-256-gcm',
        keyRotationInterval: 90
      },
      backup: {
        enabled: true,
        interval: 24,
        retention: 30,
        storagePath: './backups'
      }
    });
  }

  private initializeRoutes(): void {
    // Health check
    this.app.get('/health', this.healthCheck.bind(this));

    // Wallet management routes
    this.app.post('/wallets', this.validateRequest(this.createWalletSchema), this.createWallet.bind(this));
    this.app.get('/wallets', this.getWallets.bind(this));
    this.app.get('/wallets/:id', this.getWallet.bind(this));
    this.app.put('/wallets/:id', this.validateRequest(this.updateWalletSchema), this.updateWallet.bind(this));
    this.app.delete('/wallets/:id', this.deleteWallet.bind(this));
    this.app.patch('/wallets/:id/activate', this.activateWallet.bind(this));
    this.app.patch('/wallets/:id/deactivate', this.deactivateWallet.bind(this));
    this.app.patch('/wallets/:id/suspend', this.suspendWallet.bind(this));

    // Address management
    this.app.post('/wallets/:id/addresses', this.validateRequest(this.createAddressSchema), this.createAddress.bind(this));
    this.app.get('/wallets/:id/addresses', this.getAddresses.bind(this));
    this.app.post('/wallets/:id/addresses/validate', this.validateRequest(this.validateAddressSchema), this.validateAddress.bind(this));

    // Transaction management
    this.app.post('/transactions', this.validateRequest(this.sendTransactionSchema), this.sendTransaction.bind(this));
    this.app.get('/transactions/:hash', this.getTransaction.bind(this));
    this.app.get('/wallets/:id/transactions', this.getWalletTransactions.bind(this));
    this.app.post('/transactions/:hash/retry', this.retryTransaction.bind(this));
    this.app.delete('/transactions/:hash', this.cancelTransaction.bind(this));

    // Balance management
    this.app.get('/wallets/:id/balances', this.getBalances.bind(this));
    this.app.post('/wallets/:id/balances/refresh', this.refreshBalances.bind(this));
    this.app.get('/addresses/:address/balance', this.getAddressBalance.bind(this));

    // Gas price and network info
    this.app.get('/gas-price/:blockchain/:network', this.getGasPrice.bind(this));
    this.app.get('/network/:blockchain/:network', this.getNetworkInfo.bind this);

    // Key management (High security - requires proper authentication)
    this.app.post('/wallets/:id/keys/generate', this.generateKey.bind(this));
    this.app.post('/wallets/:id/keys/rotate', this.rotateKey.bind(this));
    this.app.post('/wallets/:id/keys/backup', this.backupKeys.bind(this));
    this.app.post('/wallets/:id/keys/restore', this.restoreKeys.bind(this));

    // Audit and security
    this.app.get('/audit', this.getAuditLogs.bind(this));
    this.app.get('/security/events', this.getSecurityEvents.bind(this));
    this.app.patch('/security/events/:id/resolve', this.resolveSecurityEvent.bind(this));

    // Bulk operations
    this.app.post('/wallets/bulk/create', this.validateRequest(this.bulkCreateWalletsSchema), this.bulkCreateWallets.bind(this));
    this.app.post('/transactions/bulk', this.validateRequest(this.bulkTransactionSchema), this.bulkSendTransactions.bind(this));

    // Webhook endpoints
    this.app.post('/webhooks/transaction', this.handleTransactionWebhook.bind(this));
    this.app.post('/webhooks/block', this.handleBlockWebhook.bind(this));
  }

  private initializeSocketIO(): void {
    this.server = createServer(this.app);
    this.io = new Server(this.server, {
      cors: {
        origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3000'],
        methods: ['GET', 'POST']
      }
    });

    this.io.on('connection', (socket) => {
      console.log('Client connected:', socket.id);

      socket.on('subscribe_wallet', (walletId: string) => {
        socket.join(`wallet_${walletId}`);
      });

      socket.on('unsubscribe_wallet', (walletId: string) => {
        socket.leave(`wallet_${walletId}`);
      });

      socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
      });
    });
  }

  // Route handlers
  private async healthCheck(req: Request, res: Response): Promise<void> {
    try {
      const [blockchainHealth, storageHealth, hsmHealth] = await Promise.allSettled([
        this.blockchainProvider.healthCheck(),
        this.storageManager.healthCheck(),
        this.hsmManager.healthCheck()
      ]);

      const healthCheck: HealthCheck = {
        status: 'healthy',
        timestamp: new Date(),
        services: {
          database: storageHealth.status === 'fulfilled' ? storageHealth.value.status === 'healthy' : false,
          redis: true, // Redis is used for rate limiting
          kms: hsmHealth.status === 'fulfilled' ? hsmHealth.value.status === 'healthy' : false,
          hsm: hsmHealth.status === 'fulfilled' ? hsmHealth.value.status === 'healthy' : false,
          blockchain_rpcs: blockchainHealth.status === 'fulfilled' ? 
            blockchainHealth.value.status !== 'unhealthy' : false
        },
        metrics: {
          activeWallets: 0, // Would be retrieved from database
          pendingTransactions: 0,
          keyRotations: 0,
          memoryUsage: process.memoryUsage().heapUsed,
          cpuUsage: process.cpuUsage().user
        },
        errors: []
      };

      if (blockchainHealth.status === 'rejected') {
        healthCheck.errors.push(`Blockchain provider error: ${blockchainHealth.reason}`);
      }
      if (storageHealth.status === 'rejected') {
        healthCheck.errors.push(`Storage error: ${storageHealth.reason}`);
      }
      if (hsmHealth.status === 'rejected') {
        healthCheck.errors.push(`HSM error: ${hsmHealth.reason}`);
      }

      if (healthCheck.errors.length > 0) {
        healthCheck.status = healthCheck.services.database && healthCheck.services.redis ? 'degraded' : 'unhealthy';
      }

      res.json(healthCheck);

    } catch (error) {
      res.status(500).json({
        status: 'unhealthy',
        timestamp: new Date(),
        services: {
          database: false,
          redis: false,
          kms: false,
          hsm: false,
          blockchain_rpcs: false
        },
        metrics: {
          activeWallets: 0,
          pendingTransactions: 0,
          keyRotations: 0,
          memoryUsage: 0,
          cpuUsage: 0
        },
        errors: [error.message]
      });
    }
  }

  private async createWallet(req: Request, res: Response): Promise<void> {
    try {
      const requestId = (req as any).requestId;
      const { userId, type, blockchain, network, metadata, tags } = req.body;

      const wallet = await this.walletFactory.createWallet({
        userId,
        type,
        blockchain,
        network,
        metadata
      });

      const response: SuccessResponse<WalletResponse> = {
        data: {
          id: wallet.id,
          userId: wallet.userId,
          type: wallet.type,
          status: wallet.status,
          addresses: wallet.addresses,
          balances: wallet.balances,
          metadata: metadata || {},
          createdAt: new Date(),
          updatedAt: new Date(),
          tags: tags || []
        },
        timestamp: new Date(),
        requestId
      };

      // Emit real-time update
      this.io.emit('wallet_created', response.data);

      res.status(201).json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'WALLET_CREATION_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async getWallets(req: Request, res: Response): Promise<void> {
    try {
      const { userId, type, status, page = 1, limit = 20, blockchain } = req.query;

      // This would typically query the database
      const wallets: WalletResponse[] = [];

      const response: SuccessResponse<PaginatedResponse<WalletResponse>> = {
        data: {
          data: wallets,
          pagination: {
            page: parseInt(page as string),
            limit: parseInt(limit as string),
            total: 0,
            totalPages: 0,
            hasNext: false,
            hasPrev: false
          }
        },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'WALLETS_FETCH_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async getWallet(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;

      // This would retrieve wallet from storage
      const walletData = await this.storageManager.retrieveWallet(id, 'user-id');
      
      if (!walletData) {
        res.status(404).json(this.createErrorResponse('WALLET_NOT_FOUND', 'Wallet not found', req));
        return;
      }

      const response: SuccessResponse<WalletResponse> = {
        data: walletData.data as WalletResponse,
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'WALLET_FETCH_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async updateWallet(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const updates = req.body;

      await this.storageManager.updateWallet(id, 'user-id', updates);

      const response: SuccessResponse<{ updated: boolean }> = {
        data: { updated: true },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      // Emit real-time update
      this.io.to(`wallet_${id}`).emit('wallet_updated', { walletId: id, updates });

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'WALLET_UPDATE_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async deleteWallet(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;

      await this.storageManager.deleteWallet(id, 'user-id');

      const response: SuccessResponse<{ deleted: boolean }> = {
        data: { deleted: true },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      // Emit real-time update
      this.io.to(`wallet_${id}`).emit('wallet_deleted', { walletId: id });

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'WALLET_DELETION_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async activateWallet(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      
      // This would activate the wallet
      const response: SuccessResponse<{ activated: boolean }> = {
        data: { activated: true },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'WALLET_ACTIVATION_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async deactivateWallet(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      
      const response: SuccessResponse<{ deactivated: boolean }> = {
        data: { deactivated: true },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'WALLET_DEACTIVATION_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async suspendWallet(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      
      const response: SuccessResponse<{ suspended: boolean }> = {
        data: { suspended: true },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'WALLET_SUSPENSION_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async createAddress(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { blockchain, network, derivationPath } = req.body;

      // This would create a new address for the wallet
      const response: SuccessResponse<WalletAddress> = {
        data: {
          address: '0x1234567890123456789012345678901234567890',
          blockchain,
          network,
          derivationPath,
          publicKey: '0x04...',
          createdAt: new Date(),
          isActive: true
        },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.status(201).json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'ADDRESS_CREATION_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async getAddresses(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { blockchain } = req.query;

      // This would return wallet addresses
      const response: SuccessResponse<WalletAddress[]> = {
        data: [],
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'ADDRESSES_FETCH_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async validateAddress(req: Request, res: Response): Promise<void> {
    try {
      const { address, blockchain } = req.body;

      const isValid = this.blockchainProvider.isValidAddress(address, blockchain);

      const response: SuccessResponse<{ isValid: boolean }> = {
        data: { isValid },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'ADDRESS_VALIDATION_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async sendTransaction(req: Request, res: Response): Promise<void> {
    try {
      const transactionRequest: TransactionRequest = req.body;

      // This would send the transaction through the appropriate wallet
      const response: SuccessResponse<TransactionResponse> = {
        data: {
          hash: '0x1234567890abcdef',
          status: 'confirmed',
          blockchain: transactionRequest.blockchain,
          network: transactionRequest.network,
          from: transactionRequest.from,
          to: transactionRequest.to,
          value: transactionRequest.value,
          timestamp: new Date(),
          confirmations: 1,
          fees: '0.01'
        },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      // Emit real-time update
      this.io.emit('transaction_sent', response.data);

      res.status(201).json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'TRANSACTION_SEND_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async getTransaction(req: Request, res: Response): Promise<void> {
    try {
      const { hash } = req.params;
      const { blockchain, network } = req.query;

      const transaction = await this.blockchainProvider.getTransaction(
        hash,
        blockchain as BlockchainType,
        network as 'mainnet' | 'testnet'
      );

      if (!transaction) {
        res.status(404).json(this.createErrorResponse('TRANSACTION_NOT_FOUND', 'Transaction not found', req));
        return;
      }

      const response: SuccessResponse<TransactionResponse> = {
        data: transaction,
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'TRANSACTION_FETCH_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async getWalletTransactions(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { limit = 20, offset = 0 } = req.query;

      // This would get transaction history for the wallet
      const response: SuccessResponse<PaginatedResponse<TransactionResponse>> = {
        data: {
          data: [],
          pagination: {
            page: Math.floor(parseInt(offset as string) / parseInt(limit as string)) + 1,
            limit: parseInt(limit as string),
            total: 0,
            totalPages: 0,
            hasNext: false,
            hasPrev: false
          }
        },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'TRANSACTION_HISTORY_FETCH_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async getBalances(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { blockchain } = req.query;

      // This would get balances for the wallet
      const response: SuccessResponse<WalletBalance[]> = {
        data: [],
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'BALANCES_FETCH_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async refreshBalances(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;

      // This would refresh balances
      const response: SuccessResponse<WalletBalance[]> = {
        data: [],
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      // Emit real-time update
      this.io.to(`wallet_${id}`).emit('balances_updated', { walletId: id });

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'BALANCES_REFRESH_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async getGasPrice(req: Request, res: Response): Promise<void> {
    try {
      const { blockchain, network } = req.params;

      const gasPrice = await this.blockchainProvider.getGasPrice(
        blockchain as BlockchainType,
        network as 'mainnet' | 'testnet'
      );

      const response: SuccessResponse<any> = {
        data: gasPrice,
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'GAS_PRICE_FETCH_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async getNetworkInfo(req: Request, res: Response): Promise<void> {
    try {
      const { blockchain, network } = req.params;

      const networkConfig = this.blockchainProvider.getNetworkConfig(
        blockchain as BlockchainType,
        network as 'mainnet' | 'testnet'
      );

      if (!networkConfig) {
        res.status(404).json(this.createErrorResponse('NETWORK_NOT_FOUND', 'Network not found', req));
        return;
      }

      const blockInfo = await this.blockchainProvider.getBlockInfo(
        blockchain as BlockchainType,
        network as 'mainnet' | 'testnet'
      );

      const response: SuccessResponse<any> = {
        data: { ...networkConfig, latestBlock: blockInfo },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'NETWORK_INFO_FETCH_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  // Additional placeholder methods for remaining endpoints
  private async retryTransaction(req: Request, res: Response): Promise<void> {
    res.json({ success: true });
  }

  private async cancelTransaction(req: Request, res: Response): Promise<void> {
    res.json({ success: true });
  }

  private async getAddressBalance(req: Request, res: Response): Promise<void> {
    res.json({ data: {} });
  }

  private async generateKey(req: Request, res: Response): Promise<void> {
    res.json({ success: true });
  }

  private async rotateKey(req: Request, res: Response): Promise<void> {
    res.json({ success: true });
  }

  private async backupKeys(req: Request, res: Response): Promise<void> {
    res.json({ success: true });
  }

  private async restoreKeys(req: Request, res: Response): Promise<void> {
    res.json({ success: true });
  }

  private async getAuditLogs(req: Request, res: Response): Promise<void> {
    try {
      const filters = req.query;
      const auditLogs = await auditLogger.getAuditLogs(filters as any);

      const response: SuccessResponse<PaginatedResponse<AuditLogEntry>> = {
        data: {
          data: auditLogs.entries,
          pagination: {
            page: parseInt((filters.page as string) || '1'),
            limit: parseInt((filters.limit as string) || '20'),
            total: auditLogs.total,
            totalPages: Math.ceil(auditLogs.total / parseInt((filters.limit as string) || '20')),
            hasNext: false,
            hasPrev: false
          }
        },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'AUDIT_LOGS_FETCH_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async getSecurityEvents(req: Request, res: Response): Promise<void> {
    try {
      const filters = req.query;
      const events = await auditLogger.getSecurityEvents(filters as any);

      const response: SuccessResponse<PaginatedResponse<SecurityEvent>> = {
        data: {
          data: events.events,
          pagination: {
            page: parseInt((filters.page as string) || '1'),
            limit: parseInt((filters.limit as string) || '20'),
            total: events.total,
            totalPages: Math.ceil(events.total / parseInt((filters.limit as string) || '20')),
            hasNext: false,
            hasPrev: false
          }
        },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'SECURITY_EVENTS_FETCH_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async resolveSecurityEvent(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { resolvedBy, notes } = req.body;

      auditLogger.markSecurityEventResolved(id, resolvedBy, notes);

      const response: SuccessResponse<{ resolved: boolean }> = {
        data: { resolved: true },
        timestamp: new Date(),
        requestId: (req as any).requestId
      };

      res.json(response);

    } catch (error) {
      const errorResponse = this.createErrorResponse(
        'SECURITY_EVENT_RESOLUTION_FAILED',
        error.message,
        req
      );
      res.status(500).json(errorResponse);
    }
  }

  private async bulkCreateWallets(req: Request, res: Response): Promise<void> {
    res.json({ success: true, created: 0 });
  }

  private async bulkSendTransactions(req: Request, res: Response): Promise<void> {
    res.json({ success: true, sent: 0 });
  }

  private async handleTransactionWebhook(req: Request, res: Response): Promise<void> {
    // Handle webhook callbacks from blockchain providers
    res.json({ received: true });
  }

  private async handleBlockWebhook(req: Request, res: Response): Promise<void> {
    // Handle webhook callbacks for block updates
    res.json({ received: true });
  }

  // Utility methods
  private validateRequest(schema: Joi.Schema) {
    return (req: Request, res: Response, next: NextFunction) => {
      const { error } = schema.validate(req.body);
      if (error) {
        res.status(400).json(this.createErrorResponse(
          'VALIDATION_ERROR',
          error.details[0].message,
          req
        ));
        return;
      }
      next();
    };
  }

  private createErrorResponse(code: string, message: string, req: Request): ErrorResponse {
    return {
      error: {
        code,
        message,
        details: {}
      },
      timestamp: new Date(),
      requestId: (req as any).requestId
    };
  }

  private errorHandler(error: any, req: Request, res: Response, next: NextFunction): void {
    console.error('Error:', error);

    auditLogger.logSystemEvent({
      component: 'api',
      action: 'error',
      status: 'failure',
      message: error.message,
      metadata: { 
        error: error.message,
        stack: error.stack,
        path: req.path,
        method: req.method,
        userId: (req as any).userId
      }
    });

    res.status(500).json(this.createErrorResponse(
      'INTERNAL_SERVER_ERROR',
      'An internal server error occurred',
      req
    ));
  }

  // Validation schemas
  private createWalletSchema = Joi.object({
    userId: Joi.string().required(),
    type: Joi.string().valid('custodial', 'non_custodial').required(),
    blockchain: Joi.string().valid('ethereum', 'polygon', 'bsc').required(),
    network: Joi.string().valid('mainnet', 'testnet').required(),
    metadata: Joi.object().optional(),
    tags: Joi.array().items(Joi.string()).optional()
  });

  private updateWalletSchema = Joi.object({
    metadata: Joi.object().optional(),
    tags: Joi.array().items(Joi.string()).optional()
  });

  private createAddressSchema = Joi.object({
    blockchain: Joi.string().valid('ethereum', 'polygon', 'bsc').required(),
    network: Joi.string().valid('mainnet', 'testnet').required(),
    derivationPath: Joi.string().optional()
  });

  private validateAddressSchema = Joi.object({
    address: Joi.string().required(),
    blockchain: Joi.string().valid('ethereum', 'polygon', 'bsc').required()
  });

  private sendTransactionSchema = Joi.object({
    from: Joi.string().required(),
    to: Joi.string().required(),
    value: Joi.string().required(),
    data: Joi.string().optional(),
    gasLimit: Joi.string().optional(),
    gasPrice: Joi.string().optional(),
    maxFeePerGas: Joi.string().optional(),
    maxPriorityFeePerGas: Joi.string().optional(),
    blockchain: Joi.string().valid('ethereum', 'polygon', 'bsc').required(),
    network: Joi.string().valid('mainnet', 'testnet').required(),
    memo: Joi.string().optional()
  });

  private bulkCreateWalletsSchema = Joi.object({
    wallets: Joi.array().items(
      Joi.object({
        userId: Joi.string().required(),
        type: Joi.string().valid('custodial', 'non_custodial').required(),
        blockchain: Joi.string().valid('ethereum', 'polygon', 'bsc').required(),
        network: Joi.string().valid('mainnet', 'testnet').required(),
        metadata: Joi.object().optional(),
        tags: Joi.array().items(Joi.string()).optional()
      })
    ).min(1).max(100).required()
  });

  private bulkTransactionSchema = Joi.object({
    transactions: Joi.array().items(
      Joi.object({
        from: Joi.string().required(),
        to: Joi.string().required(),
        value: Joi.string().required(),
        data: Joi.string().optional(),
        gasLimit: Joi.string().optional(),
        gasPrice: Joi.string().optional(),
        blockchain: Joi.string().valid('ethereum', 'polygon', 'bsc').required(),
        network: Joi.string().valid('mainnet', 'testnet').required(),
        memo: Joi.string().optional()
      })
    ).min(1).max(50).required()
  });

  // Server lifecycle methods
  public start(port: number = 3000): Promise<void> {
    return new Promise((resolve) => {
      this.server.listen(port, () => {
        console.log(`Wallet Management Service running on port ${port}`);
        auditLogger.logSystemEvent({
          component: 'service',
          action: 'startup',
          status: 'success',
          message: `Wallet Management Service started on port ${port}`
        });
        resolve();
      });
    });
  }

  public async stop(): Promise<void> {
    if (this.server) {
      this.server.close();
    }
    
    if (this.redis) {
      this.redis.disconnect();
    }

    await this.blockchainProvider.cleanup();

    auditLogger.logSystemEvent({
      component: 'service',
      action: 'shutdown',
      status: 'success',
      message: 'Wallet Management Service stopped'
    });
  }
}

export default WalletManagementService;