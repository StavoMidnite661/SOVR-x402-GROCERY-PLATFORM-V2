# End-to-End Encryption and Data Protection System

A comprehensive security framework providing enterprise-grade encryption, data protection, and regulatory compliance for modern applications.

## 🔐 Features

### Core Security Components
- **AES-256-GCM Encryption** - Military-grade encryption for data at rest
- **TLS 1.3** - Secure transport layer for data in transit
- **Field-Level Encryption** - Selective encryption of sensitive fields
- **Data Tokenization** - Replace sensitive data with non-sensitive tokens
- **Database Column Encryption** - Transparent encryption at database level

### Advanced Security Patterns
- **Secure Key Exchange** - ECDH, RSA, and hybrid key exchange protocols
- **Zero-Knowledge Architecture** - Prove knowledge without revealing data
- **Data Masking & Anonymization** - GDPR/CCPA compliant data protection
- **Privacy Impact Assessments** - Automated compliance evaluation

### Compliance & Audit
- **GDPR Compliance** - Full European data protection regulation support
- **CCPA Compliance** - California Consumer Privacy Act compliance
- **HIPAA Ready** - Healthcare data protection capabilities
- **Comprehensive Audit Trail** - Complete security event logging

## 🚀 Quick Start

### Installation

```bash
npm install @security/encryption
# or
yarn add @security/encryption
```

### Basic Usage

```typescript
import { createSecurityFramework } from '@security/encryption';

// Initialize the security framework
const securityFramework = createSecurityFramework('your-secure-master-key');

// Encrypt sensitive data
const encryptedData = await securityFramework.encryptData(
  '4532-1234-5678-9012',
  'financial_data',
  'payment_processing'
);

// Decrypt when needed
const decryptedData = await securityFramework.decryptData(encryptedData);

// Tokenize for safe storage
const tokenized = await securityFramework.tokenizeData(
  'john.doe@example.com',
  'email'
);

// Detokenize when needed
const originalEmail = await securityFramework.detokenizeData(tokenized.token);
```

## 📋 Core Components

### 1. AES-256-GCM Encryption

Military-grade encryption for data at rest with authentication.

```typescript
import { AES256GCM } from '@security/encryption/core/aes-encryption';

const aes256 = new AES256GCM(masterKey);

// Encrypt with automatic authentication
const encrypted = aes256.encrypt('sensitive data');
const decrypted = aes256.decrypt(encrypted);

// Encrypt with additional authenticated data
const encryptedWithAAD = aes256.encrypt('data', 'user_context');
```

**Features:**
- Authenticated encryption (AEAD)
- Additional authenticated data (AAD) support
- Perfect forward secrecy
- Tampering detection
- Key derivation from master key

### 2. Field-Level Encryption

Automatically encrypt and decrypt specific fields in objects and database records.

```typescript
import { EncryptedColumn, EncryptedEntity } from '@security/encryption/decorators/field-encryption.decorator';

@EncryptedEntity({
  context: 'user_data',
  applyTransformations: true,
  trackAudit: true
})
class User {
  @EncryptedColumn({ 
    dataType: 'string',
    encryptionType: 'email',
    searchable: false 
  })
  email: string;

  @EncryptedColumn({ 
    dataType: 'string',
    encryptionType: 'ssn',
    searchable: true,
    transformer: 'hash'
  })
  ssn: string;
}
```

**Field Encryption Decorators:**
- `@EncryptedColumn` - Mark fields for encryption
- `@MaskedField` - Apply data masking
- `@PersonalInfo` - Mark as PII
- `@FinancialData` - Mark as financial data
- `@HealthData` - Mark as health information
- `@AuthenticationData` - Mark as authentication data

### 3. Data Tokenization

Replace sensitive data with non-sensitive tokens for safe storage and processing.

```typescript
import { getTokenizationService } from '@security/encryption/tokens/tokenization.service';

const tokenizationService = getTokenizationService(masterKey);

// Tokenize sensitive data
const tokenized = await tokenizationService.tokenize(
  '123-45-6789',
  'ssn',
  {
    format: 'base32',
    description: 'Social Security Number',
    allowedOperations: ['read', 'verify'],
    expiration: new Date('2025-12-31')
  }
);

// Detokenize when needed
const originalData = await tokenizationService.detokenize(
  tokenized.token,
  'verify'
);

// Batch tokenization
const tokens = await tokenizationService.batchTokenize(
  creditCardNumbers,
  'credit_card'
);
```

