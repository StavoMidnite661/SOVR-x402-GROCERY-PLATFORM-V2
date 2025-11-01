# KMS/HSM Integration System

A comprehensive security infrastructure with KMS (Key Management Service) and HSM (Hardware Security Module) integration for enterprise-grade cryptographic operations.

## Features

### 🔐 Core Security Components

- **AWS KMS Integration**: Full support for AWS Key Management Service with automatic key rotation, lifecycle management, and envelope encryption
- **HSM Integration**: Support for CloudHSM and Azure HSM for hardware-backed key storage
- **Key Derivation**: PBKDF2, scrypt, and HKDF key derivation utilities
- **Cryptographic Services**: High-level encryption, decryption, signing, and verification operations
- **Envelope Encryption**: Secure key wrapping for large data encryption
- **Backup & Recovery**: Automated backup and restore procedures with integrity verification
- **Audit Logging**: Comprehensive audit trails for compliance (PCI-DSS, SOX, GDPR, HIPAA, FIPS)

### 🛡️ Security Features

- Hardware Security Module (HSM) integration for maximum security
- Automatic key rotation with configurable intervals
- Envelope encryption for large data sets
- Secure key backup and recovery procedures
- Access control with role-based policies
- Real-time audit logging and compliance reporting
- Cryptographic integrity verification
- Multi-region key replication support

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Unified Security Service                 │
│                  (Main Integration Point)                   │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │ AWS KMS     │  │ HSM Service │  │ Key Management      │  │
│  │ Service     │  │ (CloudHSM/  │  │ Services            │  │
│  │             │  │  Azure)     │  │                     │  │
│  └─────────────┘  └─────────────┘  └─────────────────────┘  │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │ Crypto      │  │ Backup &    │  │ Audit Logging       │  │
│  │ Services    │  │ Recovery    │  │ Service             │  │
│  │             │  │ Service     │  │                     │  │
│  └─────────────┘  └─────────────┘  └─────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

## Installation

```bash
npm install @types/node winston joi uuid crypto-js dotenv luxon
npm install @aws-sdk/client-kms @aws-sdk/lib-dynamodb
```

## Quick Start

```typescript
import { UnifiedSecurityService } from './src/index';
import { defaultConfig } from './types/config';

// Initialize the security service
const securityService = new UnifiedSecurityService(defaultConfig);
await securityService.initialize();

// Encrypt data with KMS
const encrypted = await securityService.encryptWithKMS({
  plaintext: Buffer.from('Sensitive data'),
  keyAlias: 'app-encryption-key',
  encryptionContext: { application: 'my-app' }
}, 'user123');

// Decrypt envelope encryption
const envelopeData = await securityService.generateEnvelopeEncryption(
  Buffer.from('Large data to encrypt'),
  'envelope-key',
  'user123'
);

const decrypted = await securityService.decryptEnvelopeEncryption(envelopeData, 'user123');

// Sign data with KMS
const signature = await securityService.signWithKMS({
  message: Buffer.from('Message to sign'),
  keyAlias: 'app-signing-key',
  signingAlgorithm: 'RSASSA_PSS_SHA256'
}, 'user123');

// Verify signature
const isValid = await securityService.verifyWithKMS({
  message: Buffer.from('Message to sign'),
  signature: signature.signature,
  keyId: signature.keyId,
  signingAlgorithm: 'RSASSA_PSS_SHA256'
}, 'user123');

await securityService.shutdown();
```

## API Reference

### UnifiedSecurityService

The main service that coordinates all KMS/HSM operations.

#### Initialization

```typescript
await securityService.initialize();
```

#### KMS Operations

##### createKMSKey(description, alias?, userId?)
Creates a new KMS key.

```typescript
const keyMetadata = await securityService.createKMSKey(
  'Application encryption key',
  'app-encryption-key',
  'user123'
);
```

##### encryptWithKMS(request, userId)
Encrypts data using KMS.

```typescript
const encrypted = await securityService.encryptWithKMS({
  plaintext: Buffer.from('Data to encrypt'),
  keyAlias: 'app-encryption-key',
  encryptionContext: { application: 'my-app' }
}, 'user123');
```

##### decryptWithKMS(request, userId)
Decrypts data using KMS.

```typescript
const decrypted = await securityService.decryptWithKMS({
  encryptedDataKey: encrypted.encryptedDataKey,
  context: { application: 'my-app' }
}, 'user123');
```

##### signWithKMS(request, userId)
Signs data using KMS.

```typescript
const signature = await securityService.signWithKMS({
  message: Buffer.from('Message to sign'),
  keyAlias: 'app-signing-key',
  signingAlgorithm: 'RSASSA_PSS_SHA256'
}, 'user123');
```

##### verifyWithKMS(request, userId)
Verifies a signature using KMS.

```typescript
const isValid = await securityService.verifyWithKMS({
  message: Buffer.from('Message to sign'),
  signature: signature.signature,
  keyId: signature.keyId,
  signingAlgorithm: 'RSASSA_PSS_SHA256'
}, 'user123');
```

#### HSM Operations

##### encryptWithHSM(data, keyId, algorithm?, userId)
Encrypts data using HSM.

