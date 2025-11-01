export interface KMSConfig {
  region: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  sessionToken?: string;
  endpoint?: string;
  keyRotationInterval: number; // days
  enableKeyRotation: boolean;
  keyAliases: string[];
  multiRegion: boolean;
}

export interface HSMConfig {
  provider: 'cloudhsm' | 'azure' | 'softHSM';
  endpoint?: string;
  clusterId?: string;
  partitionId?: string;
  username?: string;
  password?: string;
  connectionPoolSize: number;
  enableConnectionPooling: boolean;
  timeout: number;
  retryAttempts: number;
}

export interface EncryptionConfig {
  algorithm: 'AES-256-GCM' | 'ChaCha20-Poly1305' | 'AES-128-GCM';
  keyLength: 256;
  ivLength: number;
  tagLength: number;
  iterations: number;
  saltLength: number;
}

export interface AuditConfig {
  enabled: boolean;
  logLevel: 'error' | 'warn' | 'info' | 'debug';
  destination: 'console' | 'file' | 'database' | 'cloudwatch';
  retentionDays: number;
  includeSensitiveData: boolean;
  redactKeys: boolean;
}

export interface BackupConfig {
  enabled: boolean;
  schedule: string; // cron expression
  backupLocation: 's3' | 'local' | 'vault';
  encryptionKeyAlias?: string;
  retentionDays: number;
  compressBackup: boolean;
}

export interface SecurityConfig {
  kms: KMSConfig;
  hsm: HSMConfig;
  encryption: EncryptionConfig;
  audit: AuditConfig;
  backup: BackupConfig;
  accessControl: {
    enabled: boolean;
    adminRoles: string[];
    auditorRoles: string[];
    operatorRoles: string[];
  };
  compliance: {
    enabled: boolean;
    framework: 'SOX' | 'PCI-DSS' | 'GDPR' | 'HIPAA' | 'FIPS';
    auditIntervalDays: number;
    complianceReportPath: string;
  };
}

export const defaultConfig: SecurityConfig = {
  kms: {
    region: process.env.AWS_REGION || 'us-east-1',
    keyRotationInterval: 365,
    enableKeyRotation: true,
    keyAliases: ['app-primary-key', 'app-secondary-key'],
    multiRegion: true
  },
  hsm: {
    provider: 'cloudhsm',
    connectionPoolSize: 10,
    enableConnectionPooling: true,
    timeout: 30000,
    retryAttempts: 3
  },
  encryption: {
    algorithm: 'AES-256-GCM',
    keyLength: 256,
    ivLength: 12,
    tagLength: 16,
    iterations: 100000,
    saltLength: 32
  },
  audit: {
    enabled: true,
    logLevel: 'info',
    destination: 'cloudwatch',
    retentionDays: 2555, // 7 years
    includeSensitiveData: false,
    redactKeys: true
  },
  backup: {
    enabled: true,
    schedule: '0 2 * * *', // Daily at 2 AM
    backupLocation: 's3',
    retentionDays: 2555,
    compressBackup: true
  },
  accessControl: {
    enabled: true,
    adminRoles: ['admin', 'security-admin'],
    auditorRoles: ['auditor', 'security-auditor'],
    operatorRoles: ['operator', 'crypto-operator']
  },
  compliance: {
    enabled: true,
    framework: 'PCI-DSS',
    auditIntervalDays: 90,
    complianceReportPath: '/var/log/compliance'
  }
};
