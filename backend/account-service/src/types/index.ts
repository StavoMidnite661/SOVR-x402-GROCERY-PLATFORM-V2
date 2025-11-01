import { BigNumber } from 'decimal.js-light';

// Core types
export interface User {
  id: string;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  dateOfBirth?: Date;
  phoneNumber?: string;
  kycStatus: KYCStatus;
  kycVerifiedAt?: Date;
  amlStatus: AMLStatus;
  amlCheckedAt?: Date;
  sanctionsScreened: boolean;
  sanctionsScreenedAt?: Date;
  riskScore: number;
  riskLevel: RiskLevel;
  status: UserStatus;
  lastLoginAt?: Date;
  loginAttempts: number;
  lockedUntil?: Date;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, any>;
}

export enum UserStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  SUSPENDED = 'SUSPENDED',
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
  LOCKED = 'LOCKED'
}

export enum KYCStatus {
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED'
}

export enum AMLStatus {
  CLEAR = 'CLEAR',
  FLAGGED = 'FLAGGED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  BLOCKED = 'BLOCKED'
}

export enum RiskLevel {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL'
}

// Wallet types
export interface Wallet {
  id: string;
  userId: string;
  address: string;
  chain: SupportedChain;
  label: string;
  type: WalletType;
  status: WalletStatus;
  isDefault: boolean;
  balance: Balance;
  lastSyncedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, any>;
}

export enum SupportedChain {
  ETHEREUM = 'ethereum',
  POLYGON = 'polygon',
  BSC = 'bsc',
  ARBITRUM = 'arbitrum',
  OPTIMISM = 'optimism'
}

export enum WalletType {
  EXTERNAL = 'EXTERNAL',
  HOT = 'HOT',
  COLD = 'COLD'
}

export enum WalletStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  SUSPENDED = 'SUSPENDED',
  DELETED = 'DELETED'
}

// Balance types
export interface Balance {
  amount: BigNumber;
  decimals: number;
  currency: string;
  chain: SupportedChain;
  lastUpdated: Date;
  confirmationLevel: number;
  isSynced: boolean;
}

export interface BalanceSnapshot {
  id: string;
  walletId: string;
  currency: string;
  chain: SupportedChain;
  amount: string; // String representation for precision
  decimals: number;
  blockNumber: number;
  blockHash: string;
  transactionHash?: string;
  createdAt: Date;
}

// Account types
export interface Account {
  id: string;
  userId: string;
  walletId: string;
  accountNumber: string;
  accountType: AccountType;
  status: AccountStatus;
  currency: string;
  balance: Balance;
  availableBalance: BigNumber;
  pendingBalance: BigNumber;
  reservedBalance: BigNumber;
  dailyLimit: BigNumber;
  monthlyLimit: BigNumber;
  yearlyLimit: BigNumber;
  dailyUsed: BigNumber;
  monthlyUsed: BigNumber;
  yearlyUsed: BigNumber;
  lastTransactionAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, any>;
}

export enum AccountType {
  CHECKING = 'CHECKING',
  SAVINGS = 'SAVINGS',
  INVESTMENT = 'INVESTMENT',
  CUSTODIAL = 'CUSTODIAL'
}

export enum AccountStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  FROZEN = 'FROZEN',
  CLOSED = 'CLOSED'
}

// Transaction types
export interface Transaction {
  id: string;
  accountId: string;
  walletId: string;
  transactionHash?: string;
  blockNumber?: number;
  type: TransactionType;
  amount: BigNumber;
  fee: BigNumber;
  currency: string;
  chain: SupportedChain;
  status: TransactionStatus;
  fromAddress: string;
  toAddress: string;
  description?: string;
  memo?: string;
  confirmations: number;
  requiredConfirmations: number;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, any>;
}

export enum TransactionType {
  TRANSFER = 'TRANSFER',
  DEPOSIT = 'DEPOSIT',
  WITHDRAWAL = 'WITHDRAWAL',
  FEE = 'FEE',
  REWARD = 'REWARD',
  AIRDROP = 'AIRDROP'
}

export enum TransactionStatus {
  PENDING = 'PENDING',
  CONFIRMING = 'CONFIRMING',
  CONFIRMED = 'CONFIRMED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED'
}

// Blockchain event types
export interface BlockchainEvent {
  id: string;
  blockNumber: number;
  blockHash: string;
  transactionHash: string;
  eventType: BlockchainEventType;
  contractAddress: string;
  chain: SupportedChain;
  data: any;
  confirmations: number;
  requiredConfirmations: number;
  processed: boolean;
  processedAt?: Date;
  createdAt: Date;
}

export enum BlockchainEventType {
  TRANSFER = 'TRANSFER',
  APPROVAL = 'APPROVAL',
  DEPOSIT = 'DEPOSIT',
  WITHDRAWAL = 'WITHDRAWAL'
}

// Event sourcing types
export interface DomainEvent {
  id: string;
  aggregateId: string;
  aggregateType: string;
  eventType: string;
  version: number;
  data: any;
  metadata?: Record<string, any>;
  timestamp: Date;
  userId?: string;
}

export interface Snapshot {
  id: string;
  aggregateId: string;
  aggregateType: string;
  version: number;
  data: any;
  timestamp: Date;
}