```typescript
const encrypted = await securityService.encryptWithHSM(
  Buffer.from('Data to encrypt'),
  'hsm-key-1',
  'AES-256-GCM',
  'user123'
);
```

##### decryptWithHSM(ciphertext, keyId, algorithm?, userId)
Decrypts data using HSM.

```typescript
const decrypted = await securityService.decryptWithHSM(
  encrypted,
  'hsm-key-1',
  'AES-256-GCM',
  'user123'
);
```

##### signWithHSM(data, keyId, algorithm?, userId)
Signs data using HSM.

```typescript
const signature = await securityService.signWithHSM(
  Buffer.from('Message to sign'),
  'hsm-key-1',
  'RSA-SHA256',
  'user123'
);
```

##### verifyWithHSM(data, signature, keyId, algorithm?, userId)
Verifies signature using HSM.

```typescript
const isValid = await securityService.verifyWithHSM(
  Buffer.from('Message to sign'),
  signature,
  'hsm-key-1',
  'RSA-SHA256',
  'user123'
);
```

#### Envelope Encryption

##### generateEnvelopeEncryption(plaintext, keyAlias?, userId)
Generates envelope encryption for large data.

```typescript
const envelopeData = await securityService.generateEnvelopeEncryption(
  Buffer.from('Large data to encrypt'),
  'envelope-key',
  'user123'
);
```

##### decryptEnvelopeEncryption(data, userId)
Decrypts envelope encryption.

```typescript
const decrypted = await securityService.decryptEnvelopeEncryption(
  envelopeData,
  'user123'
);
```

#### Key Management

##### rotateDueKeys(userId?)
Rotates keys that are due for rotation.

```typescript
const results = await securityService.rotateDueKeys('admin');
console.log('Rotated keys:', results.length);
```

#### Backup & Recovery

##### createBackup(keyIds, userId?)
Creates a full backup of specified keys.

```typescript
const backupId = await securityService.createBackup(
  ['key1', 'key2', 'key3'],
  'admin'
);
```

##### restoreFromBackup(backupId, keyIds?, userId?)
Restores keys from backup.

```typescript
const recoveryId = await securityService.restoreFromBackup(
  backupId,
  ['key1'], // Optional: restore specific keys
  'admin'
);
```

##### listBackups()
Lists all available backups.

```typescript
const backups = securityService.listBackups();
console.log('Available backups:', backups.length);
```

#### Compliance & Auditing

##### generateComplianceReport(framework, startDate, endDate)
Generates compliance reports for various frameworks.

```typescript
const pciReport = securityService.generateComplianceReport(
  'PCI-DSS',
  new Date('2024-01-01'),
  new Date('2024-12-31')
);

console.log('Compliance Score:', pciReport.summary.score);
```

##### queryAuditLogs(query)
Queries audit logs with filters.

```typescript
const userLogs = securityService.queryAuditLogs({
  userId: 'user123',
  operation: 'encrypt',
  result: 'success',
  limit: 10
});
```

##### getAuditStatistics(startDate?, endDate?)
Gets audit statistics.

```typescript
const stats = securityService.getAuditStatistics(
  new Date('2024-01-01'),
  new Date('2024-12-31')
);

console.log('Total Operations:', stats.totalOperations);
```

#### Health Check

##### performHealthCheck()
Performs health check on all services.

```typescript
const health = await securityService.performHealthCheck();
console.log('Overall health:', health.overall);
```

## Configuration

### SecurityConfig

The system uses a comprehensive configuration object:

```typescript
interface SecurityConfig {
  kms: KMSConfig;           // AWS KMS settings
  hsm: HSMConfig;           // HSM provider settings
  encryption: EncryptionConfig; // Encryption algorithm settings
  audit: AuditConfig;       // Audit logging configuration
  backup: BackupConfig;     // Backup settings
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
```

### Example Configuration

```typescript
const config: SecurityConfig = {
  kms: {
    region: 'us-east-1',
    keyRotationInterval: 365,
    enableKeyRotation: true,
    keyAliases: ['app-primary-key', 'app-secondary-key'],
    multiRegion: true
  },
  hsm: {
    provider: 'cloudhsm',
    clusterId: 'cluster-123',
    partitionId: 'partition-1',
    username: 'crypto-user',
    password: 'secure-password',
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
```

## AWS KMS Features

### Key Management
- Create and manage KMS keys
- Automatic key rotation
- Key lifecycle management
- Multi-region key replication
- Key policy management
- Tag-based organization

### Cryptographic Operations
- Symmetric and asymmetric encryption
- Digital signing and verification
- Key derivation functions
- Random number generation
- Envelope encryption

### Security Features
- Automatic key rotation
- Key usage tracking
- Grant-based access control
- CloudTrail integration
- IAM policy support

## HSM Integration

### Supported Providers
- **AWS CloudHSM**: Hardware security modules in AWS cloud
- **Azure HSM**: Azure managed HSM service
- **SoftHSM**: Software-based HSM for development

### Operations
- Key generation
- Encryption/Decryption
- Digital signing
- Signature verification
- Key storage and retrieval

