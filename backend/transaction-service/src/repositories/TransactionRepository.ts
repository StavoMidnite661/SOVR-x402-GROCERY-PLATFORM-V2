import Database from '../database/config';
import { 
  Transaction, 
  TransactionEvent, 
  Refund, 
  Chargeback, 
  IdempotencyKey,
  CreateTransactionRequest 
} from '../models/interfaces';
import { v4 as uuidv4 } from 'uuid';

export class TransactionRepository {
  
  async createTransaction(data: CreateTransactionRequest): Promise<Transaction> {
    const id = uuidv4();
    const externalId = this.generateExternalId();
    
    const query = `
      INSERT INTO transactions (
        id, external_id, user_id, payment_method_id, type, status,
        amount, currency, description, metadata, idempotency_key,
        settlement_status, compliance_status
      ) VALUES ($1, $2, $3, $4, 'payment', 'pending', $5, $6, $7, $8, $9, 'pending', 'pending')
      RETURNING *
    `;
    
    const values = [
      id,
      externalId,
      data.user_id,
      data.payment_method_id,
      data.amount,
      data.currency,
      data.description || null,
      data.metadata ? JSON.stringify(data.metadata) : null,
      data.idempotency_key || null
    ];
    
    const result = await Database.query(query, values);
    return this.mapRowToTransaction(result.rows[0]);
  }
  
  async getTransactionById(id: string): Promise<Transaction | null> {
    const query = 'SELECT * FROM transactions WHERE id = $1';
    const result = await Database.query(query, [id]);
    
    if (result.rows.length === 0) {
      return null;
    }
    
    return this.mapRowToTransaction(result.rows[0]);
  }
  
  async getTransactionByExternalId(externalId: string): Promise<Transaction | null> {
    const query = 'SELECT * FROM transactions WHERE external_id = $1';
    const result = await Database.query(query, [externalId]);
    
    if (result.rows.length === 0) {
      return null;
    }
    
    return this.mapRowToTransaction(result.rows[0]);
  }
  
  async updateTransactionStatus(
    id: string, 
    status: string, 
    additionalData: Partial<Transaction> = {}
  ): Promise<Transaction> {
    const query = `
      UPDATE transactions 
      SET status = $1, 
          ${Object.keys(additionalData).map((key, index) => `${key} = $${index + 2}`).join(', ')},
          updated_at = NOW()
      WHERE id = $${Object.keys(additionalData).length + 2}
      RETURNING *
    `;
    
    const values = [status, ...Object.values(additionalData), id];
    const result = await Database.query(query, values);
    
    if (result.rows.length === 0) {
      throw new Error('Transaction not found');
    }
    
    return this.mapRowToTransaction(result.rows[0]);
  }
  
  async updateTransaction(
    id: string, 
    updates: Partial<Transaction>
  ): Promise<Transaction> {
    const setClause = Object.keys(updates).map((key, index) => {
      const paramNum = index + 1;
      return `${key} = $${paramNum}`;
    }).join(', ');
    
    const values = Object.values(updates);
    values.push(id);
    
    const query = `
      UPDATE transactions 
      SET ${setClause}, updated_at = NOW()
      WHERE id = $${values.length}
      RETURNING *
    `;
    
    const result = await Database.query(query, values);
    
    if (result.rows.length === 0) {
      throw new Error('Transaction not found');
    }
    
    return this.mapRowToTransaction(result.rows[0]);
  }
  
  async createTransactionEvent(
    transactionId: string, 
    eventType: string, 
    eventData: any = null,
    source: string = 'system'
  ): Promise<TransactionEvent> {
    const id = uuidv4();
    const query = `
      INSERT INTO transaction_events (id, transaction_id, event_type, event_data, source)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `;
    
    const result = await Database.query(query, [
      id,
      transactionId,
      eventType,
      eventData ? JSON.stringify(eventData) : null,
      source
    ]);
    
    return {
      id: result.rows[0].id,
      transaction_id: result.rows[0].transaction_id,
      event_type: result.rows[0].event_type,
      event_data: result.rows[0].event_data,
      source: result.rows[0].source,
      created_at: result.rows[0].created_at
    };
  }
  
  async getTransactionEvents(transactionId: string): Promise<TransactionEvent[]> {
    const query = `
      SELECT * FROM transaction_events 
      WHERE transaction_id = $1 
      ORDER BY created_at DESC
    `;
    
    const result = await Database.query(query, [transactionId]);
    
    return result.rows.map(row => ({
      id: row.id,
      transaction_id: row.transaction_id,
      event_type: row.event_type,
      event_data: row.event_data,
      source: row.source,
      created_at: row.created_at
    }));
  }
  
  async createRefund(data: Omit<Refund, 'id' | 'created_at'>): Promise<Refund> {
    const id = uuidv4();
    const query = `
      INSERT INTO refunds (id, transaction_id, refund_id, amount, currency, reason, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *
    `;
    
    const result = await Database.query(query, [
      id,
      data.transaction_id,
      data.refund_id,
      data.amount,
      data.currency,
      data.reason || null,
      data.status
    ]);
    
    return {
      id: result.rows[0].id,
      transaction_id: result.rows[0].transaction_id,
      refund_id: result.rows[0].refund_id,
      amount: result.rows[0].amount,
      currency: result.rows[0].currency,
      reason: result.rows[0].reason,
      status: result.rows[0].status,
      gateway_refund_id: result.rows[0].gateway_refund_id,
      created_at: result.rows[0].created_at,
      completed_at: result.rows[0].completed_at
    };
  }
  
