import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createServer } from 'http';
import dotenv from 'dotenv';
import winston from 'winston';

// Import services
import Database from './database/config';
import MessageQueueService from './services/MessageQueueService';
import PaymentGatewayService from './services/PaymentGatewayService';
import ComplianceService from './services/ComplianceService';
import BlockchainService from './services/BlockchainService';
import TransactionService from './services/TransactionService';
import WebSocketService from './services/WebSocketService';

// Import controllers
import TransactionController from './controllers/TransactionController';
import WebhookHandler from './controllers/WebhookHandler';

// Load environment variables
dotenv.config();

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    }),
    new winston.transports.File({ filename: 'logs/app.log' })
  ]
});

class TransactionProcessingServer {
  private app: express.Application;
  private server: any;
  private port: number;
  
  // Services
  private mqService: MessageQueueService;
  private paymentGateway: PaymentGatewayService;
  private complianceService: ComplianceService;
  private blockchainService: BlockchainService;
  private wsService: WebSocketService;
  private transactionService: TransactionService;
  
  // Controllers
  private transactionController: TransactionController;
  private webhookHandler: WebhookHandler;
  
  constructor() {
    this.app = express();
    this.port = parseInt(process.env.PORT || '3001');
    
    // Initialize services
    this.initializeServices();
    
    // Initialize controllers
    this.initializeControllers();
    
    // Setup middleware
    this.setupMiddleware();
    
    // Setup routes
    this.setupRoutes();
    
    // Setup error handling
    this.setupErrorHandling();
    
    // Setup graceful shutdown
    this.setupGracefulShutdown();
  }
  
  private initializeServices(): void {
    logger.info('Initializing services...');
    
    this.mqService = MessageQueueService;
    this.paymentGateway = PaymentGatewayService;
    this.complianceService = ComplianceService;
    this.blockchainService = BlockchainService;
    
    this.wsService = new WebSocketService(
      createServer(), // Temporary server, will be replaced
      process.env.JWT_SECRET || 'default-secret'
    );
    
    this.transactionService = new TransactionService(
      require('./repositories/TransactionRepository'),
      this.mqService,
      this.paymentGateway,
      this.complianceService,
      this.blockchainService,
      this.wsService
    );
    
    logger.info('Services initialized');
  }
  
  private initializeControllers(): void {
    logger.info('Initializing controllers...');
    
    this.transactionController = new TransactionController(
      this.transactionService,
      this.paymentGateway,
      this.complianceService,
      this.wsService
    );
    
    this.webhookHandler = new WebhookHandler(
      this.paymentGateway,
      this.mqService
    );
    
    logger.info('Controllers initialized');
  }
  
