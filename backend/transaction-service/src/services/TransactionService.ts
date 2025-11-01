import Database from '../database/config';
import TransactionRepository from '../repositories/TransactionRepository';
import MessageQueueService from '../services/MessageQueueService';
import PaymentGatewayService from './PaymentGatewayService';
import ComplianceService from './ComplianceService';
import BlockchainService from './BlockchainService';
import WebSocketService from './WebSocketService';
import { 
  Transaction, 
  CreateTransactionRequest, 
  ProcessPaymentRequest,
  RefundRequest,
  ComplianceCheckRequest 
} from '../models/interfaces';
import winston from 'winston';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'transaction-service' },
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/transaction-service.log' })
  ]
});

export class TransactionService {
  constructor(
    private transactionRepo: typeof TransactionRepository,
    private mqService: MessageQueueService,
    private paymentGateway: PaymentGatewayService,
    private complianceService: ComplianceService,
    private blockchainService: BlockchainService,
    private wsService: WebSocketService
  ) {}
  
  async createTransaction(data: CreateTransactionRequest): Promise<Transaction> {
    return await Database.transaction(async (client) => {
      // Check for duplicate idempotency key
      if (data.idempotency_key) {
        const existingIdempotency = await this.transactionRepo.getIdempotencyKey(data.idempotency_key);
        if (existingIdempotency) {
          logger.info('Duplicate idempotency key request', { idempotencyKey: data.idempotency_key });
          throw new Error('Duplicate request with same idempotency key');
        }
      }
      
      // Create transaction record
      const transaction = await this.transactionRepo.createTransaction(data);
      
      // Create idempotency key record
      if (data.idempotency_key) {
        const requestHash = this.hashRequest(data);
        await this.transactionRepo.createIdempotencyKey(
          data.idempotency_key,
          '/api/v1/transactions',
          requestHash
        );
      }
      
      // Create initial transaction event
      await this.transactionRepo.createTransactionEvent(
        transaction.id,
        'transaction_created',
        { request_data: data }
      );
      
      // Send transaction created event to queue
      await this.mqService.publish(
        'transaction.events',
        'transaction.created',
        this.mqService.createMessage('transaction.created', {
          transaction_id: transaction.id,
          user_id: transaction.user_id,
          amount: transaction.amount,
          currency: transaction.currency
        })
      );
      
      // Send real-time update
      this.wsService.sendTransactionUpdate(
        transaction.user_id,
        transaction.id,
        'pending',
        { action: 'created' }
      );
      
      logger.info('Transaction created', { 
        transaction_id: transaction.id, 
        user_id: transaction.user_id,
        amount: transaction.amount 
      });
      
      return transaction;
    });
  }
  
  async processPayment(transactionId: string, paymentData: ProcessPaymentRequest): Promise<Transaction> {
    return await Database.transaction(async (client) => {
      const transaction = await this.transactionRepo.getTransactionById(transactionId);
      if (!transaction) {
        throw new Error('Transaction not found');
      }
      
      if (transaction.status !== 'pending') {
        throw new Error(`Cannot process payment for transaction with status: ${transaction.status}`);
      }
      
      // Update transaction status
      await this.transactionRepo.updateTransactionStatus(transactionId, 'processing');
      
      // Create processing event
      await this.transactionRepo.createTransactionEvent(
        transactionId,
        'payment_processing_started',
        { payment_data: paymentData }
      );
      
      // Send real-time update
      this.wsService.sendTransactionUpdate(
        transaction.user_id,
        transactionId,
        'processing',
        { progress: 10, message: 'Payment processing started' }
      );
      
      // Start async processing
      this.processPaymentAsync(transactionId, paymentData);
      
      // Update the transaction record with updated status
      const updatedTransaction = await this.transactionRepo.getTransactionById(transactionId);
      return updatedTransaction!;
    });
  }
  
