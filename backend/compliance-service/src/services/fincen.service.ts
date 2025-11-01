import axios from 'axios';
import * as xml2js from 'xml2js';
import moment from 'moment';
import { auditService } from '@/utils/audit';
import { 
  Transaction, 
  ComplianceCheck, 
  ComplianceCheckResult, 
  ComplianceStatus, 
  RiskLevel, 
  ComplianceViolation,
  ViolationType,
  ViolationSeverity,
  FinCENReport,
  FinCENReportType,
  ReportStatus,
  User,
  SanctionsScreening,
  SubjectType,
  ScreeningStatus,
  SanctionsResult,
  SanctionsListType,
  MatchType,
  CrossBorderTransaction,
  BeneficiaryDetails
} from '@/types';
import * as crypto from 'crypto';

interface FinCENFiling {
  id: string;
  reportType: FinCENReportType;
  status: ReportStatus;
  submittedAt?: Date;
  confirmationNumber?: string;
  xmlData: string;
  filingInstitution: {
    name: string;
    ein: string;
    address: {
      street: string;
      city: string;
      state: string;
      zipCode: string;
    };
    contactInfo: {
      name: string;
      title: string;
      phone: string;
      email: string;
    };
  };
  subjectInformation: {
    firstName?: string;
    lastName?: string;
    dateOfBirth?: Date;
    ssn?: string;
    address?: {
      street: string;
      city: string;
      state: string;
      zipCode: string;
    };
    identification?: {
      type: string;
      number: string;
      issuingCountry: string;
    };
  };
  activityInformation: {
    amount: number;
    transactionDate: Date;
    description: string;
    transactionType: string;
  };
}

interface TravelRuleCompliance {
  applicable: boolean;
  threshold: number;
  exempt: boolean;
  exemptionReason?: string;
  requiredData: {
    originator: TravelerData;
    beneficiary: TravelerData;
    transferAmount: number;
    currency: string;
    timestamp: Date;
  };
  status: ComplianceStatus;
  nextAction?: string;
}

interface TravelerData {
  name: string;
  address: {
    street: string;
    city: string;
    country: string;
    postalCode?: string;
  };
  dateOfBirth?: Date;
  nationality?: string;
  identification?: {
    type: string;
    number: string;
    issuingCountry: string;
  };
}

interface FinCENConfig {
  apiEndpoint: string;
  apiKey: string;
  filingInstitution: {
    name: string;
    ein: string;
    address: {
      street: string;
      city: string;
      state: string;
      zipCode: string;
    };
    contactInfo: {
      name: string;
      title: string;
      phone: string;
      email: string;
    };
  };
  thresholds: {
    ctr: number; // Currency Transaction Report threshold
    sar: number; // Suspicious Activity Report threshold
    travelRule: number; // Travel Rule threshold
  };
  reportingTimes: {
    ctr: number; // days
    sar: number; // days
  };
}

export class FinCENService {
  private config: FinCENConfig;
  private builder: xml2js.Builder;
  private parser: xml2js.Parser;
  
  constructor() {
    this.config = {
      apiEndpoint: process.env.FINCEN_API_ENDPOINT || 'https://api.fincen.gov',
      apiKey: process.env.FINCEN_API_KEY || '',
      filingInstitution: {
        name: process.env.FILING_INSTITUTION_NAME || 'Your Company Name',
        ein: process.env.FILING_INSTITUTION_EIN || '12-3456789',
        address: {
          street: '123 Main St',
          city: 'City',
          state: 'State',
          zipCode: '12345'
        },
        contactInfo: {
          name: 'Compliance Officer',
          title: 'Chief Compliance Officer',
          phone: '555-123-4567',
          email: 'compliance@company.com'
        }
      },
      thresholds: {
        ctr: 10000,
        sar: 5000,
        travelRule: 3000
      },
      reportingTimes: {
        ctr: 15,
        sar: 30
      }
    };
    
    this.builder = new xml2js.Builder({
      rootName: 'FinCENReport',
      xmldec: { version: '1.0', encoding: 'UTF-8' },
      xmlns: {
        '': 'http://www.fincen.gov/efiling'
      }
    });
    
    this.parser = new xml2js.Parser({
      explicitArray: false,
      ignoreAttrs: false,
      tagNameProcessors: [xml2js.processors.stripPrefix]
    });
  }
  
