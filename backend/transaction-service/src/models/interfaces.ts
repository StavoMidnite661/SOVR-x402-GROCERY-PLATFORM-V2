export interface User {
  id: string;
  email: string;
  phone?: string;
  kyc_status: 'pending' | 'approved' | 'rejected' | 'requires_review';
  kyc_document_url?: string;
  compliance_flags?: Record<string, any>;
  created_at: Date;
  updated_at: Date;
}

export interface Wallet {
  id: string;
  user_id: string;
  blockchain: string;
  address: string;
  is_primary: boolean;
  created_at: Date;
}

export interface PaymentMethod {
  id: string;
  user_id: string;
  type: 'card' | 'bank_account' | 'crypto';
  provider: string;
  provider_id: string;
  details: Record<string, any>;
  is_default: boolean;
  created_at: Date;
  updated_at: Date;
}

export type TransactionType = 'payment' | 'refund' | 'chargeback';
export type TransactionStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'refunded';
export type SettlementStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type ComplianceStatus = 'pending' | 'approved' | 'rejected' | 'requires_review';

export interface Transaction {
  id: string;
  external_id?: string;
  user_id: string;
  payment_method_id?: string;
  type: TransactionType;
  status: TransactionStatus;
  amount: string;
  currency: string;
  description?: string;
  metadata?: Record<string, any>;
  idempotency_key?: string;
  
  // Payment gateway fields
  payment_gateway?: string;
  gateway_transaction_id?: string;
  gateway_response?: Record<string, any>;
  
  // Settlement fields
  settlement_status: SettlementStatus;
  settlement_date?: Date;
  fees?: string;
  net_amount?: string;
  
  // Blockchain fields
  blockchain?: string;
  blockchain_transaction_id?: string;
  gas_fee?: string;
  confirmation_count?: number;
  
  // Compliance fields
  compliance_status: ComplianceStatus;
  compliance_checks?: Record<string, any>;
  compliance_notes?: string;
  
  // Risk assessment
  risk_score?: number;
  risk_factors?: Record<string, any>;
  
  created_at: Date;
  updated_at: Date;
}

export interface TransactionEvent {
  id: string;
  transaction_id: string;
  event_type: string;
  event_data?: Record<string, any>;
  source?: string;
  created_at: Date;
}

export interface Refund {
  id: string;
  transaction_id: string;
  refund_id: string;
  amount: string;
  currency: string;
  reason?: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  gateway_refund_id?: string;
  created_at: Date;
  completed_at?: Date;
}

export interface Chargeback {
  id: string;
  transaction_id: string;
  chargeback_id: string;
  amount: string;
  currency: string;
  reason?: string;
  status: 'pending' | 'under_review' | 'won' | 'lost' | 'withdrawn';
  dispute_reason?: string;
  evidence_required?: boolean;
  evidence_due_date?: Date;
  created_at: Date;
  resolved_at?: Date;
}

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

export interface WebhookEvent {
  id: string;
  event_id: string;
  event_type: string;
  provider: string;
  data: Record<string, any>;
  processed: boolean;
  processed_at?: Date;
  created_at: Date;
}

export interface IdempotencyKey {
  id: string;
  key: string;
  endpoint: string;
  request_hash: string;
  response_data?: Record<string, any>;
  status: 'pending' | 'completed' | 'failed';
  created_at: Date;
  expires_at: Date;
}

// Request/Response interfaces
export interface CreateTransactionRequest {
  user_id: string;
  payment_method_id: string;
  amount: string;
  currency: string;
  description?: string;
  metadata?: Record<string, any>;
  idempotency_key?: string;
}

export interface ProcessPaymentRequest {
  transaction_id: string;
  payment_source: 'card' | 'bank' | 'crypto' | 'balance';
  payment_details: Record<string, any>;
}

export interface RefundRequest {
  transaction_id: string;
  amount: string;
  reason: string;
  metadata?: Record<string, any>;
}

export interface SettlementRequest {
  payment_gateway: string;
  start_date: Date;
  end_date: Date;
}

export interface ComplianceCheckRequest {
  transaction_id: string;
  check_type: 'kyc' | 'aml' | 'fraud' | 'sanctions';
  data: Record<string, any>;
}

// WebSocket message types
export interface WebSocketMessage {
  type: 'transaction_update' | 'settlement_complete' | 'refund_processed' | 'compliance_result';
  data: any;
  timestamp: Date;
}

export interface TransactionUpdate extends WebSocketMessage {
  type: 'transaction_update';
  data: {
    transaction_id: string;
    status: TransactionStatus;
    progress?: number;
    message?: string;
  };
}

// Error types
export interface TransactionError {
  code: string;
  message: string;
  details?: Record<string, any>;
  timestamp: Date;
}

// Blockchain interfaces
export interface BlockchainTransaction {
  transaction_id: string;
  blockchain: string;
  tx_hash: string;
  from_address: string;
  to_address: string;
  amount: string;
  gas_fee?: string;
  confirmation_count: number;
  status: 'pending' | 'confirmed' | 'failed';
}
