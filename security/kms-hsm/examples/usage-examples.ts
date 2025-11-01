import { UnifiedSecurityService } from '../src/index';
import { defaultConfig } from '../types/config';

// Example 1: Basic KMS encryption/decryption
async function basicKMSExample() {
  const securityService = new UnifiedSecurityService(defaultConfig);
  
  try {
    await securityService.initialize();
    console.log('Security service initialized successfully');

    // Create a KMS key
    const keyMetadata = await securityService.createKMSKey(
      'Application encryption key',
      'app-encryption-key',
      'user123'
    );
    console.log('Created KMS key:', keyMetadata.alias);

    // Encrypt data
    const plaintext = Buffer.from('This is sensitive data that needs to be encrypted');
    const encryptionRequest = {
      plaintext,
      encryptionContext: { 
        application: 'example-app', 
        dataType: 'user-data' 
      },
      keyAlias: keyMetadata.alias
    };

    const encrypted = await securityService.encryptWithKMS(
      encryptionRequest, 
      'user123'
    );
    console.log('Data encrypted successfully');
    console.log('Encrypted key ID:', encrypted.keyId);

    // For decryption, you would use the envelope encryption pattern
    const envelopeData = await securityService.generateEnvelopeEncryption(
      plaintext,
      keyMetadata.alias,
      'user123'
    );
    console.log('Envelope encryption created');

    // Decrypt envelope encryption
    const decrypted = await securityService.decryptEnvelopeEncryption(
      envelopeData,
      'user123'
    );
    console.log('Data decrypted successfully');
    console.log('Decrypted data:', decrypted.toString('utf8'));

  } catch (error) {
    console.error('Basic KMS example failed:', error);
  } finally {
    await securityService.shutdown();
  }
}

// Example 2: HSM encryption/decryption
async function hsmExample() {
  const config = {
    ...defaultConfig,
    hsm: {
      provider: 'cloudhsm' as const,
      clusterId: 'cluster-123',
      partitionId: 'partition-1',
      username: 'crypto-user',
      password: 'secure-password',
      connectionPoolSize: 10,
      enableConnectionPooling: true,
      timeout: 30000,
      retryAttempts: 3
    }
  };

  const securityService = new UnifiedSecurityService(config);
  
  try {
    await securityService.initialize();
    console.log('HSM-enabled security service initialized');

    // Generate random data
    const data = Buffer.from('This data will be encrypted using HSM');
    
    // Encrypt with HSM (assuming a key exists)
    const encrypted = await securityService.encryptWithHSM(
      data,
      'hsm-key-1',
      'AES-256-GCM',
      'user123'
    );
    console.log('Data encrypted with HSM');

    // Decrypt with HSM
    const decrypted = await securityService.decryptWithHSM(
      encrypted,
      'hsm-key-1',
      'AES-256-GCM',
      'user123'
    );
    console.log('Data decrypted with HSM');
    console.log('Decrypted data:', decrypted.toString('utf8'));

  } catch (error) {
    console.error('HSM example failed:', error);
  } finally {
    await securityService.shutdown();
  }
}

// Example 3: Digital signing and verification
async function signingExample() {
  const securityService = new UnifiedSecurityService(defaultConfig);
  
  try {
    await securityService.initialize();

    // Create a signing key
    const signingKey = await securityService.createKMSKey(
      'Application signing key',
      'app-signing-key',
      'user123'
    );
    console.log('Created signing key:', signingKey.alias);

    // Sign data
    const message = Buffer.from('This message will be digitally signed');
    const signRequest = {
      message,
      keyAlias: signingKey.alias,
      signingAlgorithm: 'RSASSA_PSS_SHA256'
    };

    const signature = await securityService.signWithKMS(signRequest, 'user123');
    console.log('Data signed successfully');
    console.log('Signature:', signature.signature.toString('hex'));

    // Verify signature
    const verifyRequest = {
      message,
      signature: signature.signature,
      keyId: signingKey.keyId,
      signingAlgorithm: 'RSASSA_PSS_SHA256'
    };

    const isValid = await securityService.verifyWithKMS(verifyRequest, 'user123');
    console.log('Signature verification result:', isValid.valid);

  } catch (error) {
    console.error('Signing example failed:', error);
  } finally {
    await securityService.shutdown();
  }
}

// Example 4: Key rotation
async function keyRotationExample() {
  const securityService = new UnifiedSecurityService(defaultConfig);
  
  try {
    await securityService.initialize();

    // Create multiple keys
    const key1 = await securityService.createKMSKey('Primary key', 'primary-key', 'admin');
    const key2 = await securityService.createKMSKey('Secondary key', 'secondary-key', 'admin');
    console.log('Created keys for rotation test');

    // Perform rotation
    const rotationResults = await securityService.rotateDueKeys('admin');
    console.log('Rotation results:', rotationResults);

    // List backups
    const backups = securityService.listBackups();
    console.log('Available backups:', backups.length);

  } catch (error) {
    console.error('Key rotation example failed:', error);
  } finally {
    await securityService.shutdown();
  }
}

