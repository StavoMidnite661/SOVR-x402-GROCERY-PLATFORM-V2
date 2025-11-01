import cron from 'node-cron';
import winston from 'winston';
import Database from '../database/config';
import MessageQueueService from './MessageQueueService';
import { SettlementRequest } from '../models/interfaces';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'settlement-service' },
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/settlement.log' })
  ]
});

export interface SettlementBatch {
  id: string;
  batch_id: string;
  payment_gateway: string;
  total_amount: string;
  total_transactions: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  gateway_batch_id?: string;
  created_at: Date;
  processed_at?: Date;
}

export interface ReconciliationResult {
  batch_id: string;
  total_records: number;
  matched_records: number;
  mismatched_records: number;
  discrepancies: any[];
}

export class SettlementService {
  constructor(private mqService: MessageQueueService) {}
  
  async processSettlement(request: SettlementRequest): Promise<SettlementBatch> {
    logger.info('Processing settlement batch', {
      payment_gateway: request.payment_gateway,
      start_date: request.start_date,
      end_date: request.end_date
    });
    
    return await Database.transaction(async (client) => {
      try {
        // 1. Get eligible transactions for settlement
        const transactions = await this.getEligibleTransactions(
          request.payment_gateway,
          request.start_date,
          request.end_date,
          client
        );
        
        if (transactions.length === 0) {
          throw new Error('No eligible transactions found for settlement');
        }
        
        // 2. Calculate totals
        const totalAmount = transactions.reduce((sum, tx) => 
          sum + parseFloat(tx.amount), 0
        );
        const totalFees = transactions.reduce((sum, tx) => 
          sum + parseFloat(tx.fees || '0'), 0
        );
        
        // 3. Create settlement batch
        const batchId = this.generateBatchId();
        const settlementBatch = await this.createSettlementBatch(
          batchId,
          request.payment_gateway,
          totalAmount.toString(),
          totalFees.toString(),
          transactions.length,
          client
        );
        
        // 4. Process settlement with payment gateway
        const gatewayResult = await this.processWithPaymentGateway(
          settlementBatch,
          transactions
        );
        
        if (gatewayResult.success) {
          // 5. Mark batch as completed
          await this.updateSettlementBatch(
            settlementBatch.id,
            {
              status: 'completed',
              processed_at: new Date(),
              gateway_batch_id: gatewayResult.batch_id
            },
            client
          );
          
          // 6. Update transaction settlement status
          await this.updateTransactionSettlementStatus(
            transactions.map(t => t.id),
            'completed',
            client
          );
          
          // 7. Run reconciliation
          await this.runReconciliation(settlementBatch);
          
          // 8. Publish success event
          await this.mqService.publish(
            'settlement.events',
            'settlement.completed',
            this.mqService.createMessage('settlement.completed', {
              batch_id: settlementBatch.batch_id,
              total_amount: settlementBatch.total_amount,
              total_transactions: settlementBatch.total_transactions
            })
          );
          
          logger.info('Settlement completed successfully', {
            batch_id: settlementBatch.batch_id,
            total_amount: totalAmount,
            transaction_count: transactions.length
          });
          
        } else {
          // 5. Mark batch as failed
          await this.updateSettlementBatch(
            settlementBatch.id,
            { status: 'failed' },
            client
          );
          
          // 6. Publish failure event
          await this.mqService.publish(
            'settlement.events',
            'settlement.failed',
            this.mqService.createMessage('settlement.failed', {
              batch_id: settlementBatch.batch_id,
              error: gatewayResult.error
            })
          );
          
          throw new Error(`Settlement failed: ${gatewayResult.error}`);
        }
        
        return settlementBatch;
        
      } catch (error) {
        logger.error('Settlement processing failed', {
          payment_gateway: request.payment_gateway,
          error: error instanceof Error ? error.message : error
        });
        throw error;
      }
    });
  }
  
  private async getEligibleTransactions(
    paymentGateway: string,
    startDate: Date,
    endDate: Date,
    client: any
  ): Promise<any[]> {
    const query = `
      SELECT * FROM transactions 
      WHERE payment_gateway = $1
        AND status = 'completed'
        AND settlement_status = 'pending'
        AND created_at BETWEEN $2 AND $3
        AND blockchain_transaction_id IS NULL
      ORDER BY created_at ASC
    `;
    
    const result = await client.query(query, [
      paymentGateway,
      startDate,
      endDate
    ]);
    
    return result.rows;
  }
  
  private async createSettlementBatch(
    batchId: string,
    paymentGateway: string,
    totalAmount: string,
    totalFees: string,
    transactionCount: number,
    client: any
  ): Promise<SettlementBatch> {
    const query = `
      INSERT INTO settlement_batches (
        batch_id, payment_gateway, total_amount, 
        total_transactions, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, NOW())
      RETURNING *
    `;
    
    const result = await client.query(query, [
      batchId,
      paymentGateway,
      totalAmount,
      transactionCount,
      'pending'
    ]);
    
    return {
      id: result.rows[0].id,
      batch_id: result.rows[0].batch_id,
      payment_gateway: result.rows[0].payment_gateway,
      total_amount: result.rows[0].total_amount,
      total_transactions: result.rows[0].total_transactions,
      status: result.rows[0].status,
      gateway_batch_id: result.rows[0].gateway_batch_id,
      created_at: result.rows[0].created_at,
      processed_at: result.rows[0].processed_at
    };
  }
  
