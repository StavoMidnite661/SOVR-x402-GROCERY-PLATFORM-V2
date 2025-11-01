import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { ComplianceService } from '../../../backend/compliance-service/src/services/compliance-service';
import { PCIDSSValidator } from '../../../backend/compliance-service/src/validators/pci-dss-validator';
import { AMLValidator } from '../../../backend/compliance-service/src/validators/aml-validator';
import { TravelRuleValidator } from '../../../backend/compliance-service/src/validators/travel-rule-validator';

describe('Compliance Service Unit Tests', () => {
  let complianceService: ComplianceService;
  const mockPCIDSSValidator = {
    validateTransaction: jest.fn(),
    validateDataHandling: jest.fn(),
    validateAccessControl: jest.fn(),
    validateEncryption: jest.fn(),
  };
  const mockAMLValidator = {
    validateTransaction: jest.fn(),
    screenAgainstSanctions: jest.fn(),
    validateKYC: jest.fn(),
    checkVelocity: jest.fn(),
    assessRisk: jest.fn(),
  };
  const mockTravelRuleValidator = {
    validateTransaction: jest.fn(),
    checkThreshold: jest.fn(),
    validateCounterparty: jest.fn(),
  };
  const mockDatabase = {
    saveComplianceReport: jest.fn(),
    getComplianceReport: jest.fn(),
    updateComplianceStatus: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    complianceService = new ComplianceService(
      mockPCIDSSValidator as any,
      mockAMLValidator as any,
      mockTravelRuleValidator as any,
      mockDatabase as any
    );
  });

  describe('PCI DSS Compliance', () => {
    it('should validate PCI DSS compliance for payment data', async () => {
      const paymentData = {
        cardNumber: '4532015112830366',
        expiryDate: '12/25',
        cvv: '123',
        amount: 100.50,
        merchantId: 'merchant-123',
      };

      const complianceResult = {
        compliant: true,
        score: 100,
        requirements: [
          { id: '1.1', status: 'pass' },
          { id: '2.1', status: 'pass' },
          { id: '3.1', status: 'pass' },
        ],
      };

      mockPCIDSSValidator.validateTransaction.mockResolvedValue(complianceResult);

      const result = await complianceService.validatePCICompliance(paymentData);

      expect(result.compliant).toBe(true);
      expect(result.score).toBe(100);
      expect(mockPCIDSSValidator.validateTransaction).toHaveBeenCalledWith(paymentData);
    });

    it('should detect PCI DSS violations', async () => {
      const nonCompliantData = {
        cardNumber: '4532015112830366',
        cvv: 'plain-text-storage',
        storageMethod: 'unencrypted',
      };

      const complianceResult = {
        compliant: false,
        violations: [
          'CVV stored in plain text',
          'Unencrypted payment data storage',
        ],
      };

      mockPCIDSSValidator.validateDataHandling.mockResolvedValue(complianceResult);

      const result = await complianceService.validateDataHandling(nonCompliantData);

      expect(result.compliant).toBe(false);
      expect(result.violations).toContain('CVV stored in plain text');
    });

    it('should validate access control for cardholder data', async () => {
      const accessRequest = {
        userId: 'user-123',
        resource: 'cardholder-data',
        action: 'read',
        timestamp: new Date(),
      };

      const accessResult = {
        allowed: true,
        permissions: ['read'],
        auditTrail: {
          userId: 'user-123',
          action: 'read',
          timestamp: expect.any(Date),
        },
      };

      mockPCIDSSValidator.validateAccessControl.mockResolvedValue(accessResult);

      const result = await complianceService.validateAccessControl(accessRequest);

      expect(result.allowed).toBe(true);
      expect(result.permissions).toContain('read');
    });

    it('should enforce encryption requirements', async () => {
      const encryptionCheck = {
        data: 'sensitive-data',
        algorithm: 'AES-256',
        keySize: 256,
        mode: 'GCM',
      };

      const encryptionResult = {
        compliant: true,
        algorithm: 'AES-256',
        keySize: 256,
        strength: 'strong',
      };

      mockPCIDSSValidator.validateEncryption.mockResolvedValue(encryptionResult);

      const result = await complianceService.validateEncryption(encryptionCheck);

      expect(result.compliant).toBe(true);
      expect(result.strength).toBe('strong');
    });
  });

  describe('AML/KYC Compliance', () => {
    it('should validate AML compliance for transactions', async () => {
      const transaction = {
        id: 'tx-123',
        from: '0x1234567890123456789012345678901234567890',
        to: '0x0987654321098765432109876543210987654321',
        amount: 10000,
        currency: 'USD',
        timestamp: new Date(),
      };

      const amlResult = {
        compliant: true,
        riskScore: 0.2,
        flags: [],
        screeningResults: {
          sanctions: 'clear',
          pep: 'clear',
          adverseMedia: 'clear',
        },
      };

      mockAMLValidator.validateTransaction.mockResolvedValue(amlResult);

      const result = await complianceService.validateAMLCompliance(transaction);

      expect(result.compliant).toBe(true);
      expect(result.riskScore).toBe(0.2);
      expect(result.screeningResults.sanctions).toBe('clear');
    });

    it('should screen against sanctions lists', async () => {
      const entity = {
        name: 'John Doe',
        address: '123 Main St',
        country: 'US',
        identifier: 'ID123456',
      };

      const screeningResult = {
        matches: [],
        riskLevel: 'low',
        sources: ['OFAC', 'UN', 'EU'],
      };

      mockAMLValidator.screenAgainstSanctions.mockResolvedValue(screeningResult);

      const result = await complianceService.screenAgainstSanctions(entity);

      expect(result.riskLevel).toBe('low');
      expect(result.matches).toHaveLength(0);
    });

    it('should perform KYC verification', async () => {
      const kycData = {
        userId: 'user-123',
        personalInfo: {
          firstName: 'John',
          lastName: 'Doe',
          dateOfBirth: '1990-01-01',
          nationality: 'US',
          address: '123 Main St',
        },
        documents: {
          passport: 'passport-url',
          utilityBill: 'utility-bill-url',
        },
      };

      const kycResult = {
        status: 'verified',
        confidence: 0.95,
        checks: {
          identity: 'passed',
          address: 'passed',
          documentAuthenticity: 'passed',
        },
      };

      mockAMLValidator.validateKYC.mockResolvedValue(kycResult);

      const result = await complianceService.validateKYC(kycData);

      expect(result.status).toBe('verified');
      expect(result.confidence).toBe(0.95);
    });

    it('should calculate transaction velocity', async () => {
      const accountId = 'account-123';
      const timeWindow = '24h';
      const transactions = Array(50).fill(null).map((_, i) => ({
        id: `tx-${i}`,
        amount: 100,
        timestamp: new Date(Date.now() - i * 1000),
      }));

      const velocityResult = {
        count: 50,
        amount: 5000,
        velocity: 2.08, // transactions per hour
        threshold: 10,
        alert: true,
      };

      mockAMLValidator.checkVelocity.mockResolvedValue(velocityResult);

      const result = await complianceService.checkVelocity(accountId, timeWindow);

      expect(result.alert).toBe(true);
      expect(result.velocity).toBe(2.08);
    });
  });

  describe('Travel Rule Compliance', () => {
    it('should check Travel Rule threshold', async () => {
      const transaction = {
        id: 'tx-123',
        amount: 11000, // Above $10,000 threshold
        currency: 'USD',
        from: 'US',
        to: 'UK',
        timestamp: new Date(),
      };

      const thresholdResult = {
        requiresReporting: true,
        threshold: 10000,
        amount: 11000,
        jurisdiction: 'US',
      };

      mockTravelRuleValidator.checkThreshold.mockResolvedValue(thresholdResult);

      const result = await complianceService.checkTravelRuleThreshold(transaction);

      expect(result.requiresReporting).toBe(true);
      expect(result.amount).toBeGreaterThan(result.threshold);
    });

    it('should validate counterparty information', async () => {
      const counterparty = {
        name: 'ABC Financial Ltd',
        address: '123 Financial St, London',
        country: 'UK',
        accountNumber: 'ACC123456',
        routingNumber: 'RTN654321',
      };

      const validationResult = {
        valid: true,
        missingFields: [],
        verificationStatus: 'verified',
      };

      mockTravelRuleValidator.validateCounterparty.mockResolvedValue(validationResult);

      const result = await complianceService.validateCounterparty(counterparty);

      expect(result.valid).toBe(true);
      expect(result.verificationStatus).toBe('verified');
    });

    it('should validate Travel Rule compliance', async () => {
      const transaction = {
        id: 'tx-123',
        amount: 15000,
        currency: 'EUR',
        from: {
          name: 'Sender Bank',
          address: '456 Sender St',
          country: 'DE',
        },
        to: {
          name: 'Receiver Bank',
          address: '789 Receiver Ave',
          country: 'FR',
        },
        timestamp: new Date(),
      };

      const travelRuleResult = {
        compliant: true,
        reportable: true,
        reportFiled: false,
        informationRequired: {
          sender: true,
          receiver: true,
          beneficiary: false,
        },
      };

      mockTravelRuleValidator.validateTransaction.mockResolvedValue(travelRuleResult);

      const result = await complianceService.validateTravelRuleCompliance(transaction);

      expect(result.compliant).toBe(true);
      expect(result.reportable).toBe(true);
      expect(result.informationRequired.sender).toBe(true);
    });
  });

  describe('Risk Assessment', () => {
    it('should calculate overall transaction risk', async () => {
      const transaction = {
        id: 'tx-123',
        amount: 50000,
        currency: 'USD',
        from: 'high-risk-country',
        to: 'low-risk-country',
        velocity: 15,
      };

      const riskFactors = {
        amountRisk: 0.8,
        geographyRisk: 0.6,
        velocityRisk: 0.7,
        behavioralRisk: 0.4,
      };

      const riskResult = {
        overallRisk: 0.65,
        riskLevel: 'high',
        factors: riskFactors,
        recommendations: [
          'Enhanced due diligence required',
          'Additional documentation needed',
        ],
      };

      mockAMLValidator.assessRisk.mockResolvedValue(riskResult);

      const result = await complianceService.assessTransactionRisk(transaction);

      expect(result.riskLevel).toBe('high');
      expect(result.overallRisk).toBe(0.65);
      expect(result.recommendations).toContain('Enhanced due diligence required');
    });

    it('should flag suspicious activity patterns', async () => {
      const activityPattern = {
        accountId: 'account-123',
        transactions: [
          { amount: 9999, timestamp: new Date(Date.now() - 1000) },
          { amount: 9999, timestamp: new Date(Date.now() - 5000) },
          { amount: 9999, timestamp: new Date(Date.now() - 10000) },
        ],
        pattern: 'structuring',
      };

      const patternResult = {
        suspicious: true,
        patternType: 'structuring',
        confidence: 0.92,
        evidence: [
          'Multiple transactions just below reporting threshold',
          'Consistent timing pattern',
        ],
      };

      const result = await complianceService.detectSuspiciousPattern(activityPattern);

      expect(result.suspicious).toBe(true);
      expect(result.patternType).toBe('structuring');
      expect(result.confidence).toBe(0.92);
    });
  });

  describe('Compliance Reporting', () => {
    it('should generate compliance report', async () => {
      const reportData = {
        period: '2024-Q1',
        totalTransactions: 10000,
        compliantTransactions: 9850,
        violations: [
          { type: 'PCI-DSS', count: 25 },
          { type: 'AML', count: 75 },
          { type: 'Travel Rule', count: 50 },
        ],
      };

      const report = {
        id: 'report-123',
        ...reportData,
        complianceRate: 98.5,
        generatedAt: new Date(),
      };

      mockDatabase.saveComplianceReport.mockResolvedValue(report);

      const result = await complianceService.generateComplianceReport(reportData);

      expect(result.complianceRate).toBe(98.5);
      expect(result.violations).toHaveLength(3);
      expect(mockDatabase.saveComplianceReport).toHaveBeenCalledWith(reportData);
    });

    it('should update compliance status', async () => {
      const entityId = 'transaction-123';
      const newStatus = 'compliant';

      const updateResult = {
        id: entityId,
        status: newStatus,
        updatedAt: new Date(),
        updatedBy: 'compliance-system',
      };

      mockDatabase.updateComplianceStatus.mockResolvedValue(updateResult);

      const result = await complianceService.updateComplianceStatus(entityId, newStatus);

      expect(result.status).toBe(newStatus);
      expect(mockDatabase.updateComplianceStatus).toHaveBeenCalledWith(
        entityId,
        newStatus,
        expect.any(String)
      );
    });
  });

  describe('Regulatory Compliance', () => {
    it('should validate against multiple regulatory frameworks', async () => {
      const transaction = {
        id: 'tx-123',
        amount: 50000,
        currency: 'USD',
        from: { country: 'US' },
        to: { country: 'CA' },
      };

      const regulatoryChecks = {
        'PCI-DSS': { compliant: true, score: 100 },
        'AML': { compliant: true, score: 95 },
        'Travel Rule': { compliant: true, score: 90 },
        'SOX': { compliant: true, score: 100 },
      };

      const result = await complianceService.validateRegulatoryCompliance(transaction);

      expect(result.overallCompliant).toBe(true);
      expect(result.frameworks).toEqual(regulatoryChecks);
    });

    it('should handle regulatory changes', async () => {
      const regulatoryUpdate = {
        framework: 'AML',
        version: '2024.1',
        changes: [
          'Lowered reporting threshold to $5,000',
          'Enhanced sanctions screening',
        ],
        effectiveDate: new Date('2024-01-01'),
      };

      const updateResult = {
        framework: 'AML',
        version: '2024.1',
        applied: true,
        affectedTransactions: 150,
      };

      const result = await complianceService.applyRegulatoryUpdate(regulatoryUpdate);

      expect(result.applied).toBe(true);
      expect(result.affectedTransactions).toBe(150);
    });
  });
});