// WebSocket types
export interface WebSocketMessage {
  type: string;
  data: any;
  timestamp: Date;
  userId?: string;
  correlationId?: string;
}

export enum WebSocketMessageType {
  BALANCE_UPDATE = 'BALANCE_UPDATE',
  TRANSACTION_UPDATE = 'TRANSACTION_UPDATE',
  ACCOUNT_STATUS_CHANGE = 'ACCOUNT_STATUS_CHANGE',
  KYC_UPDATE = 'KYC_UPDATE',
  COMPLIANCE_ALERT = 'COMPLIANCE_ALERT'
}

// API Request/Response types
export interface CreateAccountRequest {
  userId: string;
  walletId: string;
  accountType: AccountType;
  currency: string;
  dailyLimit?: string;
  monthlyLimit?: string;
  yearlyLimit?: string;
}

export interface UpdateAccountRequest {
  accountNumber?: string;
  status?: AccountStatus;
  dailyLimit?: string;
  monthlyLimit?: string;
  yearlyLimit?: string;
}

export interface CreateWalletRequest {
  userId: string;
  address: string;
  chain: SupportedChain;
  label: string;
  type: WalletType;
  isDefault?: boolean;
}

export interface TransferRequest {
  fromAccountId: string;
  toAddress: string;
  amount: string;
  currency: string;
  chain: SupportedChain;
  description?: string;
  memo?: string;
}

export interface GetBalanceRequest {
  walletId: string;
  currency?: string;
  chain?: SupportedChain;
}

export interface GetTransactionsRequest {
  accountId: string;
  limit?: number;
  offset?: number;
  status?: TransactionStatus;
  type?: TransactionType;
  fromDate?: Date;
  toDate?: Date;
}

// Service interfaces
export interface IAccountService {
  createAccount(request: CreateAccountRequest): Promise<Account>;
  getAccount(id: string): Promise<Account | null>;
  updateAccount(id: string, request: UpdateAccountRequest): Promise<Account>;
  deleteAccount(id: string): Promise<void>;
  getAccountsByUser(userId: string): Promise<Account[]>;
  updateBalance(accountId: string, amount: BigNumber, type: 'available' | 'pending' | 'reserved'): Promise<void>;
  checkLimits(accountId: string, amount: BigNumber): Promise<boolean>;
}

export interface IWalletService {
  createWallet(request: CreateWalletRequest): Promise<Wallet>;
  getWallet(id: string): Promise<Wallet | null>;
  getWalletsByUser(userId: string): Promise<Wallet[]>;
  updateBalance(walletId: string, balance: Balance): Promise<void>;
  syncWalletBalance(walletId: string): Promise<void>;
  verifyWalletOwnership(walletId: string, signature: string): Promise<boolean>;
}

export interface IBlockchainService {
  subscribeToWallet(wallet: Wallet): Promise<void>;
  unsubscribeFromWallet(wallet: Wallet): Promise<void>;
  getBalance(address: string, chain: SupportedChain): Promise<Balance>;
  getTransactionHistory(address: string, chain: SupportedChain, limit?: number): Promise<Transaction[]>;
  verifyTransaction(txHash: string, chain: SupportedChain): Promise<boolean>;
}

export interface IEventStore {
  saveEvent(event: DomainEvent): Promise<void>;
  getEvents(aggregateId: string, fromVersion?: number): Promise<DomainEvent[]>;
  getEventsByType(eventType: string): Promise<DomainEvent[]>;
  saveSnapshot(snapshot: Snapshot): Promise<void>;
  getSnapshot(aggregateId: string): Promise<Snapshot | null>;
}

export interface IComplianceService {
  checkAML(userId: string, amount: BigNumber): Promise<AMLStatus>;
  performSanctionsScreening(userId: string): Promise<boolean>;
  getTravelRuleCompliance(amount: BigNumber, fromCountry: string, toCountry: string): Promise<boolean>;
  updateRiskScore(userId: string, riskScore: number): Promise<void>;
}

// Error types
export class AccountServiceError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 500,
    public details?: any
  ) {
    super(message);
    this.name = 'AccountServiceError';
  }
}

export class ValidationError extends AccountServiceError {
  constructor(message: string, details?: any) {
    super(message, 'VALIDATION_ERROR', 400, details);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends AccountServiceError {
  constructor(resource: string) {
    super(`${resource} not found`, 'NOT_FOUND', 404);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AccountServiceError {
  constructor(message: string, details?: any) {
    super(message, 'CONFLICT', 409, details);
    this.name = 'ConflictError';
  }
}

export class UnauthorizedError extends AccountServiceError {
  constructor(message: string = 'Unauthorized') {
    super(message, 'UNAUTHORIZED', 401);
    this.name = 'UnauthorizedError';
  }
}

export class BlockchainError extends AccountServiceError {
  constructor(message: string, details?: any) {
    super(message, 'BLOCKCHAIN_ERROR', 502, details);
    this.name = 'BlockchainError';
  }
}

export class ComplianceError extends AccountServiceError {
  constructor(message: string, details?: any) {
    super(message, 'COMPLIANCE_ERROR', 403, details);
    this.name = 'ComplianceError';
  }
}