// Example 5: Backup and recovery
async function backupRecoveryExample() {
  const securityService = new UnifiedSecurityService(defaultConfig);
  
  try {
    await securityService.initialize();

    // Create some keys
    const keys = await Promise.all([
      securityService.createKMSKey('Backup test key 1', 'backup-key-1'),
      securityService.createKMSKey('Backup test key 2', 'backup-key-2'),
      securityService.createKMSKey('Backup test key 3', 'backup-key-3')
    ]);

    const keyIds = keys.map(k => k.keyId);
    console.log('Created keys for backup test');

    // Create backup
    const backupId = await securityService.createBackup(keyIds, 'admin');
    console.log('Backup created:', backupId);

    // List backups
    const backups = securityService.listBackups();
    console.log('Available backups:', backups);

    // Perform recovery
    const recoveryId = await securityService.restoreFromBackup(
      backupId,
      [keyIds[0]], // Only restore first key
      'admin'
    );
    console.log('Recovery initiated:', recoveryId);

  } catch (error) {
    console.error('Backup/recovery example failed:', error);
  } finally {
    await securityService.shutdown();
  }
}

// Example 6: Compliance and auditing
async function complianceExample() {
  const securityService = new UnifiedSecurityService(defaultConfig);
  
  try {
    await securityService.initialize();

    // Perform some operations to generate audit logs
    await securityService.createKMSKey('Compliance test key', 'compliance-key', 'user1');
    
    const plaintext = Buffer.from('Test data for compliance');
    await securityService.encryptWithKMS({
      plaintext,
      keyAlias: 'compliance-key'
    }, 'user1');

    // Generate compliance report
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000); // 30 days ago

    const pciReport = securityService.generateComplianceReport(
      'PCI-DSS',
      startDate,
      endDate
    );
    console.log('PCI-DSS Compliance Report:');
    console.log('- Total Checks:', pciReport.summary.totalChecks);
    console.log('- Passed:', pciReport.summary.passed);
    console.log('- Failed:', pciReport.summary.failed);
    console.log('- Score:', pciReport.summary.score);

    // Get audit statistics
    const auditStats = securityService.getAuditStatistics(startDate, endDate);
    console.log('Audit Statistics:');
    console.log('- Total Operations:', auditStats.totalOperations);
    console.log('- Successful:', auditStats.successfulOperations);
    console.log('- Failed:', auditStats.failedOperations);

    // Query specific logs
    const userLogs = securityService.queryAuditLogs({
      userId: 'user1',
      operation: 'create-key',
      limit: 10
    });
    console.log('User logs:', userLogs.length);

  } catch (error) {
    console.error('Compliance example failed:', error);
  } finally {
    await securityService.shutdown();
  }
}

// Example 7: Envelope encryption for large data
async function envelopeEncryptionExample() {
  const securityService = new UnifiedSecurityService(defaultConfig);
  
  try {
    await securityService.initialize();

    // Create a key for envelope encryption
    const envelopeKey = await securityService.createKMSKey(
      'Envelope encryption key',
      'envelope-key',
      'user123'
    );

    // Large data (simulate)
    const largeData = Buffer.alloc(1024 * 1024, 0xAA); // 1MB of data
    console.log('Large data size:', largeData.length, 'bytes');

    // Generate envelope encryption
    const envelopeData = await securityService.generateEnvelopeEncryption(
      largeData,
      envelopeKey.alias,
      'user123'
    );
    console.log('Envelope encryption created');
    console.log('Encryption algorithm:', envelopeData.algorithm);
    console.log('Key ID:', envelopeData.keyId);

    // Decrypt envelope encryption
    const decrypted = await securityService.decryptEnvelopeEncryption(
      envelopeData,
      'user123'
    );
    console.log('Envelope decryption successful');
    console.log('Decrypted data size:', decrypted.length, 'bytes');
    console.log('Data integrity check:', decrypted.equals(largeData) ? 'PASS' : 'FAIL');

  } catch (error) {
    console.error('Envelope encryption example failed:', error);
  } finally {
    await securityService.shutdown();
  }
}

// Run examples
async function runExamples() {
  console.log('=== KMS/HSM Integration Examples ===\n');

  console.log('1. Basic KMS Example:');
  await basicKMSExample();
  console.log();

  console.log('2. HSM Example:');
  await hsmExample();
  console.log();

  console.log('3. Digital Signing Example:');
  await signingExample();
  console.log();

  console.log('4. Key Rotation Example:');
  await keyRotationExample();
  console.log();

  console.log('5. Backup/Recovery Example:');
  await backupRecoveryExample();
  console.log();

  console.log('6. Compliance/Auditing Example:');
  await complianceExample();
  console.log();

  console.log('7. Envelope Encryption Example:');
  await envelopeEncryptionExample();
  console.log();

  console.log('All examples completed!');
}

// Uncomment to run examples
// runExamples().catch(console.error);