  async getRefundById(id: string): Promise<Refund | null> {
    const query = 'SELECT * FROM refunds WHERE id = $1';
    const result = await Database.query(query, [id]);
    
    if (result.rows.length === 0) {
      return null;
    }
    
    return {
      id: result.rows[0].id,
      transaction_id: result.rows[0].transaction_id,
      refund_id: result.rows[0].refund_id,
      amount: result.rows[0].amount,
      currency: result.rows[0].currency,
      reason: result.rows[0].reason,
      status: result.rows[0].status,
      gateway_refund_id: result.rows[0].gateway_refund_id,
      created_at: result.rows[0].created_at,
      completed_at: result.rows[0].completed_at
    };
  }
  
  async createIdempotencyKey(
    key: string,
    endpoint: string,
    requestHash: string
  ): Promise<IdempotencyKey> {
    const id = uuidv4();
    const expiryDate = new Date(Date.now() + 3600000); // 1 hour from now
    
    const query = `
      INSERT INTO idempotency_keys (id, key, endpoint, request_hash, status, expires_at)
      VALUES ($1, $2, $3, $4, 'pending', $5)
      RETURNING *
    `;
    
    const result = await Database.query(query, [
      id, key, endpoint, requestHash, expiryDate
    ]);
    
    return {
      id: result.rows[0].id,
      key: result.rows[0].key,
      endpoint: result.rows[0].endpoint,
      request_hash: result.rows[0].request_hash,
      response_data: result.rows[0].response_data,
      status: result.rows[0].status,
      created_at: result.rows[0].created_at,
      expires_at: result.rows[0].expires_at
    };
  }
  
  async getIdempotencyKey(key: string): Promise<IdempotencyKey | null> {
    const query = `
      SELECT * FROM idempotency_keys 
      WHERE key = $1 AND expires_at > NOW()
      ORDER BY created_at DESC 
      LIMIT 1
    `;
    
    const result = await Database.query(query, [key]);
    
    if (result.rows.length === 0) {
      return null;
    }
    
    return {
      id: result.rows[0].id,
      key: result.rows[0].key,
      endpoint: result.rows[0].endpoint,
      request_hash: result.rows[0].request_hash,
      response_data: result.rows[0].response_data,
      status: result.rows[0].status,
      created_at: result.rows[0].created_at,
      expires_at: result.rows[0].expires_at
    };
  }
  
  async updateIdempotencyKey(
    key: string, 
    status: string, 
    responseData?: any
  ): Promise<IdempotencyKey | null> {
    const setClause = status === 'completed' ? 'response_data = $2, status = $3' : 'status = $2';
    const values = status === 'completed' ? [key, JSON.stringify(responseData), status] : [key, status];
    
    const query = `
      UPDATE idempotency_keys 
      SET ${setClause}
      WHERE key = $${values.length} AND expires_at > NOW()
      RETURNING *
    `;
    
    const result = await Database.query(query, [...values, key]);
    
    if (result.rows.length === 0) {
      return null;
    }
    
    return {
      id: result.rows[0].id,
      key: result.rows[0].key,
      endpoint: result.rows[0].endpoint,
      request_hash: result.rows[0].request_hash,
      response_data: result.rows[0].response_data,
      status: result.rows[0].status,
      created_at: result.rows[0].created_at,
      expires_at: result.rows[0].expires_at
    };
  }
  
  async cleanupExpiredIdempotencyKeys(): Promise<number> {
    const query = 'DELETE FROM idempotency_keys WHERE expires_at < NOW()';
    const result = await Database.query(query);
    return result.rowCount || 0;
  }
  
  async getUserTransactions(
    userId: string, 
    limit: number = 50, 
    offset: number = 0
  ): Promise<Transaction[]> {
    const query = `
      SELECT * FROM transactions 
      WHERE user_id = $1 
      ORDER BY created_at DESC 
      LIMIT $2 OFFSET $3
    `;
    
    const result = await Database.query(query, [userId, limit, offset]);
    return result.rows.map(row => this.mapRowToTransaction(row));
  }
  
  async getTransactionsByStatus(
    status: string, 
    limit: number = 100
  ): Promise<Transaction[]> {
    const query = `
      SELECT * FROM transactions 
      WHERE status = $1 
      ORDER BY created_at ASC 
      LIMIT $2
    `;
    
    const result = await Database.query(query, [status, limit]);
    return result.rows.map(row => this.mapRowToTransaction(row));
  }
  
  private mapRowToTransaction(row: any): Transaction {
    return {
      id: row.id,
      external_id: row.external_id,
      user_id: row.user_id,
      payment_method_id: row.payment_method_id,
      type: row.type,
      status: row.status,
      amount: row.amount,
      currency: row.currency,
      description: row.description,
      metadata: row.metadata,
      idempotency_key: row.idempotency_key,
      payment_gateway: row.payment_gateway,
      gateway_transaction_id: row.gateway_transaction_id,
      gateway_response: row.gateway_response,
      settlement_status: row.settlement_status,
      settlement_date: row.settlement_date,
      fees: row.fees,
      net_amount: row.net_amount,
      blockchain: row.blockchain,
      blockchain_transaction_id: row.blockchain_transaction_id,
      gas_fee: row.gas_fee,
      confirmation_count: row.confirmation_count,
      compliance_status: row.compliance_status,
      compliance_checks: row.compliance_checks,
      compliance_notes: row.compliance_notes,
      risk_score: row.risk_score,
      risk_factors: row.risk_factors,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }
  
  private generateExternalId(): string {
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 8);
    return `TXN_${timestamp}_${randomStr}`.toUpperCase();
  }
}

export default new TransactionRepository();
