import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { PCIDSSValidator } from '../../../backend/compliance-service/src/validators/pci-dss-validator';
import { ComplianceReport } from '../../../backend/compliance-service/src/types/compliance-types';

describe('PCI DSS Compliance Tests', () => {
  let pciValidator: PCIDSSValidator;
  const mockDatabase = {
    query: jest.fn(),
    saveComplianceReport: jest.fn(),
    updateComplianceStatus: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    pciValidator = new PCIDSSValidator(mockDatabase as any);
  });

  describe('PCI-DSS 1.1 - Firewall Configuration', () => {
    it('should validate firewall rules', async () => {
      const firewallConfig = {
        inboundRules: [
          { port: 80, source: '0.0.0.0/0', action: 'allow', protocol: 'TCP' },
          { port: 443, source: '0.0.0.0/0', action: 'allow', protocol: 'TCP' },
        ],
        outboundRules: [
          { port: 53, destination: '8.8.8.8', action: 'allow', protocol: 'UDP' },
        ],
        defaultDeny: true,
      };

      const result = await pciValidator.validateFirewallRules(firewallConfig);

      expect(result.compliant).toBe(true);
      expect(result.requirements['1.1'].status).toBe('pass');
      expect(result.score).toBeGreaterThanOrEqual(85);
    });

    it('should detect insecure firewall configurations', async () => {
      const insecureConfig = {
        inboundRules: [
          { port: 22, source: '0.0.0.0/0', action: 'allow', protocol: 'SSH' }, // SSH open to internet
          { port: 3389, source: '0.0.0.0/0', action: 'allow', protocol: 'RDP' }, // RDP open to internet
        ],
        defaultDeny: false, // Not following best practice
      };

      const result = await pciValidator.validateFirewallRules(insecureConfig);

      expect(result.compliant).toBe(false);
      expect(result.violations).toContainEqual(expect.objectContaining({
        requirement: '1.1',
        severity: 'high',
        description: expect.stringContaining('SSH open to internet')
      }));
    });
  });

  describe('PCI-DSS 1.2 - Default Passwords', () => {
    it('should detect default passwords', async () => {
      const passwords = [
        'admin',
        'password',
        '123456',
        'letmein',
        'welcome',
        'admin123',
      ];

      for (const password of passwords) {
        const result = await pciValidator.validatePasswordPolicy(password);
        expect(result.compliant).toBe(false);
        expect(result.violations).toContain('Default password detected');
      }
    });

    it('should require strong passwords', async () => {
      const strongPassword = 'MyStr0ngP@ssw0rd!2024';
      
      const result = await pciValidator.validatePasswordPolicy(strongPassword);

      expect(result.compliant).toBe(true);
      expect(result.strength).toBe('strong');
      expect(result.score).toBeGreaterThanOrEqual(80);
    });

    it('should enforce password complexity requirements', async () => {
      const testPasswords = [
        { password: 'lowercase', expected: false },
        { password: 'UPPERCASE', expected: false },
        { password: '12345678', expected: false },
        { password: 'LowerAndNumber123', expected: false },
        { password: 'UPPERAndNumber123', expected: false },
        { password: 'MixedAndNumber!', expected: true },
        { password: 'Complex1!Mixed', expected: true },
      ];

      for (const test of testPasswords) {
        const result = await pciValidator.validatePasswordPolicy(test.password);
        expect(result.compliant).toBe(test.expected);
      }
    });
  });

  describe('PCI-DSS 2.1 - Change Default Passwords', () => {
    it('should verify all default passwords are changed', async () => {
      const systemAccounts = [
        { username: 'root', defaultPassword: true, passwordChanged: true },
        { username: 'admin', defaultPassword: false, passwordChanged: true },
        { username: 'postgres', defaultPassword: true, passwordChanged: true },
        { username: 'mysql', defaultPassword: true, passwordChanged: true },
        { username: 'apache', defaultPassword: false, passwordChanged: false },
      ];

      const result = await pciValidator.validateDefaultPasswords(systemAccounts);

      expect(result.compliant).toBe(false);
      expect(result.violations).toContainEqual(expect.objectContaining({
        account: 'root',
        issue: 'Default password not changed'
      }));
      expect(result.violations).toContainEqual(expect.objectContaining({
        account: 'apache',
        issue: 'Password not changed from default'
      }));
    });

    it('should approve when all passwords are changed', async () => {
      const secureAccounts = [
        { username: 'root', defaultPassword: false, passwordChanged: true },
        { username: 'admin', defaultPassword: false, passwordChanged: true },
        { username: 'postgres', defaultPassword: false, passwordChanged: true },
      ];

      const result = await pciValidator.validateDefaultPasswords(secureAccounts);

      expect(result.compliant).toBe(true);
      expect(result.violations).toHaveLength(0);
    });
  });

  describe('PCI-DSS 3.1 - Cardholder Data Protection', () => {
    it('should validate PAN storage requirements', async () => {
      const panData = [
        {
          pan: '4532-0156-7890-1234', // Full PAN (should be masked)
          masked: true,
          encrypted: false,
        },
        {
          pan: '4532-****-****-1234', // Properly masked PAN
          masked: true,
          encrypted: false,
        },
        {
          pan: '4532-****-****-1234', // Properly masked and encrypted
          masked: true,
          encrypted: true,
        },
      ];

      for (const data of panData) {
        const result = await pciValidator.validatePANStorage(data);

        if (data.masked && data.encrypted) {
          expect(result.compliant).toBe(true);
        } else if (data.masked) {
          expect(result.encrypted).toBe(false);
          expect(result.compliant).toBe(false);
        } else {
          expect(result.compliant).toBe(false);
          expect(result.violations).toContain('PAN not properly masked');
        }
      }
    });

    it('should validate encryption of stored cardholder data', async () => {
      const storageMethods = [
        { method: 'AES-256-GCM', compliant: true },
        { method: 'AES-128', compliant: true },
        { method: '3DES', compliant: false },
        { method: 'RC4', compliant: false },
        { method: 'None', compliant: false },
      ];

      for (const storage of storageMethods) {
        const result = await pciValidator.validateDataEncryption(storage.method);
        expect(result.compliant).toBe(storage.compliant);
      }
    });

    it('should validate key management', async () => {
      const keyConfig = {
        encryptionKeys: [
          { keyId: 'key-1', algorithm: 'AES-256', rotationInterval: '90 days', status: 'active' },
          { keyId: 'key-2', algorithm: 'AES-256', rotationInterval: '90 days', status: 'rotated' },
        ],
        keyStorage: 'HSM', // Hardware Security Module
        accessControl: 'role-based',
        keyBackup: true,
      };

      const result = await pciValidator.validateKeyManagement(keyConfig);

      expect(result.compliant).toBe(true);
      expect(result.requirements['3.6'].status).toBe('pass');
    });

    it('should detect weak encryption', async () => {
      const weakConfig = {
        algorithm: 'DES',
        keyLength: 56,
        mode: 'ECB',
      };

      const result = await pciValidator.validateDataEncryption(JSON.stringify(weakConfig));

      expect(result.compliant).toBe(false);
      expect(result.violations).toContain('Weak encryption algorithm DES');
      expect(result.violations).toContain('Insecure mode ECB');
      expect(result.violations).toContain('Insufficient key length 56');
    });
  });

  describe('PCI-DSS 3.2 - CVV Storage Prohibited', () => {
    it('should detect CVV storage', async () => {
      const cvvData = {
        cardNumber: '4532-0156-7890-1234',
        cvv: '123',
        storedIn: 'database',
      };

      const result = await pciValidator.validateCVVHandling(cvvData);

      expect(result.compliant).toBe(false);
      expect(result.violations).toContain('CVV stored in database');
    });

    it('should allow CVV in transient memory only', async () => {
      const transientCVV = {
        cardNumber: '4532-0156-7890-1234',
        cvv: '123',
        storedIn: 'memory',
        duration: '5 seconds',
        purpose: 'transaction-validation',
      };

      const result = await pciValidator.validateCVVHandling(transientCVV);

      expect(result.compliant).toBe(true);
    });
  });

  describe('PCI-DSS 3.3 - PAN Masking', () => {
    it('should validate PAN masking requirements', async () => {
      const panFormats = [
        { pan: '4532015678901234', expectedCompliant: false }, // Not masked
        { pan: '4532-0156-7890-1234', expectedCompliant: false }, // Not masked
        { pan: '4532****1234', expectedCompliant: false }, // Not enough masked
        { pan: '****1234', expectedCompliant: false }, // Not enough visible
        { pan: '4532****7890', expectedCompliant: true }, // Correctly masked
        { pan: '4532**-**-**-1234', expectedCompliant: true }, // Grouped masking
      ];

      for (const format of panFormats) {
        const result = await pciValidator.validatePANMasking(format.pan);
        expect(result.compliant).toBe(format.expectedCompliant);
      }
    });

    it('should validate display masking', async () => {
      const displayScenarios = [
        { context: 'UI-display', visibleDigits: 4, compliant: true },
        { context: 'UI-display', visibleDigits: 6, compliant: true },
        { context: 'UI-display', visibleDigits: 8, compliant: false },
        { context: 'receipt', visibleDigits: 4, compliant: true },
        { context: 'receipt', visibleDigits: 6, compliant: true },
        { context: 'receipt', visibleDigits: 8, compliant: false },
      ];

      for (const scenario of displayScenarios) {
        const result = await pciValidator.validateDisplayMasking(
          scenario.visibleDigits,
          scenario.context
        );
        expect(result.compliant).toBe(scenario.compliant);
      }
    });
  });

  describe('PCI-DSS 3.4 - Encryption Key Protection', () => {
    it('should validate key storage requirements', async () => {
      const keyStorageMethods = [
        { method: 'Hardware Security Module', compliant: true },
        { method: 'FIPS 140-2 Level 3', compliant: true },
        { method: 'Secure Database', compliant: false },
        { method: 'File System', compliant: false },
        { method: 'Plain Text File', compliant: false },
      ];

      for (const method of keyStorageMethods) {
        const result = await pciValidator.validateKeyStorage(method.method);
        expect(result.compliant).toBe(method.compliant);
      }
    });

    it('should validate key access controls', async () => {
      const accessConfig = {
        accessMethod: 'least-privilege',
        authenticatedAccess: true,
        mfaRequired: true,
        auditLog: true,
        separationOfDuties: true,
      };

      const result = await pciValidator.validateKeyAccessControl(accessConfig);

      expect(result.compliant).toBe(true);
      expect(result.requirements['3.5'].status).toBe('pass');
    });
  });

  describe('PCI-DSS 4.1 - Encrypted Transmission', () => {
    it('should validate SSL/TLS configuration', async () => {
      const tlsConfigs = [
        { version: 'TLS 1.3', cipherSuites: ['AES-256-GCM', 'ChaCha20-Poly1305'], compliant: true },
        { version: 'TLS 1.2', cipherSuites: ['AES-256-GCM', 'AES-128-GCM'], compliant: true },
        { version: 'TLS 1.1', cipherSuites: ['AES-256'], compliant: false },
        { version: 'SSL 3.0', cipherSuites: ['RC4'], compliant: false },
      ];

      for (const config of tlsConfigs) {
        const result = await pciValidator.validateTLSConfiguration(config);
        expect(result.compliant).toBe(config.compliant);
      }
    });

    it('should detect insecure cipher suites', async () => {
      const insecureCiphers = [
        'RC4',
        'DES',
        '3DES',
        'MD5',
        'SHA1',
        'NULL',
        'EXPORT',
      ];

      for (const cipher of insecureCiphers) {
        const result = await pciValidator.validateCipherSuite(cipher);
        expect(result.compliant).toBe(false);
        expect(result.violations).toContain(`Insecure cipher: ${cipher}`);
      }
    });
  });

  describe('PCI-DSS 5.1 - Anti-Virus Software', () => {
    it('should validate anti-malware coverage', async () => {
      const antivirusConfig = {
        installedOn: ['workstations', 'servers', 'databases'],
        updatedSignatures: true,
        realTimeScanning: true,
        scheduledScans: 'daily',
        version: '2024.1',
      };

      const result = await pciValidator.validateAntiMalware(antivirusConfig);

      expect(result.compliant).toBe(true);
      expect(result.requirements['5.1'].status).toBe('pass');
    });

    it('should detect missing anti-malware protection', async () => {
      const insecureConfig = {
        installedOn: ['workstations'], // Missing servers
        updatedSignatures: false, // Outdated signatures
        realTimeScanning: false,
        scheduledScans: 'monthly',
      };

      const result = await pciValidator.validateAntiMalware(insecureConfig);

      expect(result.compliant).toBe(false);
      expect(result.violations).toContain('Real-time scanning not enabled');
      expect(result.violations).toContain('Antivirus not installed on all systems');
    });
  });

  describe('PCI-DSS 6.5 - Secure Development', () => {
    it('should validate secure coding practices', async () => {
      const codeReviews = [
        { type: 'security-review', completed: true, reviewer: 'security-team' },
        { type: 'peer-review', completed: true, reviewer: 'senior-dev' },
        { type: 'static-analysis', completed: true, tool: 'SonarQube' },
      ];

      const result = await pciValidator.validateSecureDevelopment(codeReviews);

      expect(result.compliant).toBe(true);
      expect(result.requirements['6.5'].status).toBe('pass');
    });

    it('should detect SQL injection vulnerabilities', async () => {
      const vulnerableCode = [
        'SELECT * FROM users WHERE username = "' + userInput + '"',
        'DELETE FROM accounts WHERE id = ' + userId,
        'INSERT INTO transactions (amount) VALUES (' + amount + ')',
      ];

      for (const code of vulnerableCode) {
        const result = await pciValidator.validateSQLInjection(code);
        expect(result.vulnerable).toBe(true);
        expect(result.severity).toBe('high');
      }
    });
  });

  describe('PCI-DSS 7.1 - Access Control System', () => {
    it('should validate role-based access control', async () => {
      const accessMatrix = [
        { role: 'admin', resources: ['all'], permissions: ['read', 'write', 'delete'] },
        { role: 'operator', resources: ['transactions'], permissions: ['read', 'write'] },
        { role: 'viewer', resources: ['reports'], permissions: ['read'] },
      ];

      const result = await pciValidator.validateAccessControl(accessMatrix);

      expect(result.compliant).toBe(true);
      expect(result.requirements['7.1'].status).toBe('pass');
    });

    it('should detect excessive privileges', async () => {
      const excessiveAccess = [
        { role: 'junior-admin', resources: ['all'], permissions: ['read', 'write', 'delete'] },
        { role: 'test-user', resources: ['cardholder-data'], permissions: ['read'] },
      ];

      const result = await pciValidator.validateAccessControl(excessiveAccess);

      expect(result.violations).toContain('junior-admin has excessive privileges');
    });
  });

  describe('PCI-DSS 8.1 - Authentication', () => {
    it('should validate multi-factor authentication', async () => {
      const authMethods = [
        { method: 'password', factor: 1 },
        { method: 'password + SMS', factor: 2 },
        { method: 'password + TOTP', factor: 2 },
        { method: 'password + hardware-token', factor: 2 },
        { method: 'password + biometric + TOTP', factor: 3 },
      ];

      for (const method of authMethods) {
        const result = await pciValidator.validateAuthentication(method.method);
        if (method.factor >= 2) {
          expect(result.mfaRequired).toBe(true);
        }
      }
    });

    it('should enforce session timeouts', async () => {
      const sessionConfigs = [
        { timeout: 600, idleTimeout: 300, compliant: true }, // 10 min, 5 min idle
        { timeout: 3600, idleTimeout: 1800, compliant: true }, // 1 hour, 30 min idle
        { timeout: 7200, idleTimeout: 3600, compliant: false }, // 2 hours (too long)
      ];

      for (const config of sessionConfigs) {
        const result = await pciValidator.validateSessionTimeout(config.timeout, config.idleTimeout);
        expect(result.compliant).toBe(config.compliant);
      }
    });
  });

  describe('PCI-DSS 10.1 - Audit Logging', () => {
    it('should validate audit log coverage', async () => {
      const auditEvents = [
        { event: 'user-login', logged: true, retention: '7 years' },
        { event: 'user-logout', logged: true, retention: '7 years' },
        { event: 'data-access', logged: true, retention: '7 years' },
        { event: 'data-modification', logged: true, retention: '7 years' },
        { event: 'configuration-change', logged: true, retention: '7 years' },
        { event: 'admin-actions', logged: true, retention: '7 years' },
      ];

      const result = await pciValidator.validateAuditLogging(auditEvents);

      expect(result.compliant).toBe(true);
      expect(result.requirements['10.1'].status).toBe('pass');
    });

    it('should detect missing audit events', async () => {
      const incompleteAudit = [
        { event: 'user-login', logged: true },
        { event: 'data-access', logged: false }, // Missing
        { event: 'configuration-change', logged: false }, // Missing
      ];

      const result = await pciValidator.validateAuditLogging(incompleteAudit);

      expect(result.compliant).toBe(false);
      expect(result.violations).toContain('data-access not logged');
      expect(result.violations).toContain('configuration-change not logged');
    });
  });

  describe('PCI-DSS 12.1 - Security Policy', () => {
    it('should validate security documentation', async () => {
      const documentation = [
        { document: 'information-security-policy', version: '3.2', updated: '2024-01-15', compliant: true },
        { document: 'acceptable-use-policy', version: '2.1', updated: '2024-02-01', compliant: true },
        { document: 'incident-response-plan', version: '1.5', updated: '2024-01-01', compliant: true },
        { document: 'access-control-policy', version: '3.0', updated: '2024-01-15', compliant: true },
        { document: 'network-security-policy', version: '2.8', updated: '2023-12-01', compliant: false }, // Outdated
      ];

      const result = await pciValidator.validateSecurityDocumentation(documentation);

      expect(result.compliant).toBe(false);
      expect(result.violations).toContain('network-security-policy is outdated (>90 days)');
    });
  });

  describe('PCI-DSS Assessment', () => {
    it('should generate comprehensive compliance report', async () => {
      const systemConfig = {
        networkConfig: {
          inboundRules: [{ port: 443, source: '0.0.0.0/0', action: 'allow' }],
          outboundRules: [{ port: 53, destination: '8.8.8.8', action: 'allow' }],
          defaultDeny: true,
        },
        authentication: {
          mfaEnabled: true,
          sessionTimeout: 600,
          passwordPolicy: 'strong',
        },
        encryption: {
          dataAtRest: 'AES-256-GCM',
          dataInTransit: 'TLS 1.3',
          keyManagement: 'HSM',
        },
        accessControl: {
          rbac: true,
          leastPrivilege: true,
          regularReviews: true,
        },
        logging: {
          allAccess: true,
          tamperProtected: true,
          retention: '7 years',
        },
      };

      const result = await pciValidator.generateComplianceReport(systemConfig);

      expect(result).toHaveProperty('overallScore');
      expect(result).toHaveProperty('complianceLevel');
      expect(result).toHaveProperty('requirements');
      expect(result).toHaveProperty('violations');
      expect(result).toHaveProperty('recommendations');
    });
  });
});