### Security Benefits
- Hardware-backed key storage
- FIPS 140-2 compliance
- Tamper-resistant key storage
- Certified cryptographic operations

## Compliance Support

### Supported Frameworks
- **PCI-DSS**: Payment Card Industry Data Security Standard
- **SOX**: Sarbanes-Oxley Act
- **GDPR**: General Data Protection Regulation
- **HIPAA**: Health Insurance Portability and Accountability Act
- **FIPS**: Federal Information Processing Standards

### Compliance Features
- Automated compliance checks
- Audit trail generation
- Compliance reporting
- Violation detection
- Remediation guidance

## Security Best Practices

### Key Management
1. **Regular Rotation**: Rotate keys based on time and usage
2. **Principle of Least Privilege**: Grant minimum necessary permissions
3. **Key Segmentation**: Use separate keys for different purposes
4. **Secure Storage**: Store keys in HSM when possible
5. **Backup Strategy**: Maintain secure, encrypted backups

### Access Control
1. **Role-Based Access**: Implement RBAC for key operations
2. **MFA Requirements**: Require multi-factor authentication
3. **Session Management**: Implement secure session handling
4. **Audit Logging**: Log all key access and operations
5. **Regular Reviews**: Review access permissions regularly

### Operational Security
1. **Network Security**: Use secure network connections
2. **Environment Isolation**: Separate development and production
3. **Monitoring**: Implement comprehensive monitoring
4. **Incident Response**: Have procedures for security incidents
5. **Training**: Regular security training for staff

## Error Handling

The system provides comprehensive error handling with:

- **Typed Errors**: Specific error types for different failure modes
- **Detailed Messages**: Clear error messages for troubleshooting
- **Audit Logging**: All errors are logged for audit purposes
- **Recovery Procedures**: Built-in recovery mechanisms
- **Graceful Degradation**: System continues operating when possible

Example error handling:

```typescript
try {
  await securityService.encryptWithKMS(request, userId);
} catch (error) {
  if (error instanceof KeyNotFoundError) {
    // Handle missing key
  } else if (error instanceof PermissionDeniedError) {
    // Handle access denied
  } else {
    // Handle other errors
  }
}
```

## Monitoring and Alerts

### Health Checks
```typescript
const health = await securityService.performHealthCheck();
console.log('KMS:', health.kms);
console.log('HSM:', health.hsm);
console.log('Backup:', health.backup);
```

### Audit Statistics
```typescript
const stats = securityService.getAuditStatistics();
console.log('Total Operations:', stats.totalOperations);
console.log('Failed Operations:', stats.failedOperations);
console.log('Top Error Messages:', stats.topErrorMessages);
```

### Compliance Reporting
```typescript
const report = securityService.generateComplianceReport('PCI-DSS', startDate, endDate);
console.log('Compliance Score:', report.summary.score);
console.log('Failed Checks:', report.summary.failed);
```

## Performance Considerations

### Optimization Tips
1. **Connection Pooling**: Use HSM connection pooling
2. **Batch Operations**: Batch multiple operations when possible
3. **Caching**: Cache frequently accessed keys
4. **Async Operations**: Use async/await for non-blocking operations
5. **Rate Limiting**: Implement rate limiting for API calls

### Scalability
- Horizontal scaling support
- Load balancing across HSM clusters
- Multi-region deployment
- Automatic failover

## Troubleshooting

### Common Issues

#### KMS Connection Issues
```typescript
// Check KMS connectivity
const health = await securityService.performHealthCheck();
if (!health.kms) {
  console.error('KMS connection failed');
  // Check AWS credentials and permissions
}
```

#### HSM Connection Issues
```typescript
// Verify HSM connection
if (securityService.hsm && !securityService.hsm.isConnected()) {
  await securityService.hsm.connect();
}
```

#### Key Rotation Failures
```typescript
// Check rotation status
const dueKeys = securityService.keyLifecycle.listKeysDueForRotation();
console.log('Keys due for rotation:', dueKeys.length);

// Perform rotation
const results = await securityService.rotateDueKeys('admin');
console.log('Rotation results:', results);
```

## Testing

### Unit Tests
```bash
npm test
```

### Integration Tests
```bash
npm run test:integration
```

### Example Test Cases
```typescript
describe('KMS Operations', () => {
  test('should encrypt and decrypt data', async () => {
    const encrypted = await securityService.encryptWithKMS(request, 'user1');
    const decrypted = await securityService.decryptWithKMS(encrypted, 'user1');
    expect(decrypted).toEqual(originalData);
  });
});
```

## Deployment

### Environment Variables
```bash
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key
HSM_CLUSTER_ID=cluster-123
HSM_PARTITION_ID=partition-1
```

### Production Deployment
1. Set up AWS credentials with appropriate permissions
2. Configure HSM cluster and credentials
3. Set up monitoring and alerting
4. Configure backup storage
5. Set up audit logging destination
6. Deploy with proper security groups

## License

MIT

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make changes with tests
4. Submit a pull request

## Support

For issues and questions:
- Create an issue on GitHub
- Contact the security team
- Review the documentation
