/**
 * Configuration Examples for KMS/HSM Integration
 */

import { SecurityConfig } from '../types/config';

// Example 1: Production Configuration
export const productionConfig: SecurityConfig = {
  kms: {
    region: 'us-east-1',
    keyRotationInterval: 365,
    enableKeyRotation: true,
    keyAliases: [
      'prod-app-primary-key',
      'prod-app-signing-key',
      'prod-backup-encryption-key'
    ],
    multiRegion: true
  },
  hsm: {
    provider: 'cloudhsm',
    clusterId: process.env.HSM_CLUSTER_ID || 'cluster-123',
    partitionId: process.env.HSM_PARTITION_ID || 'partition-1',
    username: process.env.HSM_USERNAME || 'crypto-user',
    password: process.env.HSM_PASSWORD || 'secure-password',
    connectionPoolSize: 20,
    enableConnectionPooling: true,
    timeout: 60000,
    retryAttempts: 5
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
    retentionDays: 2555, // 7 years for PCI-DSS
    includeSensitiveData: false,
    redactKeys: true
  },
  backup: {
    enabled: true,
    schedule: '0 2 * * *', // Daily at 2 AM
    backupLocation: 's3',
    encryptionKeyAlias: 'prod-backup-encryption-key',
    retentionDays: 2555,
    compressBackup: true
  },
  accessControl: {
    enabled: true,
    adminRoles: ['security-admin', 'sys-admin'],
    auditorRoles: ['security-auditor', 'compliance-officer'],
    operatorRoles: ['crypto-operator', 'key-administrator']
  },
  compliance: {
    enabled: true,
    framework: 'PCI-DSS',
    auditIntervalDays: 90,
    complianceReportPath: '/var/log/compliance'
  }
};

// Example 2: Development Configuration
export const developmentConfig: SecurityConfig = {
  kms: {
    region: 'us-east-1',
    keyRotationInterval: 90,
    enableKeyRotation: true,
    keyAliases: [
      'dev-app-key',
      'dev-signing-key'
    ],
    multiRegion: false
  },
  hsm: {
    provider: 'softHSM',
    connectionPoolSize: 5,
    enableConnectionPooling: false,
    timeout: 10000,
    retryAttempts: 3
  },
  encryption: {
    algorithm: 'AES-256-GCM',
    keyLength: 256,
    ivLength: 12,
    tagLength: 16,
    iterations: 50000,
    saltLength: 16
  },
  audit: {
    enabled: true,
    logLevel: 'debug',
    destination: 'file',
    logPath: './logs/audit.log',
    retentionDays: 30,
    includeSensitiveData: true,
    redactKeys: false
  },
  backup: {
    enabled: true,
    schedule: '0 4 * * 0', // Weekly on Sunday
    backupLocation: 'local',
    backupPath: './backups',
    retentionDays: 90,
    compressBackup: true
  },
  accessControl: {
    enabled: false, // Disabled for development
    adminRoles: ['dev-admin'],
    auditorRoles: ['dev-auditor'],
    operatorRoles: ['dev-operator']
  },
  compliance: {
    enabled: false, // Disabled for development
    framework: 'SOX',
    auditIntervalDays: 30,
    complianceReportPath: './compliance'
  }
};

// Example 3: HIPAA Compliance Configuration
export const hipaaConfig: SecurityConfig = {
  kms: {
    region: 'us-east-1',
    keyRotationInterval: 90, // More frequent for PHI
    enableKeyRotation: true,
    keyAliases: [
      'hipaa-phi-encryption',
      'hipaa-signing-cert',
      'hipaa-backup-key'
    ],
    multiRegion: true // Required for HIPAA
  },
  hsm: {
    provider: 'cloudhsm',
    clusterId: process.env.HIPAA_HSM_CLUSTER || 'hipaa-cluster-1',
    partitionId: process.env.HIPAA_HSM_PARTITION || 'hipaa-partition',
    username: process.env.HIPAA_HSM_USER || 'hipaa-user',
    password: process.env.HIPAA_HSM_PASS || 'hipaa-password',
    connectionPoolSize: 15,
    enableConnectionPooling: true,
    timeout: 45000,
    retryAttempts: 3
  },
  encryption: {
    algorithm: 'AES-256-GCM',
    keyLength: 256,
    ivLength: 12,
    tagLength: 16,
    iterations: 200000, // Higher iterations for HIPAA
    saltLength: 32
  },
  audit: {
    enabled: true,
    logLevel: 'info',
    destination: 'cloudwatch',
    retentionDays: 2555, // 7 years for HIPAA
    includeSensitiveData: true, // Required for HIPAA audit
    redactKeys: false, // Full audit trail required
    cloudWatchConfig: {
      logGroupName: '/aws/hipaa/audit',
      logStreamName: 'crypto-operations',
      region: 'us-east-1'
    }
  },
  backup: {
    enabled: true,
    schedule: '0 1 * * *', // Daily at 1 AM
    backupLocation: 's3',
    encryptionKeyAlias: 'hipaa-backup-key',
    retentionDays: 2555,
    compressBackup: true
  },
  accessControl: {
    enabled: true,
    adminRoles: ['hipaa-admin', 'security-admin'],
    auditorRoles: ['hipaa-auditor', 'privacy-officer'],
    operatorRoles: ['hipaa-operator', 'security-analyst']
  },
  compliance: {
    enabled: true,
    framework: 'HIPAA',
    auditIntervalDays: 60, // More frequent for HIPAA
    complianceReportPath: '/var/log/hipaa-compliance'
  }
};