  private async processPaymentAsync(transactionId: string, paymentData: ProcessPaymentRequest): Promise<void> {
    try {
      const transaction = await this.transactionRepo.getTransactionById(transactionId);
      if (!transaction) {
        throw new Error('Transaction not found');
      }
      
      // Send progress update
      this.wsService.sendTransactionUpdate(
        transaction.user_id,
        transactionId,
        'processing',
        { progress: 20, message: 'Compliance checks initiated' }
      );
      
      // 1. Run compliance checks
      const complianceRequest: ComplianceCheckRequest = {
        transaction_id: transactionId,
        check_type: 'fraud',
        data: {
          amount: transaction.amount,
          currency: transaction.currency,
          user_id: transaction.user_id,
          payment_method_id: transaction.payment_method_id,
          metadata: transaction.metadata
        }
      };
      
      await this.mqService.publish(
        'compliance.events',
        'compliance.check.requested',
        this.mqService.createMessage('compliance.check.requested', complianceRequest)
      );
      
      // 2. Process payment based on source
      this.wsService.sendTransactionUpdate(
        transaction.user_id,
        transactionId,
        'processing',
        { progress: 40, message: 'Processing payment' }
      );
      
      let paymentResult;
      switch (paymentData.payment_source) {
        case 'card':
        case 'bank':
          paymentResult = await this.paymentGateway.processPayment(transactionId, paymentData);
          break;
        case 'crypto':
          paymentResult = await this.blockchainService.processTransaction(transactionId);
          break;
        default:
          throw new Error(`Unsupported payment source: ${paymentData.payment_source}`);
      }
      
      if (paymentResult.success) {
        // Update transaction with gateway data
        await this.transactionRepo.updateTransaction(transactionId, {
          status: 'completed',
          payment_gateway: paymentResult.gateway,
          gateway_transaction_id: paymentResult.gateway_transaction_id,
          gateway_response: paymentResult.response,
          net_amount: paymentResult.net_amount,
          fees: paymentResult.fees,
          confirmation_count: paymentResult.confirmation_count || 0
        });
        
        // Create completion event
        await this.transactionRepo.createTransactionEvent(
          transactionId,
          'payment_completed',
          { gateway_response: paymentResult.response }
        );
        
        // Update idempotency key if exists
        if (transaction.idempotency_key) {
          await this.transactionRepo.updateIdempotencyKey(
            transaction.idempotency_key,
            'completed',
            { transaction_id: transactionId, status: 'completed' }
          );
        }
        
        // Send success notification
        this.wsService.sendTransactionUpdate(
          transaction.user_id,
          transactionId,
          'completed',
          { progress: 100, message: 'Payment completed successfully' }
        );
        
        // Publish completion event
        await this.mqService.publish(
          'transaction.events',
          'transaction.completed',
          this.mqService.createMessage('transaction.completed', {
            transaction_id: transactionId,
            user_id: transaction.user_id,
            amount: transaction.amount,
            currency: transaction.currency
          })
        );
        
        logger.info('Payment processed successfully', {
          transaction_id: transactionId,
          gateway: paymentResult.gateway,
          gateway_transaction_id: paymentResult.gateway_transaction_id
        });
        
      } else {
        throw new Error(paymentResult.error || 'Payment processing failed');
      }
      
    } catch (error) {
      logger.error('Payment processing failed', {
        transaction_id: transactionId,
        error: error instanceof Error ? error.message : error
      });
      
      const transaction = await this.transactionRepo.getTransactionById(transactionId);
      if (transaction) {
        // Update transaction status to failed
        await this.transactionRepo.updateTransactionStatus(transactionId, 'failed', {
          gateway_response: { error: error instanceof Error ? error.message : error }
        });
        
        // Create failure event
        await this.transactionRepo.createTransactionEvent(
          transactionId,
          'payment_failed',
          { error: error instanceof Error ? error.message : error }
        );
        
        // Update idempotency key if exists
        if (transaction.idempotency_key) {
          await this.transactionRepo.updateIdempotencyKey(
            transaction.idempotency_key,
            'failed',
            { error: error instanceof Error ? error.message : error }
          );
        }
        
        // Send failure notification
        this.wsService.sendTransactionUpdate(
          transaction.user_id,
          transactionId,
          'failed',
          { progress: 0, message: 'Payment failed', error: error instanceof Error ? error.message : error }
        );
        
        // Publish failure event
        await this.mqService.publish(
          'transaction.events',
          'transaction.failed',
          this.mqService.createMessage('transaction.failed', {
            transaction_id: transactionId,
            user_id: transaction.user_id,
            error: error instanceof Error ? error.message : error
          })
        );
      }
    }
  }
  
  async refundTransaction(refundRequest: RefundRequest): Promise<any> {
    return await Database.transaction(async (client) => {
      const transaction = await this.transactionRepo.getTransactionById(refundRequest.transaction_id);
      if (!transaction) {
        throw new Error('Transaction not found');
      }
      
      if (transaction.status !== 'completed') {
        throw new Error('Can only refund completed transactions');
      }
      
      const refundId = this.generateRefundId();
      
      // Create refund record
      const refund = await this.transactionRepo.createRefund({
        transaction_id: refundRequest.transaction_id,
        refund_id: refundId,
        amount: refundRequest.amount,
        currency: transaction.currency,
        reason: refundRequest.reason,
        status: 'pending'
      });
      
      // Create refund event
      await this.transactionRepo.createTransactionEvent(
        refundRequest.transaction_id,
        'refund_initiated',
        { refund_id: refundId, amount: refundRequest.amount, reason: refundRequest.reason }
      );
      
      // Process refund asynchronously
      this.processRefundAsync(refund.id);
      
      return refund;
    });
  }
  