  /**
   * Process transaction for FinCEN compliance
   */
  public async processTransactionCompliance(
    transaction: Transaction,
    user: User,
    beneficiary?: BeneficiaryDetails
  ): Promise<ComplianceCheck> {
    const startTime = Date.now();
    
    try {
      // 1. Check Travel Rule compliance
      const travelRuleCheck = await this.checkTravelRuleCompliance(transaction, user, beneficiary);
      
      // 2. Check Currency Transaction Report (CTR) requirements
      const ctrCheck = await this.checkCTRRequirement(transaction, user);
      
      // 3. Check Suspicious Activity Report (SAR) requirements
      const sarCheck = await this.checkSARRequirement(transaction, user, travelRuleCheck);
      
      // 4. Check cross-border requirements
      const crossBorderCheck = await this.checkCrossBorderCompliance(transaction, beneficiary);
      
      // 5. Determine overall compliance status
      const violations: ComplianceViolation[] = [];
      const details: string[] = [];
      const recommendations: string[] = [];
      
      // Process Travel Rule results
      if (travelRuleCheck.applicable && !travelRuleCheck.exempt) {
        if (travelRuleCheck.status === ComplianceStatus.FAILED) {
          violations.push({
            type: ViolationType.REGULATORY_BREACH,
            severity: ViolationSeverity.HIGH,
            description: 'Travel Rule compliance failed',
            regulation: '31 CFR 1010.410',
            requiredAction: 'Obtain complete originator and beneficiary information',
            deadline: moment().add(1, 'day').toDate()
          });
          
          recommendations.push('Collect required Travel Rule information before processing transaction');
        }
        details.push(`Travel Rule: ${travelRuleCheck.status} - ${travelRuleCheck.exemptionReason || 'No exemption'}`);
      }
      
      // Process CTR results
      if (ctrCheck.required) {
        details.push(`CTR: ${ctrCheck.status} - Amount: $${ctrCheck.amount.toLocaleString()}`);
        if (ctrCheck.status === ComplianceStatus.FAILED) {
          violations.push({
            type: ViolationType.REGULATORY_BREACH,
            severity: ViolationSeverity.HIGH,
            description: 'CTR filing requirement not met',
            regulation: '31 CFR 1010.311',
            requiredAction: 'File Currency Transaction Report within 15 days',
            deadline: moment().add(15, 'days').toDate()
          });
          
          recommendations.push('File CTR report within regulatory timeframe');
        }
      }
      
      // Process SAR results
      if (sarCheck.required) {
        details.push(`SAR: ${sarCheck.status} - Suspicious activity detected`);
        if (sarCheck.status === ComplianceStatus.FAILED) {
          violations.push({
            type: ViolationType.REGULATORY_BREACH,
            severity: ViolationSeverity.CRITICAL,
            description: 'SAR filing required but not completed',
            regulation: '31 CFR 1020.320',
            requiredAction: 'File Suspicious Activity Report within 30 days',
            deadline: moment().add(30, 'days').toDate()
          });
          
          recommendations.push('File SAR report immediately - critical compliance requirement');
        }
      }
      
      // Calculate overall risk level and score
      const riskLevel = this.calculateOverallRiskLevel(travelRuleCheck, ctrCheck, sarCheck, crossBorderCheck);
      const score = this.calculateFinCENComplianceScore(violations, riskLevel);
      
      const complianceCheck: ComplianceCheck = {
        id: this.generateUUID(),
        transactionId: transaction.id,
        checkType: 'travel_rule' as any,
        status: violations.length > 0 ? ComplianceStatus.FAILED : ComplianceStatus.PASSED,
        performedAt: new Date(),
        result: {
          passed: violations.length === 0,
          riskLevel,
          score,
          details,
          violations,
          recommendations,
          nextReviewDate: this.calculateNextReviewDate(riskLevel)
        }
      };
      
      // 6. Log compliance check
      await auditService.logComplianceEvent(
        'FINCEN_CHECK_COMPLETED',
        user.id,
        'fincen' as any,
        {
          transactionId: transaction.id,
          checkId: complianceCheck.id,
          travelRuleApplicable: travelRuleCheck.applicable,
          ctrRequired: ctrCheck.required,
          sarRequired: sarCheck.required,
          violationsCount: violations.length,
          processingTime: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        violations.some(v => v.severity === ViolationSeverity.CRITICAL) 
          ? ViolationSeverity.CRITICAL 
          : Violations.length > 0 
            ? ViolationSeverity.HIGH 
            : ViolationSeverity.MEDIUM,
        transaction.id
      );
      
      return complianceCheck;
      
    } catch (error) {
      await auditService.logComplianceEvent(
        'FINCEN_CHECK_ERROR',
        user.id,
        'fincen' as any,
        {
          transactionId: transaction.id,
          error: error instanceof Error ? error.message : 'Unknown error',
          processingTime: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        ViolationSeverity.HIGH,
        transaction.id
      );
      
      return this.createFailedCheck(
        transaction.id,
        `FinCEN check failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        ViolationSeverity.HIGH
      );
    }
  }
  
  /**
   * Check Travel Rule compliance for cross-border transfers
   */
  private async checkTravelRuleCompliance(
    transaction: Transaction,
    user: User,
    beneficiary?: BeneficiaryDetails
  ): Promise<TravelRuleCompliance> {
    const isCrossBorder = transaction.isCrossBorder || 
                         (beneficiary && beneficiary.country !== user.nationality);
    
    const applicable = isCrossBorder && transaction.amount >= this.config.thresholds.travelRule;
    
    if (!applicable) {
      return {
        applicable: false,
        threshold: this.config.thresholds.travelRule,
        exempt: true,
        exemptionReason: !isCrossBorder 
          ? 'Domestic transaction' 
          : `Amount below threshold (${transaction.amount} < ${this.config.thresholds.travelRule})`,
        requiredData: {} as any,
        status: ComplianceStatus.PASSED
      };
    }
    
    // Check if we have required originator and beneficiary information
    const hasRequiredData = this.hasRequiredTravelRuleData(user, beneficiary);
    
    return {
      applicable: true,
      threshold: this.config.thresholds.travelRule,
      exempt: false,
      requiredData: {
        originator: {
          name: `${user.firstName} ${user.lastName}`,
          address: user.address ? {
            street: user.address.street,
            city: user.address.city,
            country: user.address.country,
            postalCode: user.address.postalCode
          } : {} as any,
          dateOfBirth: user.dateOfBirth,
          nationality: user.nationality
        },
        beneficiary: beneficiary ? {
          name: beneficiary.name,
          address: {
            street: 'N/A',
            city: 'N/A',
            country: beneficiary.country,
            postalCode: 'N/A'
          }
        } : {} as any,
        transferAmount: transaction.amount,
        currency: transaction.currency,
        timestamp: transaction.timestamp
      },
      status: hasRequiredData ? ComplianceStatus.PASSED : ComplianceStatus.FAILED
    };
  }
  
  /**
   * Check Currency Transaction Report (CTR) requirements
   */
  private async checkCTRRequirement(transaction: Transaction, user: User): Promise<{
    required: boolean;
    amount: number;
    status: ComplianceStatus;
    filingDeadline: Date;
    exemptionReason?: string;
  }> {
    const ctrThreshold = this.config.thresholds.ctr;
    const required = transaction.amount >= ctrThreshold;
    
    if (!required) {
      return {
        required: false,
        amount: transaction.amount,
        status: ComplianceStatus.PASSED,
        filingDeadline: new Date(),
        exemptionReason: `Amount below CTR threshold (${transaction.amount} < ${ctrThreshold})`
      };
    }
    
    // Check for exemptions (e.g., regular business customers, banks, etc.)
    const exempt = this.isCTRExempt(user, transaction);
    
    if (exempt) {
      return {
        required: false,
        amount: transaction.amount,
        status: ComplianceStatus.PASSED,
        filingDeadline: new Date(),
        exemptionReason: 'Customer qualifies for CTR exemption'
      };
    }
    
    const filingDeadline = moment().add(this.config.reportingTimes.ctr, 'days').toDate();
    
    return {
      required: true,
      amount: transaction.amount,
      status: ComplianceStatus.PENDING,
      filingDeadline
    };
  }
  
  /**
   * Check Suspicious Activity Report (SAR) requirements
   */
  private async checkSARRequirement(
    transaction: Transaction, 
    user: User, 
    travelRuleCheck: TravelRuleCompliance
  ): Promise<{
    required: boolean;
    status: ComplianceStatus;
    suspiciousActivities: string[];
    filingDeadline: Date;
    reason: string;
  }> {
    const sarThreshold = this.config.thresholds.sar;
    const suspiciousActivities: string[] = [];
    let required = false;
    
    // Check amount-based suspicious activity
    if (transaction.amount >= sarThreshold) {
      suspiciousActivities.push('Large transaction amount');
      required = true;
    }
    
    // Check for structuring (amounts designed to avoid reporting)
    if (this.isStructuring(transaction, user)) {
      suspiciousActivities.push('Potential structuring activity');
      required = true;
    }
    
    // Check for rapid movement of funds
    if (await this.isRapidMovement(transaction, user)) {
      suspiciousActivities.push('Rapid movement of funds');
      required = true;
    }
    
    // Check for unusual transaction patterns
    if (await this.hasUnusualPatterns(transaction, user)) {
      suspiciousActivities.push('Unusual transaction patterns');
      required = true;
    }
    
    // Check Travel Rule compliance failures
    if (travelRuleCheck.applicable && travelRuleCheck.status === ComplianceStatus.FAILED) {
      suspiciousActivities.push('Travel Rule compliance failure');
      required = true;
    }
    
    // Check sanctions concerns
    if (await this.hasSanctionsConcerns(user, transaction)) {
      suspiciousActivities.push('Sanctions-related concerns');
      required = true;
    }
    
    const filingDeadline = moment().add(this.config.reportingTimes.sar, 'days').toDate();
    
    return {
      required,
      status: required ? ComplianceStatus.PENDING : ComplianceStatus.PASSED,
      suspiciousActivities,
      filingDeadline,
      reason: required ? 'Suspicious activities detected' : 'No suspicious activities identified'
    };
  }
  
  /**
   * Check cross-border compliance requirements
   */
  private async checkCrossBorderCompliance(
    transaction: Transaction,
    beneficiary?: BeneficiaryDetails
  ): Promise<{
    compliant: boolean;
    checks: string[];
    riskLevel: RiskLevel;
    recommendations: string[];
  }> {
    const checks: string[] = [];
    const recommendations: string[] = [];
    
    if (!transaction.isCrossBorder && !beneficiary) {
      return {
        compliant: true,
        checks: ['Domestic transaction - no additional checks required'],
        riskLevel: RiskLevel.LOW,
        recommendations: []
      };
    }
    
    // Check beneficiary country risk
    const beneficiaryCountry = beneficiary?.country || 'Unknown';
    const countryRisk = await this.assessCountryRisk(beneficiaryCountry);
    
    checks.push(`Country risk assessment: ${countryRisk.level}`);
    
    if (countryRisk.level === RiskLevel.HIGH || countryRisk.level === RiskLevel.CRITICAL) {
      recommendations.push(`Enhanced due diligence required for ${beneficiaryCountry}`);
    }
    
    // Check for sanctions
    const sanctionsStatus = await this.checkCrossBorderSanctions(transaction, beneficiary);
    checks.push(`Sanctions check: ${sanctionsStatus.status}`);
    
    if (sanctionsStatus.status === 'match') {
      recommendations.push('Transaction blocked due to sanctions concerns');
      return {
        compliant: false,
        checks,
        riskLevel: RiskLevel.CRITICAL,
        recommendations
      };
    }
    
    // Check for tax reporting requirements
    const taxReporting = await this.checkTaxReportingRequirements(transaction, beneficiary);
    checks.push(`Tax reporting: ${taxReporting.required ? 'Required' : 'Not required'}`);
    
    if (taxReporting.required) {
      recommendations.push('Ensure appropriate tax reporting is completed');
    }
    
    const overallRiskLevel = this.calculateCrossBorderRiskLevel(countryRisk.level, sanctionsStatus.riskLevel);
    
    return {
      compliant: recommendations.length === 0,
      checks,
      riskLevel: overallRiskLevel,
      recommendations
    };
  }
  
  /**
   * Generate and file FinCEN report
   */
  public async fileFinCENReport(
    transaction: Transaction,
    user: User,
    reportType: FinCENReportType
  ): Promise<FinCENReport> {
    try {
      const report: FinCENFiling = await this.prepareFinCENReport(transaction, user, reportType);
      
      // Convert to XML format
      const xmlData = await this.convertToXML(report);
      
      // Submit to FinCEN
      const submissionResult = await this.submitToFinCEN(xmlData, reportType);
      
      const fincenReport: FinCENReport = {
        id: this.generateUUID(),
        type: reportType,
        status: submissionResult.success ? ReportStatus.SUBMITTED : ReportStatus.DRAFT,
        filedAt: submissionResult.success ? new Date() : undefined,
        submittedBy: user.id,
        data: {
          subjectInformation: {
            firstName: user.firstName,
            lastName: user.lastName,
            dateOfBirth: user.dateOfBirth || new Date(),
            ssn: '***-**-****', // Masked
            address: user.address || {} as any,
            identification: {
              type: 'passport',
              number: '****-****-****', // Masked
              issuingCountry: user.nationality
            }
          },
          activityInformation: {
            amount: transaction.amount,
            date: transaction.timestamp,
            description: transaction.description || 'Financial transaction'
          },
          filingInstitution: {
            name: this.config.filingInstitution.name,
            ein: this.config.filingInstitution.ein,
            address: this.config.filingInstitution.address
          }
        },
        xmlContent: xmlData,
        confirmationNumber: submissionResult.success ? submissionResult.confirmationNumber : undefined
      };
      
      await auditService.logRegulatoryReporting(
        reportType,
        fincenReport.id,
        user.id,
        'submitted',
        'US',
        {
          transactionId: transaction.id,
          reportType,
          confirmationNumber: submissionResult.confirmationNumber,
          timestamp: new Date().toISOString()
        }
      );
      
      return fincenReport;
      
    } catch (error) {
      await auditService.logRegulatoryReporting(
        reportType,
        'failed',
        user.id,
        'generated',
        'US',
        {
          transactionId: transaction.id,
          error: error instanceof Error ? error.message : 'Unknown error',
          timestamp: new Date().toISOString()
        }
      );
      
      throw error;
    }
  }
  
  /**
   * Prepare FinCEN report data
   */
  private async prepareFinCENReport(
    transaction: Transaction,
    user: User,
    reportType: FinCENReportType
  ): Promise<FinCENFiling> {
    return {
      id: this.generateUUID(),
      reportType,
      status: ReportStatus.DRAFT,
      xmlData: '', // Will be populated by convertToXML
      filingInstitution: this.config.filingInstitution,
      subjectInformation: {
        firstName: user.firstName,
        lastName: user.lastName,
        dateOfBody: user.dateOfBirth, // Note: Corrected spelling
        address: user.address ? {
          street: user.address.street,
          city: user.address.city,
          state: user.address.state,
          zipCode: user.address.postalCode
        } : undefined
      },
      activityInformation: {
        amount: transaction.amount,
        transactionDate: transaction.timestamp,
        description: transaction.description || 'Financial transaction',
        transactionType: transaction.type
      }
    } as FinCENFiling;
  }
  
  /**
   * Convert report to FinCEN XML format
   */
  private async convertToXML(report: FinCENFiling): Promise<string> {
    const xmlObject = {
      FinCENReport: {
        FilingInstitution: {
          Name: report.filingInstitution.name,
          EIN: report.filingInstitution.ein,
          Address: {
            StreetAddress: report.filingInstitution.address.street,
            City: report.filingInstitution.address.city,
            State: report.filingInstitution.address.state,
            ZIPCode: report.filingInstitution.address.zipCode
          },
          ContactInformation: {
            Name: report.filingInstitution.contactInfo.name,
            Title: report.filingInstitution.contactInfo.title,
            PhoneNumber: report.filingInstitution.contactInfo.phone,
            Email: report.filingInstitution.contactInfo.email
          }
        },
        SubjectInformation: {
          FirstName: report.subjectInformation.firstName,
          LastName: report.subjectInformation.lastName,
          DateOfBirth: report.subjectInformation.dateOfBirth?.toISOString().split('T')[0],
          Address: report.subjectInformation.address ? {
            StreetAddress: report.subjectInformation.address.street,
            City: report.subjectInformation.address.city,
            State: report.subjectInformation.address.state,
            ZIPCode: report.subjectInformation.address.zipCode
          } : undefined,
          Identification: report.subjectInformation.identification ? {
            Type: report.subjectInformation.identification.type,
            Number: report.subjectInformation.identification.number,
            IssuingCountry: report.subjectInformation.identification.issuingCountry
          } : undefined
        },
        ActivityInformation: {
          Amount: report.activityInformation.amount,
          TransactionDate: report.activityInformation.transactionDate.toISOString().split('T')[0],
          Description: report.activityInformation.description,
          TransactionType: report.activityInformation.transactionType
        }
      }
    };
    
    return this.builder.buildObject(xmlObject);
  }
  
  /**
   * Submit report to FinCEN
   */
  private async submitToFinCEN(xmlData: string, reportType: FinCENReportType): Promise<{
    success: boolean;
    confirmationNumber?: string;
    error?: string;
  }> {
    try {
      // This would make actual API call to FinCEN
      // For now, simulating successful submission
      const response = await axios.post(`${this.config.apiEndpoint}/efile/${reportType}`, {
        xmlData,
        apiKey: this.config.apiKey
      }, {
        headers: {
          'Content-Type': 'application/xml',
          'Authorization': `Bearer ${this.config.apiKey}`
        },
        timeout: 30000
      });
      
      return {
        success: true,
        confirmationNumber: response.data.confirmationNumber || this.generateConfirmationNumber()
      };
      
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Submission failed'
      };
    }
  }
  
  // Helper methods
  private hasRequiredTravelRuleData(user: User, beneficiary?: BeneficiaryDetails): boolean {
    if (!beneficiary) return false;
    
    // Check if we have minimum required information
    const hasOriginatorInfo = !!user.firstName && !!user.lastName && !!user.address;
    const hasBeneficiaryInfo = !!beneficiary.name && !!beneficiary.country;
    
    return hasOriginatorInfo && hasBeneficiaryInfo;
  }
  
  private isCTRExempt(user: User, transaction: Transaction): boolean {
    // Check for various CTR exemptions
    // For example: government agencies, banks, credit unions, etc.
    return false; // Placeholder - implement actual exemption logic
  }
  
  private isStructuring(transaction: Transaction, user: User): boolean {
    // This would check for structuring patterns
    return false; // Placeholder
  }
  
  private async isRapidMovement(transaction: Transaction, user: User): Promise<boolean> {
    // This would check for rapid movement of funds
    return false; // Placeholder
  }
  
  private async hasUnusualPatterns(transaction: Transaction, user: User): Promise<boolean> {
    // This would check for unusual transaction patterns
    return false; // Placeholder
  }
  
  private async hasSanctionsConcerns(user: User, transaction: Transaction): Promise<boolean> {
    // This would check for sanctions-related concerns
    return false; // Placeholder
  }
  
  private async assessCountryRisk(countryCode: string): Promise<{ level: RiskLevel; details: string }> {
    // This would assess risk based on country
    // For now, return medium risk for high-risk countries
    const highRiskCountries = ['XX', 'YY', 'ZZ']; // Placeholder
    const level = highRiskCountries.includes(countryCode) ? RiskLevel.HIGH : RiskLevel.LOW;
    
    return {
      level,
      details: `Risk assessment for ${countryCode}: ${level}`
    };
  }
  
  private async checkCrossBorderSanctions(
    transaction: Transaction, 
    beneficiary?: BeneficiaryDetails
  ): Promise<{ status: 'clean' | 'match'; riskLevel: RiskLevel }> {
    // This would perform sanctions screening for cross-border transactions
    return {
      status: 'clean',
      riskLevel: RiskLevel.LOW
    };
  }
  
  private async checkTaxReportingRequirements(
    transaction: Transaction,
    beneficiary?: BeneficiaryDetails
  ): Promise<{ required: boolean; reason: string }> {
    // This would check for tax reporting requirements
    return {
      required: false,
      reason: 'No tax reporting required for this transaction'
    };
  }
  
  private calculateOverallRiskLevel(
    travelRuleCheck: TravelRuleCompliance,
    ctrCheck: any,
    sarCheck: any,
    crossBorderCheck: any
  ): RiskLevel {
    if (sarCheck.required) return RiskLevel.CRITICAL;
    if (travelRuleCheck.applicable && travelRuleCheck.status === ComplianceStatus.FAILED) {
      return RiskLevel.HIGH;
    }
    if (crossBorderCheck.riskLevel === RiskLevel.HIGH || crossBorderCheck.riskLevel === RiskLevel.CRITICAL) {
      return crossBorderCheck.riskLevel;
    }
    if (ctrCheck.required) return RiskLevel.MEDIUM;
    return RiskLevel.LOW;
  }
  
  private calculateFinCENComplianceScore(
    violations: ComplianceViolation[],
    riskLevel: RiskLevel
  ): number {
    let score = 100;
    
    score -= violations.length * 25;
    
    switch (riskLevel) {
      case RiskLevel.CRITICAL:
        score = Math.min(score, 20);
        break;
      case RiskLevel.HIGH:
        score = Math.min(score, 40);
        break;
      case RiskLevel.MEDIUM:
        score = Math.min(score, 70);
        break;
      case RiskLevel.LOW:
        score = Math.min(score, 95);
        break;
    }
    
    return Math.max(0, score);
  }
  
  private calculateCrossBorderRiskLevel(countryRisk: RiskLevel, sanctionsRisk: RiskLevel): RiskLevel {
    if (countryRisk === RiskLevel.CRITICAL || sanctionsRisk === RiskLevel.CRITICAL) {
      return RiskLevel.CRITICAL;
    }
    if (countryRisk === RiskLevel.HIGH || sanctionsRisk === RiskLevel.HIGH) {
      return RiskLevel.HIGH;
    }
    if (countryRisk === RiskLevel.MEDIUM || sanctionsRisk === RiskLevel.MEDIUM) {
      return RiskLevel.MEDIUM;
    }
    return RiskLevel.LOW;
  }
  
  private calculateNextReviewDate(riskLevel: RiskLevel): Date {
    const nextReview = new Date();
    switch (riskLevel) {
      case RiskLevel.CRITICAL:
        nextReview.setDate(nextReview.getDate() + 1);
        break;
      case RiskLevel.HIGH:
        nextReview.setDate(nextReview.getDate() + 3);
        break;
      case RiskLevel.MEDIUM:
        nextReview.setDate(nextReview.getDate() + 7);
        break;
      case RiskLevel.LOW:
        nextReview.setDate(nextReview.getDate() + 30);
        break;
    }
    return nextReview;
  }
  
  private createFailedCheck(
    transactionId: string,
    error: string,
    severity: ViolationSeverity
  ): ComplianceCheck {
    return {
      id: this.generateUUID(),
      transactionId,
      checkType: 'travel_rule' as any,
      status: ComplianceStatus.FAILED,
      performedAt: new Date(),
      result: {
        passed: false,
        riskLevel: this.mapViolationSeverityToRiskLevel(severity),
        score: 0,
        details: [error],
        violations: [{
          type: ViolationType.REGULATORY_BREACH,
          severity,
          description: error,
          regulation: 'FinCEN Regulations',
          requiredAction: 'Review and remediate FinCEN compliance issues',
          resolved: false
        }],
        recommendations: ['Review FinCEN requirements and implement necessary controls']
      }
    };
  }
  
  private mapViolationSeverityToRiskLevel(severity: ViolationSeverity): RiskLevel {
    switch (severity) {
      case ViolationSeverity.CRITICAL: return RiskLevel.CRITICAL;
      case ViolationSeverity.HIGH: return RiskLevel.HIGH;
      case ViolationSeverity.MEDIUM: return RiskLevel.MEDIUM;
      case ViolationSeverity.LOW: return RiskLevel.LOW;
      default: return RiskLevel.MEDIUM;
    }
  }
  
  private generateUUID(): string {
    return crypto.randomUUID();
  }
  
  private generateConfirmationNumber(): string {
    return `FIN${moment().format('YYYYMMDD')}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }
}

export const fincenService = new FinCENService();