**Token Types Supported:**
- Credit Card Numbers
- Social Security Numbers
- Email Addresses
- Phone Numbers
- Generic References

### 4. Data Masking and Anonymization

Protect data while maintaining utility for analytics and research.

```typescript
import { createDataMaskingService } from '@security/encryption/masking/data-masking.service';

const maskingService = createDataMaskingService();

// Mask sensitive data
const maskedEmail = maskingService.maskData(
  'john.doe@example.com',
  {
    name: 'email',
    type: 'format_preserving',
    apply: (value: string) => value.replace(/^(.{2}).*@/, '$1***@')
  }
);

// Anonymize for GDPR compliance
const anonymizedUser = await maskingService.anonymizeData(
  userData,
  'strong',
  'gdpr'
);

// Apply k-anonymity
const kAnonymousDataset = maskingService.applyKAnonymity(
  dataset,
  ['age', 'zipcode', 'gender'],
  5
);
```

**Privacy Protection Techniques:**
- Data masking (email, phone, SSN, credit card)
- K-anonymity
- L-diversity
- T-closeness
- Differential privacy
- Synthetic data generation

### 5. Zero-Knowledge Architecture

Prove knowledge or computation without revealing the underlying data.

```typescript
import { createZeroKnowledgeArchitecture } from '@security/encryption/architecture/zero-knowledge';

const zkArchitecture = createZeroKnowledgeArchitecture(masterKey);

// Create range proof
const rangeProof = await zkArchitecture.createRangeProof(
  25,  // value to prove
  0,   // minimum
  100, // maximum
  witness
);

// Verify proof
const verification = await zkArchitecture.verifyZKProof(rangeProof);
console.log('Proof valid:', verification.valid);

// Set membership proof
const membershipProof = await zkArchitecture.createSetMembershipProof(
  'user_123',
  ['user_123', 'user_456', 'user_789'],
  witness
);

// Private computation
const result = await zkArchitecture.privateComputation(
  dataset,
  {
    type: 'sum',
    encodingScheme: 'paillier'
  },
  witness
);
```

**Zero-Knowledge Capabilities:**
- Range proofs
- Set membership proofs
- Private computation
- Verifiable computation
- Homomorphic encryption support

### 6. Secure Key Exchange

Implement modern cryptographic key exchange protocols.

```typescript
import { SecureKeyExchange } from '@security/encryption/exchange/key-exchange';

// ECDH key exchange
const ecdhSession = await SecureKeyExchange.initiateECDHExchange('peer_id');

// RSA key exchange
const rsaSession = await SecureKeyExchange.initiateRSAExchange('peer_id');

// Hybrid key exchange
const hybridSession = await SecureKeyExchange.performHybridExchange('peer_id', {
  ecdh: { curve: 'secp256k1' },
  rsa: { modulusLength: 2048 },
  symmetricKeySize: 32
});

// Validate exchange security
const validation = await SecureKeyExchange.validateExchangeSecurity(sessionId);
console.log('Security score:', validation.securityScore);
```

**Key Exchange Methods:**
- ECDH (Elliptic Curve Diffie-Hellman)
- RSA key transport
- Hybrid ECDH+RSA
- Perfect forward secrecy
- Quantum-resistant options

### 7. Database Column Encryption

Transparent encryption at the database level.

```typescript
import { createDatabaseEncryptionManager } from '@security/encryption/database/column-encryption';

const dbEncryption = createDatabaseEncryptionManager(masterKey, dataSource);

// Encrypt existing data
const result = await dbEncryption.encryptExistingData(
  'users',
  ['email', 'ssn'],
  UserEntity
);

// Create encrypted indexes
await dbEncryption.createEncryptedIndexes('users', [
  {
    column: 'email',
    searchStrategy: 'hash'
  }
]);

// Execute secure queries
const secureQuery = {
  tableName: 'users',
  conditions: [{ column: 'email', operator: '=', value: 'user@example.com' }],
  encryptedColumns: ['email']
};

const results = await dbEncryption.executeSecureQuery(secureQuery, UserEntity);
```

### 8. GDPR/CCPA Compliance Framework

Comprehensive regulatory compliance support.

