import express, { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import winston from 'winston';
import { TransactionService } from '../services/TransactionService';
import { PaymentGatewayService } from '../services/PaymentGatewayService';
import { ComplianceService } from '../services/ComplianceService';
import { WebSocketService } from '../services/WebSocketService';
import { CreateTransactionRequest, RefundRequest } from '../models/interfaces';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'transaction-api' },
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/api.log' })
  ]
});

export class TransactionController {
  private router: express.Router;
  
  constructor(
    private transactionService: TransactionService,
    private paymentGateway: PaymentGatewayService,
    private complianceService: ComplianceService,
    private wsService: WebSocketService
  ) {
    this.router = express.Router();
    this.setupRoutes();
  }
  
  private setupRoutes(): void {
    // Rate limiting
    const limiter = rateLimit({
      windowMs: (parseInt(process.env.RATE_LIMIT_WINDOW || '15') * 60 * 1000),
      max: parseInt(process.env.RATE_LIMIT_MAX || '100'),
      message: {
        error: 'Too many requests',
        message: 'Rate limit exceeded. Please try again later.'
      }
    });
    
    // Apply rate limiting to all routes
    this.router.use(limiter);
    
    // Transaction routes
    this.router.post('/transactions', this.validateCreateTransaction, this.createTransaction.bind(this));
    this.router.get('/transactions/:id', this.getTransaction.bind(this));
    this.router.get('/transactions', this.getTransactions.bind(this));
    this.router.post('/transactions/:id/cancel', this.cancelTransaction.bind(this));
    this.router.post('/transactions/:id/retry', this.retryTransaction.bind(this));
    
    // Payment routes
    this.router.post('/transactions/:id/pay', this.validateProcessPayment, this.processPayment.bind(this));
    
    // Refund routes
    this.router.post('/refunds', this.validateRefundRequest, this.createRefund.bind(this));
    
    // Compliance routes
    this.router.post('/compliance/check', this.runComplianceCheck.bind(this));
    this.router.get('/compliance/report/:userId', this.getComplianceReport.bind(this));
    
    // WebSocket info route
    this.router.get('/ws/status', this.getWebSocketStatus.bind(this));
    
    // Health check
    this.router.get('/health', this.healthCheck.bind(this));
  }
  
  getRouter(): express.Router {
    return this.router;
  }
  
  private validateCreateTransaction(req: Request, res: Response, next: NextFunction): void {
    const schema = Joi.object({
      user_id: Joi.string().uuid().required(),
      payment_method_id: Joi.string().uuid().required(),
      amount: Joi.string().pattern(/^\d+(\.\d{1,8})?$/).required(),
      currency: Joi.string().length(3).uppercase().required(),
      description: Joi.string().max(500).optional(),
      metadata: Joi.object().optional(),
      idempotency_key: Joi.string().max(255).optional()
    });
    
    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({
        error: 'Validation error',
        details: error.details.map(d => d.message)
      });
    }
    