  private setupMiddleware(): void {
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
      crossOriginEmbedderPolicy: false
    }));
    
    // CORS configuration
    this.app.use(cors({
      origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Stripe-Signature']
    }));
    
    // Body parsing middleware
    this.app.use('/webhooks/stripe', express.raw({ type: 'application/json' })); // Raw body for Stripe webhooks
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));
    
    // Request logging middleware
    this.app.use((req, res, next) => {
      const start = Date.now();
      res.on('finish', () => {
        const duration = Date.now() - start;
        logger.info('HTTP Request', {
          method: req.method,
          url: req.url,
          status: res.statusCode,
          duration: `${duration}ms`,
          userAgent: req.get('User-Agent'),
          ip: req.ip
        });
      });
      next();
    });
    
    // Health check endpoint (before other middleware)
    this.app.get('/ping', (req, res) => {
      res.json({ status: 'ok', timestamp: new Date().toISOString() });
    });
  }
  
  private setupRoutes(): void {
    logger.info('Setting up routes...');
    
    // API routes
    this.app.use('/api/v1', this.transactionController.getRouter());
    
    // Webhook routes
    this.app.use('/webhooks', this.webhookHandler.getRouter());
    
    // Documentation endpoint
    this.app.get('/docs', (req, res) => {
      res.json({
        service: 'Transaction Processing Service',
        version: '1.0.0',
        endpoints: {
          transactions: {
            'POST /api/v1/transactions': 'Create a new transaction',
            'GET /api/v1/transactions/:id': 'Get transaction by ID',
            'GET /api/v1/transactions': 'Get user transactions',
            'POST /api/v1/transactions/:id/pay': 'Process payment for transaction',
            'POST /api/v1/transactions/:id/cancel': 'Cancel a transaction',
            'POST /api/v1/transactions/:id/retry': 'Retry a failed transaction'
          },
          refunds: {
            'POST /api/v1/refunds': 'Create a refund'
          },
          compliance: {
            'POST /api/v1/compliance/check': 'Run compliance check',
            'GET /api/v1/compliance/report/:userId': 'Get compliance report'
          },
          webhooks: {
            'POST /webhooks/stripe': 'Stripe webhook endpoint',
            'POST /webhooks/paypal': 'PayPal webhook endpoint',
            'POST /webhooks/generic': 'Generic webhook endpoint'
          },
          websocket: {
            'GET /ws': 'WebSocket connection endpoint'
          }
        }
      });
    });
    
    // 404 handler
    this.app.use('*', (req, res) => {
      res.status(404).json({
        success: false,
        error: 'Endpoint not found',
        path: req.originalUrl,
        method: req.method
      });
    });
    
    logger.info('Routes configured');
  }
  
  private setupErrorHandling(): void {
    // Global error handler
    this.app.use((error: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
      logger.error('Unhandled error', {
        error: error.message,
        stack: error.stack,
        url: req.url,
        method: req.method
      });
      
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        message: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
      });
    });
    
    // Unhandled promise rejections
    process.on('unhandledRejection', (reason: any, promise: Promise<any>) => {
      logger.error('Unhandled Promise Rejection', {
        reason: reason instanceof Error ? reason.message : reason,
        stack: reason instanceof Error ? reason.stack : undefined
      });
    });
    
    // Uncaught exceptions
    process.on('uncaughtException', (error: Error) => {
      logger.error('Uncaught Exception', {
        error: error.message,
        stack: error.stack
      });
      
      // Graceful shutdown
      this.gracefulShutdown();
    });
  }
  
  private setupGracefulShutdown(): void {
    const gracefulShutdown = () => {
      this.gracefulShutdown();
    };
    
    process.on('SIGTERM', gracefulShutdown);
    process.on('SIGINT', gracefulShutdown);
  }
  
  private async gracefulShutdown(): Promise<void> {
    logger.info('Starting graceful shutdown...');
    
    try {
      // Close HTTP server
      if (this.server) {
        this.server.close(() => {
          logger.info('HTTP server closed');
        });
      }
      
      // Close WebSocket connections
      if (this.wsService) {
        this.wsService.shutdown();
      }
      
      // Close message queue connections
      if (this.mqService) {
        await this.mqService.close();
      }
      
      // Close database connections
      // This would involve proper connection cleanup
      
      logger.info('Graceful shutdown completed');
      process.exit(0);
      
    } catch (error) {
      logger.error('Error during graceful shutdown', {
        error: error instanceof Error ? error.message : error
      });
      process.exit(1);
    }
  }
  
  public async start(): Promise<void> {
    try {
      // Initialize database connection
      logger.info('Connecting to database...');
      const dbHealth = await Database.healthCheck();
      if (!dbHealth) {
        throw new Error('Database health check failed');
      }
      logger.info('Database connected successfully');
      
      // Initialize message queue
      logger.info('Connecting to message queue...');
      await this.mqService.connect();
      logger.info('Message queue connected successfully');
      
      // Setup HTTP server with WebSocket support
      this.server = createServer(this.app);
      
      // Initialize WebSocket service with actual server
      this.wsService = new WebSocketService(
        this.server,
        process.env.JWT_SECRET || 'default-secret'
      );
      this.wsService.initialize();
      
      // Setup message queue consumers
      await this.setupMessageQueueConsumers();
      
      // Start server
      this.server.listen(this.port, () => {
        logger.info(`🚀 Transaction Processing Service started`, {
          port: this.port,
          environment: process.env.NODE_ENV || 'development',
          timestamp: new Date().toISOString()
        });
      });
      
      // Setup periodic cleanup tasks
      this.setupPeriodicTasks();
      
    } catch (error) {
      logger.error('Failed to start server', {
        error: error instanceof Error ? error.message : error
      });
      process.exit(1);
    }
  }
  
  private async setupMessageQueueConsumers(): Promise<void> {
    logger.info('Setting up message queue consumers...');
    
    // Transaction processing consumer
    await this.mqService.consume(
      'transaction.processing',
      async (message) => {
        logger.info('Processing transaction event', { messageId: message.id, type: message.type });
        // Handle transaction processing events
      }
    );
    
    // Payment gateway consumer
    await this.mqService.consume(
      'payment.authorization',
      async (message) => {
        logger.info('Processing payment authorization', { messageId: message.id });
        // Handle payment authorization
      }
    );
    
    // Settlement consumer
    await this.mqService.consume(
      'settlement.processing',
      async (message) => {
        logger.info('Processing settlement', { messageId: message.id });
        // Handle settlement processing
      }
    );
    
    // Compliance consumer
    await this.mqService.consume(
      'compliance.check',
      async (message) => {
        logger.info('Processing compliance check', { messageId: message.id });
        // Handle compliance checks
      }
    );
    
    logger.info('Message queue consumers setup complete');
  }
  
  private setupPeriodicTasks(): void {
    // Cleanup expired idempotency keys (every hour)
    setInterval(async () => {
      try {
        const repository = require('./repositories/TransactionRepository');
        const cleaned = await repository.cleanupExpiredIdempotencyKeys();
        if (cleaned > 0) {
          logger.info('Cleaned up expired idempotency keys', { count: cleaned });
        }
      } catch (error) {
        logger.error('Failed to cleanup expired idempotency keys', error);
      }
    }, 60 * 60 * 1000);
    
    // Health check (every 5 minutes)
    setInterval(async () => {
      try {
        const health = await Database.healthCheck();
        if (!health) {
          logger.error('Database health check failed');
        }
      } catch (error) {
        logger.error('Health check error', error);
      }
    }, 5 * 60 * 1000);
    
    logger.info('Periodic tasks scheduled');
  }
}

// Start the server
const server = new TransactionProcessingServer();
server.start().catch((error) => {
  logger.error('Server startup failed', {
    error: error instanceof Error ? error.message : error
  });
  process.exit(1);
});

export default server;
