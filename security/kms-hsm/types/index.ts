export interface KeyMetadata {
  id: string;
  alias: string;
  type: 'symmetric' | 'asymmetric';
  algorithm: string;
  keySpec: string;
  usage: KeyUsage[];
  enabled: boolean;
  keyId: string;
  arn?: string;
  cloudHSMClusterId?: string;
  creationDate: Date;
  lastUsedDate?: Date;
  lastRotationDate?: Date;
  deletionDate?: Date;
  deletionInProgress: boolean;
  tags: Record<string, string>;
}

export interface KeyUsage {
  purpose: 'encrypt' | 'decrypt' | 'sign' | 'verify' | 'deriveKey' | 'generateKey';
  enabled: boolean;
}

export interface EncryptionRequest {
  plaintext: Buffer | string;
  context?: Record<string, string>;
  keyAlias?: string;
  encryptionContext?: Record<string, string>;
  grantTokens?: string[];
}

export interface EncryptionResponse {
  ciphertext: Buffer;
  iv: Buffer;
  authTag?: Buffer;
  encryptedDataKey: Buffer;
  algorithm: string;
  keyId: string;
  timestamp: Date;
}

export interface DecryptionRequest {
  ciphertext: Buffer;
  iv: Buffer;
  authTag?: Buffer;
  encryptedDataKey: Buffer;
  context?: Record<string, string>;
  grantTokens?: string[];
}

export interface SignRequest {
  message: Buffer | string;
  keyAlias?: string;
  keyId?: string;
  signingAlgorithm: string;
  grantTokens?: string[];
}

export interface SignResponse {
  signature: Buffer;
  keyId: string;
  signingAlgorithm: string;
  timestamp: Date;
}

export interface VerifyRequest {
  message: Buffer | string;
  signature: Buffer;
  keyId: string;
  signingAlgorithm: string;
  grantTokens?: string[];
}

export interface VerifyResponse {
  valid: boolean;
  timestamp: Date;
}

export interface HSMOperationRequest {
  operation: 'encrypt' | 'decrypt' | 'sign' | 'verify' | 'generateKey' | 'deriveKey';
  keyId: string;
  data?: Buffer;
  parameters?: Record<string, any>;
}

export interface HSMOperationResponse {
  success: boolean;
  data?: Buffer;
  signature?: Buffer;
  keyMaterial?: Buffer;
  error?: string;
  timestamp: Date;
}

export interface BackupMetadata {
  id: string;
  timestamp: Date;
  type: 'full' | 'incremental';
  source: 'kms' | 'hsm' | 'both';
  keyIds: string[];
  size: number;
  location: string;
  checksum: string;
  encrypted: boolean;
  compressed: boolean;
  retentionDate: Date;
  status: 'pending' | 'completed' | 'failed';
  errorMessage?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: Date;
  userId: string;
  userType: 'human' | 'service' | 'system';
  operation: string;
  resource: string;
  resourceType: 'kms' | 'hsm' | 'key' | 'backup' | 'audit';
  result: 'success' | 'failure' | 'partial';
  errorMessage?: string;
  sourceIP?: string;
  userAgent?: string;
  metadata: Record<string, any>;
  sensitiveData: boolean;
}

export interface KeyRotationResult {
  keyId: string;
  previousKeyId: string;
  newKeyId: string;
  timestamp: Date;
  success: boolean;
  error?: string;
}

export interface AccessPolicy {
  userId: string;
  roles: string[];
  permissions: Permission[];
  constraints: PolicyConstraint[];
  expiresAt?: Date;
}

export interface Permission {
  action: string;
  resource: string;
  conditions?: Record<string, any>;
}

export interface PolicyConstraint {
  type: 'time' | 'location' | 'usage' | 'ip';
  value: any;
  operator: 'eq' | 'ne' | 'gt' | 'lt' | 'in' | 'not_in';
}

export interface EnvelopeEncryptionData {
  encryptedContentKey: Buffer;
  encryptedData: Buffer;
  iv: Buffer;
  authTag: Buffer;
  encryptionContext?: Record<string, string>;
  algorithm: string;
  keyId: string;
  timestamp: Date;
}

export interface ComplianceReport {
  framework: string;
  generatedAt: Date;
  period: {
    start: Date;
    end: Date;
  };
  findings: ComplianceFinding[];
  summary: ComplianceSummary;
}

export interface ComplianceFinding {
  id: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  category: string;
  description: string;
  remediation: string;
  timestamp: Date;
}

export interface ComplianceSummary {
  totalChecks: number;
  passed: number;
  failed: number;
  warnings: number;
  score: number;
}