```typescript
import { createGDPRCCPAComplianceFramework } from '@security/encryption/compliance/gdpr-ccpa';

const compliance = createGDPRCCPAComplianceFramework();

// Manage consent
const consent = await compliance.manageConsent('user_id', {
  type: 'explicit',
  purpose: 'marketing',
  legalBasis: 'consent',
  dataCategories: ['email', 'name'],
  processingActivities: ['email_marketing'],
  framework: 'GDPR'
});

// Handle data subject access request
const dsar = await compliance.handleAccessRequest('user_id', {
  scope: 'full',
  format: 'json',
  dataCategories: ['personal_info', 'financial_data']
});

// Handle data rectification
const rectification = await compliance.handleRectificationRequest('user_id', {
  corrections: {
    email: 'newemail@example.com'
  },
  reason: 'user_request'
});

// Handle right to be forgotten
const erasure = await compliance.handleErasureRequest('user_id', {
  scope: 'full',
  reason: 'user_request',
  dataCategories: ['personal_info']
});

// Perform privacy impact assessment
const pia = await compliance.performPrivacyImpactAssessment({
  id: 'activity_001',
  purpose: 'fraud_detection',
  legalBasis: 'legitimate_interest',
  dataCategories: ['financial_data'],
  retention: '2_years'
});

// Handle data breach notification
const breach = await compliance.handleDataBreach({
  discoveredAt: new Date(),
  affectedRecords: 1000,
  dataCategories: ['email', 'name'],
  breachType: 'confidentiality',
  cause: 'unauthorized_access',
  impactAssessment: 'high'
});
```

## 🎯 Security Framework Integration

The `SecurityFramework` class orchestrates all components:

```typescript
import { createSecurityFramework } from '@security/encryption';

const securityFramework = createSecurityFramework(masterKey, {
  encryption: {
    algorithm: 'AES-256-GCM',
    keyDerivation: 'PBKDF2',
    iterations: 100000,
    enableFieldLevel: true,
    enableColumnLevel: true
  },
  tls: {
    strictCertificateValidation: true,
    requireClientCertificate: false,
    enablePerfectForwardSecrecy: true
  },
  compliance: {
    enableGranularConsent: true,
    defaultRetentionPeriod: 730
  }
});

// All operations available through single interface
const encrypted = await securityFramework.encryptData(data, 'personal_info');
const tokenized = await securityFramework.tokenizeData(email, 'email');
const masked = await securityFramework.maskData(data, strategy);
const anonymized = await securityFramework.anonymizeData(data, 'strong', 'gdpr');
const zkProof = await securityFramework.createZKProof(witness, statement, circuit);
const keyExchange = await securityFramework.performKeyExchange('peer', 'HYBRID');
const dsar = await securityFramework.handleDataSubjectRequest('user', 'access', details);

// Get security status
const status = await securityFramework.getSecurityStatus();
const audit = await securityFramework.performSecurityAudit();
```

## 🔒 Security Best Practices

### 1. Master Key Management
- Use strong, unique master keys for each environment
- Store keys in secure key management systems (HSM, AWS KMS, Azure Key Vault)
- Never hardcode keys in source code
- Rotate keys regularly

### 2. Data Classification
- Classify all data by sensitivity level
- Apply appropriate encryption based on classification
- Use the most restrictive classification possible

### 3. Key Derivation
- Use PBKDF2 with high iteration counts (100,000+)
- Implement key stretching for passwords
- Use unique salts for each encryption operation

### 4. Transport Security
- Always use TLS 1.3 or higher
- Enable perfect forward secrecy
- Validate certificates strictly
- Implement certificate pinning for critical connections

### 5. Access Control
- Implement principle of least privilege
- Use multi-factor authentication
- Audit all access to sensitive data
- Implement session timeout

### 6. Compliance Monitoring
- Regular privacy impact assessments
- Automated compliance scanning
- Comprehensive audit logging
- Incident response procedures

## 📊 Performance Considerations

### Encryption Performance
- AES-256-GCM encryption: ~100MB/s on modern hardware
- Field-level encryption adds minimal overhead
- Bulk operations supported for large datasets

### Memory Usage
- Lazy loading of encryption keys
- Streaming encryption for large files
- Memory pooling for repeated operations