  private async processRefundAsync(refundId: string): Promise<void> {
    try {
      const refund = await this.transactionRepo.getRefundById(refundId);
      if (!refund) {
        throw new Error('Refund not found');
      }
      
      const transaction = await this.transactionRepo.getTransactionById(refund.transaction_id);
      if (!transaction) {
        throw new Error('Original transaction not found');
      }
      
      // Process refund based on original payment method
      let refundResult;
      if (transaction.payment_gateway) {
        refundResult = await this.paymentGateway.processRefund(transaction, refund);
      } else if (transaction.blockchain) {
        refundResult = await this.blockchainService.processRefund(transaction, refund);
      } else {
        throw new Error('Cannot determine refund method');
      }
      
      if (refundResult.success) {
        // Update refund status
        await Database.query(
          'UPDATE refunds SET status = $1, gateway_refund_id = $2, completed_at = NOW() WHERE id = $3',
          ['completed', refundResult.gateway_refund_id, refundId]
        );
        
        // Update transaction status
        await this.transactionRepo.updateTransactionStatus(refund.transaction_id, 'refunded');
        
        logger.info('Refund processed successfully', {
          refund_id: refundId,
          gateway_refund_id: refundResult.gateway_refund_id
        });
      } else {
        throw new Error(refundResult.error || 'Refund processing failed');
      }
      
    } catch (error) {
      logger.error('Refund processing failed', {
        refund_id: refundId,
        error: error instanceof Error ? error.message : error
      });
      
      // Update refund status to failed
      await Database.query(
        'UPDATE refunds SET status = $1 WHERE id = $2',
        ['failed', refundId]
      );
    }
  }
  
  async getTransaction(transactionId: string): Promise<Transaction | null> {
    return await this.transactionRepo.getTransactionById(transactionId);
  }
  
  async getTransactionEvents(transactionId: string): Promise<any[]> {
    return await this.transactionRepo.getTransactionEvents(transactionId);
  }
  
  async getUserTransactions(userId: string, limit: number = 50, offset: number = 0): Promise<Transaction[]> {
    return await this.transactionRepo.getUserTransactions(userId, limit, offset);
  }
  
  async cancelTransaction(transactionId: string, reason: string): Promise<Transaction> {
    return await Database.transaction(async (client) => {
      const transaction = await this.transactionRepo.getTransactionById(transactionId);
      if (!transaction) {
        throw new Error('Transaction not found');
      }
      
      if (transaction.status !== 'pending' && transaction.status !== 'processing') {
        throw new Error(`Cannot cancel transaction with status: ${transaction.status}`);
      }
      
      // Update transaction status
      const updatedTransaction = await this.transactionRepo.updateTransactionStatus(transactionId, 'cancelled');
      
      // Create cancellation event
      await this.transactionRepo.createTransactionEvent(
        transactionId,
        'transaction_cancelled',
        { reason }
      );
      
      // Send notification
      this.wsService.sendTransactionUpdate(
        transaction.user_id,
        transactionId,
        'cancelled',
        { message: `Transaction cancelled: ${reason}` }
      );
      
      // Publish cancellation event
      await this.mqService.publish(
        'transaction.events',
        'transaction.cancelled',
        this.mqService.createMessage('transaction.cancelled', {
          transaction_id: transactionId,
          reason
        })
      );
      
      logger.info('Transaction cancelled', { transaction_id: transactionId, reason });
      
      return updatedTransaction;
    });
  }
  
  async retryTransaction(transactionId: string): Promise<Transaction> {
    return await Database.transaction(async (client) => {
      const transaction = await this.transactionRepo.getTransactionById(transactionId);
      if (!transaction) {
        throw new Error('Transaction not found');
      }
      
      if (transaction.status !== 'failed') {
        throw new Error('Can only retry failed transactions');
      }
      
      // Reset transaction status
      const updatedTransaction = await this.transactionRepo.updateTransactionStatus(transactionId, 'pending');
      
      // Create retry event
      await this.transactionRepo.createTransactionEvent(transactionId, 'transaction_retry');
      
      // Send notification
      this.wsService.sendTransactionUpdate(
        transaction.user_id,
        transactionId,
        'pending',
        { message: 'Transaction retry initiated' }
      );
      
      logger.info('Transaction retry initiated', { transaction_id: transactionId });
      
      return updatedTransaction;
    });
  }
  
  private hashRequest(data: any): string {
    // Simple hash function - in production, use a proper cryptographic hash
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
  }
  
  private generateRefundId(): string {
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 8);
    return `RFD_${timestamp}_${randomStr}`.toUpperCase();
  }
}

export default TransactionService;