  private async updateSettlementBatch(
    batchId: string,
    updates: any,
    client: any
  ): Promise<void> {
    const setClause = Object.keys(updates).map((key, index) => 
      `${key} = $${index + 2}`
    ).join(', ');
    
    const values = Object.values(updates);
    values.push(batchId);
    
    const query = `
      UPDATE settlement_batches 
      SET ${setClause}, updated_at = NOW()
      WHERE id = $${values.length}
    `;
    
    await client.query(query, values);
  }
  
  private async updateTransactionSettlementStatus(
    transactionIds: string[],
    status: string,
    client: any
  ): Promise<void> {
    const query = `
      UPDATE transactions 
      SET settlement_status = $1, 
          settlement_date = CASE WHEN $1 = 'completed' THEN NOW() ELSE settlement_date END,
          updated_at = NOW()
      WHERE id = ANY($2)
    `;
    
    await client.query(query, [status, transactionIds]);
  }
  
  private async processWithPaymentGateway(
    batch: SettlementBatch,
    transactions: any[]
  ): Promise<{ success: boolean; batch_id?: string; error?: string }> {
    try {
      // Simulate payment gateway settlement processing
      // In reality, this would call the actual payment gateway API
      
      logger.info('Processing settlement with payment gateway', {
        payment_gateway: batch.payment_gateway,
        batch_id: batch.batch_id,
        transaction_count: batch.total_transactions
      });
      
      // Mock success/failure based on certain conditions
      const shouldFail = Math.random() < 0.1; // 10% failure rate for demo
      
      if (shouldFail) {
        return {
          success: false,
          error: 'Gateway processing failed'
        };
      }
      
      return {
        success: true,
        batch_id: `GB_${batch.batch_id}_${Date.now()}`
      };
      
    } catch (error) {
      logger.error('Payment gateway settlement failed', {
        batch_id: batch.batch_id,
        error: error instanceof Error ? error.message : error
      });
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown gateway error'
      };
    }
  }
  
  async runReconciliation(batch: SettlementBatch): Promise<ReconciliationResult> {
    logger.info('Running reconciliation for settlement batch', {
      batch_id: batch.batch_id
    });
    
    try {
      // 1. Get transactions from our database
      const dbTransactions = await this.getBatchTransactions(batch.batch_id);
      
      // 2. Get transactions from payment gateway (simulated)
      const gatewayTransactions = await this.getGatewayTransactions(batch.gateway_batch_id!);
      
      // 3. Compare and identify discrepancies
      const discrepancies = await this.compareTransactions(
        dbTransactions,
        gatewayTransactions
      );
      
      // 4. Generate reconciliation report
      const result: ReconciliationResult = {
        batch_id: batch.batch_id,
        total_records: Math.max(dbTransactions.length, gatewayTransactions.length),
        matched_records: dbTransactions.filter(tx => 
          gatewayTransactions.some(gtx => gtx.id === tx.gateway_transaction_id)
        ).length,
        mismatched_records: discrepancies.length,
        discrepancies
      };
      
      // 5. Store reconciliation result
      await this.storeReconciliationResult(result);
      
      if (discrepancies.length > 0) {
        logger.warn('Reconciliation discrepancies found', {
          batch_id: batch.batch_id,
          discrepancy_count: discrepancies.length
        });
        
        // Publish reconciliation event
        await this.mqService.publish(
          'settlement.events',
          'settlement.reconciliation_discrepancy',
          this.mqService.createMessage('settlement.reconciliation_discrepancy', {
            batch_id: batch.batch_id,
            discrepancy_count: discrepancies.length,
            discrepancies
          })
        );
      } else {
        logger.info('Reconciliation completed - no discrepancies', {
          batch_id: batch.batch_id
        });
      }
      
      return result;
      
    } catch (error) {
      logger.error('Reconciliation failed', {
        batch_id: batch.batch_id,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  private async getBatchTransactions(batchId: string): Promise<any[]> {
    const result = await Database.query(`
      SELECT t.*, sb.batch_id 
      FROM transactions t
      JOIN settlement_batches sb ON t.settlement_batch_id = sb.id
      WHERE sb.batch_id = $1
    `, [batchId]);
    
    return result.rows;
  }
  
  private async getGatewayTransactions(gatewayBatchId: string): Promise<any[]> {
    // This would call the actual payment gateway API to get transaction details
    // For demo purposes, return mock data
    
    logger.debug('Retrieving gateway transactions', { gateway_batch_id: gatewayBatchId });
    
    // Return mock transactions (in reality, this would be API calls)
    return [];
  }
  
  private async compareTransactions(
    dbTransactions: any[],
    gatewayTransactions: any[]
  ): Promise<any[]> {
    const discrepancies: any[] = [];
    
    // Check for missing transactions
    const dbIds = new Set(dbTransactions.map(tx => tx.gateway_transaction_id));
    const gatewayIds = new Set(gatewayTransactions.map(tx => tx.id));
    
    // Transactions in DB but not in gateway
    dbTransactions.forEach(dbTx => {
      if (!gatewayIds.has(dbTx.gateway_transaction_id)) {
        discrepancies.push({
          type: 'missing_in_gateway',
          transaction_id: dbTx.id,
          gateway_transaction_id: dbTx.gateway_transaction_id,
          amount: dbTx.amount,
          currency: dbTx.currency
        });
      }
    });
    
    // Transactions in gateway but not in DB
    gatewayTransactions.forEach(gatewayTx => {
      if (!dbIds.has(gatewayTx.id)) {
        discrepancies.push({
          type: 'missing_in_db',
          gateway_transaction_id: gatewayTx.id,
          amount: gatewayTx.amount,
          currency: gatewayTx.currency
        });
      }
    });
    
    // Amount discrepancies
    gatewayTransactions.forEach(gatewayTx => {
      const dbTx = dbTransactions.find(db => db.gateway_transaction_id === gatewayTx.id);
      if (dbTx && parseFloat(dbTx.amount) !== parseFloat(gatewayTx.amount)) {
        discrepancies.push({
          type: 'amount_mismatch',
          transaction_id: dbTx.id,
          gateway_transaction_id: gatewayTx.id,
          db_amount: dbTx.amount,
          gateway_amount: gatewayTx.amount
        });
      }
    });
    
    return discrepancies;
  }
  
  private async storeReconciliationResult(result: ReconciliationResult): Promise<void> {
    // Store reconciliation result in database
    // This would involve creating a reconciliation_results table
    
    logger.info('Reconciliation result stored', {
      batch_id: result.batch_id,
      mismatched_records: result.mismatched_records
    });
  }
  
  async getSettlementHistory(
    paymentGateway?: string,
    limit: number = 50,
    offset: number = 0
  ): Promise<SettlementBatch[]> {
    let query = `
      SELECT * FROM settlement_batches 
      ORDER BY created_at DESC 
      LIMIT $1 OFFSET $2
    `;
    
    const params = [limit, offset];
    
    if (paymentGateway) {
      query = `
        SELECT * FROM settlement_batches 
        WHERE payment_gateway = $1
        ORDER BY created_at DESC 
        LIMIT $2 OFFSET $3
      `;
      params.unshift(paymentGateway);
      params.push(limit, offset);
    }
    
    const result = await Database.query(query, params);
    
    return result.rows.map(row => ({
      id: row.id,
      batch_id: row.batch_id,
      payment_gateway: row.payment_gateway,
      total_amount: row.total_amount,
      total_transactions: row.total_transactions,
      status: row.status,
      gateway_batch_id: row.gateway_batch_id,
      created_at: row.created_at,
      processed_at: row.processed_at
    }));
  }
  
  async getSettlementStats(startDate: Date, endDate: Date): Promise<any> {
    const result = await Database.query(`
      SELECT 
        payment_gateway,
        COUNT(*) as batch_count,
        SUM(total_amount) as total_amount,
        SUM(total_transactions) as total_transactions,
        AVG(total_amount) as avg_amount,
        MIN(created_at) as first_batch,
        MAX(created_at) as last_batch,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_batches,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_batches
      FROM settlement_batches
      WHERE created_at BETWEEN $1 AND $2
      GROUP BY payment_gateway
    `, [startDate, endDate]);
    
    return result.rows;
  }
  
  private generateBatchId(): string {
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 8);
    return `STL_${timestamp}_${randomStr}`.toUpperCase();
  }
  
  // Automated settlement scheduling
  setupAutomatedSettlement(): void {
    // Daily settlement at 2 AM
    cron.schedule('0 2 * * *', async () => {
      logger.info('Running automated daily settlement');
      
      try {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        yesterday.setHours(0, 0, 0, 0);
        
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        // Process settlement for all major payment gateways
        const gateways = ['stripe', 'paypal'];
        
        for (const gateway of gateways) {
          try {
            const request: SettlementRequest = {
              payment_gateway: gateway,
              start_date: yesterday,
              end_date: today
            };
            
            await this.processSettlement(request);
            logger.info(`Automated settlement completed for ${gateway}`);
            
          } catch (error) {
            logger.error(`Automated settlement failed for ${gateway}`, {
              error: error instanceof Error ? error.message : error
            });
          }
        }
        
      } catch (error) {
        logger.error('Automated settlement process failed', {
          error: error instanceof Error ? error.message : error
        });
      }
    });
    
    logger.info('Automated settlement scheduled');
  }
}

export default new SettlementService();