### Database Impact
- Transparent encryption via TypeORM transformers
- Encrypted indexes for searchable fields
- Minimal query performance impact

## 🧪 Testing

The system includes comprehensive test coverage:

```bash
# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Run specific test suites
npm test -- --grep "AES encryption"
npm test -- --grep "Tokenization"
npm test -- --grep "GDPR compliance"
```

## 🔧 Configuration

### Environment Variables
```bash
# Master key (required)
SECURITY_MASTER_KEY=your-secure-master-key

# TLS Configuration
TLS_CERT_PATH=/path/to/certificate.pem
TLS_KEY_PATH=/path/to/private.key
TLS_CA_PATH=/path/to/ca-certificate.pem

# Database Encryption
DB_ENCRYPTION_ENABLED=true
DB_ENCRYPTION_KEY=your-db-encryption-key

# Compliance Settings
COMPLIANCE_FRAMEWORK=gdpr
DEFAULT_RETENTION_PERIOD=730
AUTO_CLEANUP_EXPIRED_DATA=true
```

### Configuration File
```typescript
{
  "encryption": {
    "algorithm": "AES-256-GCM",
    "keyDerivation": "PBKDF2",
    "iterations": 100000,
    "enableFieldLevel": true,
    "enableColumnLevel": true
  },
  "tls": {
    "minVersion": "TLSv1.3",
    "ciphers": [
      "TLS_AES_256_GCM_SHA384",
      "TLS_CHACHA20_POLY1305_SHA256",
      "TLS_AES_128_GCM_SHA256"
    ],
    "strictCertificateValidation": true,
    "enablePerfectForwardSecrecy": true
  },
  "compliance": {
    "framework": "gdpr",
    "enableGranularConsent": true,
    "defaultRetentionPeriod": 730,
    "autoCleanupExpiredData": true
  }
}
```

## 📚 Documentation

### API Reference
- [Core Encryption API](./docs/api/encryption.md)
- [Field-Level Encryption](./docs/api/field-encryption.md)
- [Tokenization Service](./docs/api/tokenization.md)
- [Data Masking](./docs/api/masking.md)
- [Zero-Knowledge](./docs/api/zero-knowledge.md)
- [Compliance Framework](./docs/api/compliance.md)

### Architecture Guides
- [Security Architecture](./docs/architecture/security.md)
- [Data Protection Strategy](./docs/architecture/data-protection.md)
- [Compliance Implementation](./docs/architecture/compliance.md)
- [Performance Optimization](./docs/architecture/performance.md)

## 🛡️ Security Auditing

The system provides comprehensive security auditing:

```typescript
// Get security status
const status = await securityFramework.getSecurityStatus();

// Perform security audit
const audit = await securityFramework.performSecurityAudit();

// Monitor compliance
const compliance = await securityFramework.monitorProcessingCompliance('activity_001');

// Validate encryption integrity
const integrity = await databaseEncryption.validateEncryptionIntegrity('users', 100);
```

## 🤝 Contributing

We welcome contributions! Please see our [Contributing Guide](./CONTRIBUTING.md) for details.

### Development Setup
```bash
git clone <repository>
cd security/encryption
npm install
npm run build
npm test
```

### Code Standards
- TypeScript strict mode
- ESLint + Prettier formatting
- Comprehensive test coverage (>80%)
- Security-first development practices

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](./LICENSE) file for details.

## ⚠️ Security Notice

This is a security-critical library. Please:

1. **Review the code** before using in production
2. **Conduct security audits** of your implementation
3. **Use in accordance** with applicable laws and regulations
4. **Keep dependencies updated** for security patches
5. **Implement monitoring** for security events

## 🆘 Support

- **Security Issues**: security@example.com
- **General Support**: support@example.com
- **Documentation**: https://docs.example.com
- **Community**: https://community.example.com

## 🗺️ Roadmap

### Version 2.0
- [ ] Quantum-resistant algorithms
- [ ] Hardware security module (HSM) integration
- [ ] Advanced homomorphic encryption
- [ ] Blockchain-based audit trails
- [ ] Machine learning privacy protection

### Version 2.1
- [ ] Federated learning support
- [ ] Advanced differential privacy
- [ ] Secure multi-party computation
- [ ] Post-quantum cryptography
- [ ] Enhanced compliance reporting

---

Built with ❤️ for data security and privacy protection.