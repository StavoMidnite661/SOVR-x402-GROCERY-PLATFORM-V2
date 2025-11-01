/**
 * Core type definitions for Wallet Management Service
 */

export enum WalletType {
  CUSTODIAL = 'custodial',
  NON_CUSTODIAL = 'non_custodial'
}

export enum WalletStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  SUSPENDED = 'suspended',
  DELETED = 'deleted'
}

export enum BlockchainType {
  ETHEREUM = 'ethereum',
  POLYGON = 'polygon',
  BSC = 'bsc',
  BITCOIN = 'bitcoin'
}

export enum TransactionStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  FAILED = 'failed',
  CANCELLED = 'cancelled'
}

export enum KeyStatus {
  ACTIVE = 'active',
  ROTATED = 'rotated',
  EXPIRED = 'expired',
  REVOKED = 'revoked'
}

export interface WalletAddress {
  address: string;
  blockchain: BlockchainType;
  network: 'mainnet' | 'testnet';
  derivationPath?: string;
  publicKey: string;
  createdAt: Date;
  isActive: boolean;
}

export interface WalletBalance {
  walletAddress: string;
  blockchain: BlockchainType;
  network: 'mainnet' | 'testnet';
  nativeBalance: string;
  tokenBalances: TokenBalance[];
  lastUpdated: Date;
  usdValue?: number;
}

export interface TokenBalance {
  tokenAddress: string;
  tokenSymbol: string;
  tokenName: string;
  decimals: number;
  balance: string;
  usdValue?: number;
}

export interface TransactionRequest {
  from: string;
  to: string;
  value: string;
  data?: string;
  gasLimit?: string;
  gasPrice?: string;
  maxFeePerGas?: string;
  maxPriorityFeePerGas?: string;
  blockchain: BlockchainType;
  network: 'mainnet' | 'testnet';
  memo?: string;
}

export interface TransactionResponse {
  hash: string;
  status: TransactionStatus;
  blockchain: BlockchainType;
  network: 'mainnet' | 'testnet';
  from: string;
  to: string;
  value: string;
  gasUsed?: string;
  gasPrice?: string;
  blockNumber?: number;
  confirmations: number;
  timestamp: Date;
  fees: string;
}

export interface WalletCreationRequest {
  userId: string;
  type: WalletType;
  blockchain: BlockchainType;
  network: 'mainnet' | 'testnet';
  derivationPath?: string;
  metadata?: Record<string, any>;
  tags?: string[];
}

export interface WalletResponse {
  id: string;
  userId: string;
  type: WalletType;
  status: WalletStatus;
  addresses: WalletAddress[];
  balances: WalletBalance[];
  metadata: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
  tags: string[];
}

export interface KeyManagementRequest {
  walletId: string;
  operation: 'generate' | 'encrypt' | 'decrypt' | 'rotate' | 'backup' | 'restore';
  keyId?: string;
  data?: string;
  metadata?: Record<string, any>;
}

export interface KeyResponse {
  keyId: string;
  walletId: string;
  status: KeyStatus;
  algorithm: string;
  keyType: 'symmetric' | 'asymmetric' | 'ecdsa' | 'rsa';
  createdAt: Date;
  expiresAt?: Date;
  metadata: Record<string, any>;
}

export interface AuditLogEntry {
  id: string;
  userId?: string;
  walletId?: string;
  action: string;
  resource: string;
  operation: string;
  status: 'success' | 'failure';
  ipAddress?: string;
  userAgent?: string;
  timestamp: Date;
  details: Record<string, any>;
  metadata: Record<string, any>;
}

export interface SecurityEvent {
  id: string;
  eventType: 'unauthorized_access' | 'suspicious_activity' | 'key_compromise' | 'failed_authentication';
  severity: 'low' | 'medium' | 'high' | 'critical';
  source: string;
  description: string;
  timestamp: Date;
  resolved: boolean;
  metadata: Record<string, any>;
}

export interface Web3ProviderConfig {
  blockchain: BlockchainType;
  network: 'mainnet' | 'testnet';
  providerUrl: string;
  providerType: 'infura' | 'alchemy' | 'custom' | 'websocket';
  maxRetries: number;
  timeout: number;
  rateLimit: {
    requests: number;
    period: number;
  };
}

export interface KeyRotationConfig {
  enabled: boolean;
  intervalDays: number;
  gracePeriodDays: number;
  backupRetentionDays: number;
  notificationChannels: string[];
  requireApproval: boolean;
  autoRotate: boolean;
}

export interface SecurityConfig {
  encryptionAlgorithm: string;
  keyDerivationIterations: number;
  bcryptRounds: number;
  sessionTimeout: number;
  maxFailedAttempts: number;
  lockoutDuration: number;
  requireMFA: boolean;
  allowedIPs?: string[];
}

export interface HealthCheck {
  status: 'healthy' | 'unhealthy' | 'degraded';
  timestamp: Date;
  services: {
    database: boolean;
    redis: boolean;
    kms: boolean;
    hsm: boolean;
    blockchain_rpcs: boolean;
  };
  metrics: {
    activeWallets: number;
    pendingTransactions: number;
    keyRotations: number;
    memoryUsage: number;
    cpuUsage: number;
  };
  errors: string[];
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

export interface ErrorResponse {
  error: {
    code: string;
    message: string;
    details?: Record<string, any>;
  };
  timestamp: Date;
  requestId: string;
}

export interface SuccessResponse<T> {
  data: T;
  timestamp: Date;
  requestId: string;
}