// Example 4: GDPR Compliance Configuration
export const gdprConfig: SecurityConfig = {
  kms: {
    region: 'eu-west-1', // EU region for GDPR
    keyRotationInterval: 180,
    enableKeyRotation: true,
    keyAliases: [
      'gdpr-personal-data',
      'gdpr-consent-records',
      'gdpr-backup'
    ],
    multiRegion: true // Cross-region replication
  },
  hsm: {
    provider: 'azure',
    endpoint: 'https://gdpr-hsm.vault.azure.net/',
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
    destination: 'database', // For GDPR data subject access
    databaseConfig: {
      host: process.env.AUDIT_DB_HOST || 'localhost',
      port: 5432,
      database: 'gdpr_audit',
      username: process.env.AUDIT_DB_USER || 'audit_user',
      password: process.env.AUDIT_DB_PASS || 'secure_password'
    },
    retentionDays: 2555, // 7 years for GDPR
    includeSensitiveData: true, // Required for data access requests
    redactKeys: false
  },
  backup: {
    enabled: true,
    schedule: '0 3 * * *',
    backupLocation: 's3',
    encryptionKeyAlias: 'gdpr-backup',
    retentionDays: 2555,
    compressBackup: true
  },
  accessControl: {
    enabled: true,
    adminRoles: ['gdpr-admin', 'data-protection-officer'],
    auditorRoles: ['gdpr-auditor', 'compliance-team'],
    operatorRoles: ['gdpr-operator', 'data-analyst']
  },
  compliance: {
    enabled: true,
    framework: 'GDPR',
    auditIntervalDays: 90,
    complianceReportPath: '/var/log/gdpr-compliance'
  }
};

// Example 5: Multi-Environment Configuration
export const multiEnvConfig = {
  production: productionConfig,
  development: developmentConfig,
  hipaa: hipaaConfig,
  gdpr: gdprConfig
};

// Environment-based configuration loader
export function loadConfig(environment: string): SecurityConfig {
  switch (environment.toLowerCase()) {
    case 'production':
    case 'prod':
      return productionConfig;
    
    case 'development':
    case 'dev':
      return developmentConfig;
    
    case 'hipaa':
      return hipaaConfig;
    
    case 'gdpr':
      return gdprConfig;
    
    default:
      console.warn(`Unknown environment: ${environment}, using development config`);
      return developmentConfig;
  }
}

// Environment variable configuration
export function loadFromEnvironment(): SecurityConfig {
  const env = process.env.NODE_ENV || 'development';
  const config = loadConfig(env);

  // Override with environment variables if present
  if (process.env.AWS_REGION) {
    config.kms.region = process.env.AWS_REGION;
  }

  if (process.env.HSM_PROVIDER) {
    config.hsm.provider = process.env.HSM_PROVIDER as any;
  }

  if (process.env.LOG_LEVEL) {
    config.audit.logLevel = process.env.LOG_LEVEL as any;
  }

  return config;
}

// Validation function for configuration
export function validateConfig(config: SecurityConfig): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Validate KMS configuration
  if (!config.kms.region) {
    errors.push('KMS region is required');
  }

  if (config.kms.keyRotationInterval < 1) {
    errors.push('KMS key rotation interval must be at least 1 day');
  }

  // Validate HSM configuration
  if (config.hsm.provider !== 'softHSM' && !config.hsm.clusterId) {
    errors.push('HSM cluster ID is required for production HSM providers');
  }

  // Validate encryption configuration
  if (config.encryption.keyLength !== 128 && config.encryption.keyLength !== 256) {
    errors.push('Encryption key length must be 128 or 256 bits');
  }

  // Validate audit configuration
  if (config.audit.retentionDays < 1) {
    errors.push('Audit retention days must be at least 1');
  }

  // Validate backup configuration
  if (config.backup.retentionDays < 1) {
    errors.push('Backup retention days must be at least 1');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

// Example configuration for testing
export const testConfig: SecurityConfig = {
  kms: {
    region: 'us-east-1',
    keyRotationInterval: 30,
    enableKeyRotation: false, // Disabled for tests
    keyAliases: ['test-key'],
    multiRegion: false
  },
  hsm: {
    provider: 'softHSM',
    connectionPoolSize: 1,
    enableConnectionPooling: false,
    timeout: 5000,
    retryAttempts: 1
  },
  encryption: {
    algorithm: 'AES-256-GCM',
    keyLength: 256,
    ivLength: 12,
    tagLength: 16,
    iterations: 1000, // Reduced for tests
    saltLength: 16
  },
  audit: {
    enabled: true,
    logLevel: 'error', // Minimal logging for tests
    destination: 'console',
    retentionDays: 1,
    includeSensitiveData: false,
    redactKeys: true
  },
  backup: {
    enabled: false, // Disabled for tests
    schedule: '0 0 * * *',
    backupLocation: 'local',
    retentionDays: 1,
    compressBackup: false
  },
  accessControl: {
    enabled: false, // Disabled for tests
    adminRoles: ['test-admin'],
    auditorRoles: ['test-auditor'],
    operatorRoles: ['test-operator']
  },
  compliance: {
    enabled: false, // Disabled for tests
    framework: 'SOX',
    auditIntervalDays: 30,
    complianceReportPath: './test-compliance'
  }
};