    next();
  }
  
  private validateProcessPayment(req: Request, res: Response, next: NextFunction): void {
    const schema = Joi.object({
      payment_source: Joi.string().valid('card', 'bank', 'crypto', 'balance').required(),
      payment_details: Joi.object().required()
    });
    
    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({
        error: 'Validation error',
        details: error.details.map(d => d.message)
      });
    }
    
    next();
  }
  
  private validateRefundRequest(req: Request, res: Response, next: NextFunction): void {
    const schema = Joi.object({
      transaction_id: Joi.string().uuid().required(),
      amount: Joi.string().pattern(/^\d+(\.\d{1,8})?$/).required(),
      reason: Joi.string().required(),
      metadata: Joi.object().optional()
    });
    
    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({
        error: 'Validation error',
        details: error.details.map(d => d.message)
      });
    }
    
    next();
  }
  
  async createTransaction(req: Request, res: Response): Promise<void> {
    try {
      const requestData: CreateTransactionRequest = req.body;
      
      // Check for duplicate idempotency key
      if (requestData.idempotency_key) {
        const existingKey = await this.checkIdempotencyKey(requestData.idempotency_key);
        if (existingKey) {
          res.status(200).json({
            message: 'Request already processed',
            transaction: existingKey.response_data
          });
          return;
        }
      }
      
      const transaction = await this.transactionService.createTransaction(requestData);
      
      logger.info('Transaction created via API', {
        transaction_id: transaction.id,
        user_id: transaction.user_id,
        amount: transaction.amount
      });
      
      res.status(201).json({
        success: true,
        data: {
          transaction_id: transaction.id,
          external_id: transaction.external_id,
          status: transaction.status,
          amount: transaction.amount,
          currency: transaction.currency
        }
      });
      
    } catch (error) {
      logger.error('Create transaction error', {
        error: error instanceof Error ? error.message : error,
        request: req.body
      });
      
      res.status(500).json({
        success: false,
        error: 'Failed to create transaction',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
  
  async getTransaction(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const transaction = await this.transactionService.getTransaction(id);
      
      if (!transaction) {
        res.status(404).json({
          success: false,
          error: 'Transaction not found'
        });
        return;
      }
      
      res.json({
        success: true,
        data: transaction
      });
      
    } catch (error) {
      logger.error('Get transaction error', {
        transaction_id: req.params.id,
        error: error instanceof Error ? error.message : error
      });
      
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve transaction'
      });
    }
  }
  
  async getTransactions(req: Request, res: Response): Promise<void> {
    try {
      const { user_id, limit = '50', offset = '0' } = req.query;
      
      if (!user_id) {
        res.status(400).json({
          success: false,
          error: 'user_id query parameter is required'
        });
        return;
      }
      
      const transactions = await this.transactionService.getUserTransactions(
        user_id as string,
        parseInt(limit as string),
        parseInt(offset as string)
      );
      
      res.json({
        success: true,
        data: transactions,
        pagination: {
          limit: parseInt(limit as string),
          offset: parseInt(offset as string),
          count: transactions.length
        }
      });
      
    } catch (error) {
      logger.error('Get transactions error', {
        query: req.query,
        error: error instanceof Error ? error.message : error
      });
      
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve transactions'
      });
    }
  }
  
  async processPayment(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const paymentData = req.body;
      
      const transaction = await this.transactionService.processPayment(id, paymentData);
      
      logger.info('Payment processing initiated', {
        transaction_id: id,
        payment_source: paymentData.payment_source
      });
      
      res.json({
        success: true,
        data: {
          transaction_id: transaction.id,
          status: transaction.status,
          message: 'Payment processing started'
        }
      });
      
    } catch (error) {
      logger.error('Process payment error', {
        transaction_id: req.params.id,
        error: error instanceof Error ? error.message : error
      });
      
      res.status(500).json({
        success: false,
        error: 'Failed to process payment',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
  
  async createRefund(req: Request, res: Response): Promise<void> {
    try {
      const refundRequest: RefundRequest = req.body;
      const refund = await this.transactionService.refundTransaction(refundRequest);
      
      logger.info('Refund created', {
        refund_id: refund.id,
        transaction_id: refund.transaction_id,
        amount: refund.amount
      });
      
      res.status(201).json({
        success: true,
        data: {
          refund_id: refund.id,
          transaction_id: refund.transaction_id,
          status: refund.status,
          amount: refund.amount,
          currency: refund.currency
        }
      });
      
    } catch (error) {
      logger.error('Create refund error', {
        error: error instanceof Error ? error.message : error,
        request: req.body
      });
      
      res.status(500).json({
        success: false,
        error: 'Failed to create refund',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
  
  async cancelTransaction(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { reason } = req.body;
      
      if (!reason) {
        res.status(400).json({
          success: false,
          error: 'Cancellation reason is required'
        });
        return;
      }
      
      const transaction = await this.transactionService.cancelTransaction(id, reason);
      
      logger.info('Transaction cancelled', {
        transaction_id: id,
        reason
      });
      
      res.json({
        success: true,
        data: {
          transaction_id: transaction.id,
          status: transaction.status,
          message: 'Transaction cancelled successfully'
        }
      });
      
    } catch (error) {
      logger.error('Cancel transaction error', {
        transaction_id: req.params.id,
        error: error instanceof Error ? error.message : error
      });
      
      res.status(500).json({
        success: false,
        error: 'Failed to cancel transaction',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
  
  async retryTransaction(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const transaction = await this.transactionService.retryTransaction(id);
      
      logger.info('Transaction retry initiated', {
        transaction_id: id
      });
      
      res.json({
        success: true,
        data: {
          transaction_id: transaction.id,
          status: transaction.status,
          message: 'Transaction retry initiated successfully'
        }
      });
      
    } catch (error) {
      logger.error('Retry transaction error', {
        transaction_id: req.params.id,
        error: error instanceof Error ? error.message : error
      });
      
      res.status(500).json({
        success: false,
        error: 'Failed to retry transaction',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
  
  async runComplianceCheck(req: Request, res: Response): Promise<void> {
    try {
      const { error } = Joi.object({
        transaction_id: Joi.string().uuid().required(),
        check_type: Joi.string().valid('kyc', 'aml', 'fraud', 'sanctions').required(),
        data: Joi.object().required()
      }).validate(req.body);
      
      if (error) {
        res.status(400).json({
          success: false,
          error: 'Validation error',
          details: error.details.map(d => d.message)
        });
        return;
      }
      
      const result = await this.complianceService.runComplianceCheck(req.body);
      
      logger.info('Compliance check completed', {
        transaction_id: req.body.transaction_id,
        check_type: req.body.check_type,
        status: result.status
      });
      
      res.json({
        success: true,
        data: result
      });
      
    } catch (error) {
      logger.error('Compliance check error', {
        error: error instanceof Error ? error.message : error,
        request: req.body
      });
      
      res.status(500).json({
        success: false,
        error: 'Failed to run compliance check',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
  
  async getComplianceReport(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.params;
      const { start_date, end_date } = req.query;
      
      const startDate = start_date ? new Date(start_date as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const endDate = end_date ? new Date(end_date as string) : new Date();
      
      const report = await this.complianceService.getComplianceReport(userId, startDate, endDate);
      
      res.json({
        success: true,
        data: report,
        period: {
          start_date: startDate,
          end_date: endDate
        }
      });
      
    } catch (error) {
      logger.error('Get compliance report error', {
        user_id: req.params.userId,
        error: error instanceof Error ? error.message : error
      });
      
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve compliance report'
      });
    }
  }
  
  async getWebSocketStatus(req: Request, res: Response): Promise<void> {
    try {
      const stats = this.wsService.getStatistics();
      
      res.json({
        success: true,
        data: {
          connected_clients: stats.totalClients,
          clients_by_user: stats.clientsByUser,
          channels: stats.channels
        }
      });
      
    } catch (error) {
      logger.error('WebSocket status error', error);
      
      res.status(500).json({
        success: false,
        error: 'Failed to get WebSocket status'
      });
    }
  }
  
  async healthCheck(req: Request, res: Response): Promise<void> {
    try {
      // Check all service dependencies
      const checks = await Promise.allSettled([
        this.paymentGateway.healthCheck(),
        this.complianceService.getComplianceReport('dummy', new Date(), new Date()), // This would fail, but just checking connectivity
      ]);
      
      const services = {
        payment_gateway: checks[0].status === 'fulfilled' ? 'healthy' : 'unhealthy',
        blockchain: 'healthy', // Would check actual health in real implementation
        database: 'healthy', // Would check actual health in real implementation
        message_queue: 'healthy' // Would check actual health in real implementation
      };
      
      const allHealthy = Object.values(services).every(status => status === 'healthy');
      
      res.status(allHealthy ? 200 : 503).json({
        success: allHealthy,
        status: allHealthy ? 'healthy' : 'unhealthy',
        services,
        timestamp: new Date().toISOString()
      });
      
    } catch (error) {
      logger.error('Health check error', error);
      
      res.status(503).json({
        success: false,
        status: 'unhealthy',
        error: 'Health check failed',
        timestamp: new Date().toISOString()
      });
    }
  }
  
  private async checkIdempotencyKey(key: string): Promise<any> {
    // This would check the database for existing idempotency key
    // Simplified for demo
    return null;
  }
}

export default TransactionController;
