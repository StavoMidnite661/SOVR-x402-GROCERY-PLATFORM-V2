import axios from 'axios';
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
  FCAReport,
  FCAReportType,
  ReportStatus,
  User,
  FCAAmendment,
  DateRange
} from '@/types';
import * as crypto from 'crypto';

interface FCAFiling {
  id: string;
  reportType: FCAReportType;
  status: ReportStatus;
  reportingPeriod: DateRange;
  submittedAt?: Date;
  confirmationNumber?: string;
  data: FCAReportData;
  amendmentHistory: FCAAmendment[];
}

interface FCAReportData {
  firmReferenceNumber: string;
  submissionType: 'initial' | 'regular' | 'ad hoc';
  reportingPeriod: {
    startDate: Date;
    endDate: Date;
  };
  businessMetrics: {
    customerCount: number;
    transactionVolume: number;
    averageTransactionValue: number;
    highRiskCustomers: number;
    suspiciousActivityReports: number;
  };
  complianceMetrics: {
    complianceScore: number;
    auditFindings: number;
    regulatoryBreaches: number;
    remediationActions: number;
  };
  riskManagement: {
    operationalRisk: RiskLevel;
    marketRisk: RiskLevel;
    creditRisk: RiskLevel;
    liquidityRisk: RiskLevel;
  };
  financialCrime: {
    amlViolations: number;
    sanctionsBreaches: number;
    fraudCases: number;
    cyberSecurityIncidents: number;
  };
}

interface FCAComplianceCheck {
  area: FCAComplianceArea;
  status: ComplianceStatus;
  riskLevel: RiskLevel;
  findings: FCAFinding[];
  recommendations: string[];
  nextReviewDate: Date;
  dueDate?: Date;
}

interface FCAFinding {
  id: string;
  area: FCAComplianceArea;
  severity: ViolationSeverity;
  description: string;
  regulation: string;
  impact: string;
  remediation: string;
  deadline?: Date;
  assignedTo?: string;
  status: 'open' | 'in_progress' | 'resolved' | 'overdue';
}

enum FCAComplianceArea {
  AUTHORISATION = 'authorisation',
  CONDUCT_OF_BUSINESS = 'conduct_of_business',
  CLIENT_MONEY = 'client_money',
  FINANCIAL_CRIME = 'financial_crime',
  MARKET_ABUSE = 'market_abuse',
  CONSUMER_PROTECTION = 'consumer_protection',
  COMPETITION = 'competition',
  REPORTING = 'reporting',
  GOVERNANCE = 'governance',
  RISK_MANAGEMENT = 'risk_management'
}

interface FCARequirement {
  area: FCAComplianceArea;
  regulation: string;
  description: string;
  mandatory: boolean;
  reportingFrequency: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annually' | 'ad_hoc';
  dueDate?: Date;
  dataRequirements: string[];
}

export class FCAService {
  private config: {
    apiEndpoint: string;
    apiKey: string;
    firmReferenceNumber: string;
    submissionFrequency: string;
  };
  private requirements: FCARequirement[];
  
  constructor() {
    this.config = {
      apiEndpoint: process.env.FCA_API_ENDPOINT || 'https://api.fca.gov.uk',
      apiKey: process.env.FCA_API_KEY || '',
      firmReferenceNumber: process.env.FCA_FIRM_REFERENCE || '123456',
      submissionFrequency: process.env.FCA_SUBMISSION_FREQUENCY || 'monthly'
    };
    
    this.requirements = this.initializeFCARequirements();
  }
  
  private initializeFCARequirements(): FCARequirement[] {
    return [
      {
        area: FCAComplianceArea.AUTHORISATION,
        regulation: 'FSMA 2000',
        description: 'Maintain appropriate authorization to conduct regulated activities',
        mandatory: true,
        reportingFrequency: 'annually',
        dataRequirements: [
          'activities_conducted',
          'changes_to_permissions',
          'regulatory_circumstances'
        ]
      },
      {
        area: FCAComplianceArea.CONDUCT_OF_BUSINESS,
        regulation: 'COBS',
        description: 'Compliance with conduct of business rules',
        mandatory: true,
        reportingFrequency: 'monthly',
        dataRequirements: [
          'client_complaints',
          'conduct_risk_indicators',
          'treatment_of_clients'
        ]
      },
      {
        area: FCAComplianceArea.FINANCIAL_CRIME,
        regulation: 'SYSC 6.1.1R',
        description: 'Money laundering and terrorist financing prevention',
        mandatory: true,
        reportingFrequency: 'monthly',
        dueDate: moment().add(1, 'month').toDate(),
        dataRequirements: [
          'suspicious_activity_reports',
          'staff_training_records',
          'aml_systems_effectiveness'
        ]
      },
      {
        area: FCAComplianceArea.MARKET_ABUSE,
        regulation: 'MAR',
        description: 'Market abuse regulation compliance',
        mandatory: true,
        reportingFrequency: 'ad_hoc',
        dataRequirements: [
          'insider_dealing_alerts',
          'market_manipulation_alerts',
          'suspicious_orders'
        ]
      },
      {
        area: FCAComplianceArea.REPORTING,
        regulation: 'SUP 16',
        description: 'Regulatory reporting requirements',
        mandatory: true,
        reportingFrequency: 'monthly',
        dataRequirements: [
          'financial_information',
          'capital_requirements',
          'operational_risk'
        ]
      },
      {
        area: FCAComplianceArea.CLIENT_MONEY,
        regulation: 'CASS',
        description: 'Client money and assets rules',
        mandatory: true,
        reportingFrequency: 'monthly',
        dataRequirements: [
          'client_money_held',
          'reconciliation_records',
          'third_party_appointments'
        ]
      }
    ];
  }
  
  /**
   * Conduct FCA compliance check for transaction
   */
  public async conductFCAComplianceCheck(
    transaction: Transaction,
    user: User
  ): Promise<ComplianceCheck> {
    const startTime = Date.now();
    
    try {
      // 1. Check authorization status
      const authorizationCheck = await this.checkAuthorization(user);
      
      // 2. Check conduct of business rules
      const conductCheck = await this.checkConductOfBusiness(transaction, user);
      
      // 3. Check financial crime compliance
      const financialCrimeCheck = await this.checkFinancialCrimeCompliance(transaction, user);
      
      // 4. Check client protection requirements
      const clientProtectionCheck = await this.checkClientProtection(transaction, user);
      
      // 5. Check market abuse surveillance
      const marketAbuseCheck = await this.checkMarketAbuse(transaction, user);
      
      // 6. Check client money rules
      const clientMoneyCheck = await this.checkClientMoneyRules(transaction, user);
      
      // 7. Determine overall compliance status
      const checks: FCAComplianceCheck[] = [
        authorizationCheck,
        conductCheck,
        financialCrimeCheck,
        clientProtectionCheck,
        marketAbuseCheck,
        clientMoneyCheck
      ];
      
      const violations: ComplianceViolation[] = [];
      const details: string[] = [];
      const recommendations: string[] = [];
      
      for (const check of checks) {
        if (check.status === ComplianceStatus.FAILED) {
          violations.push({
            type: ViolationType.REGULATORY_BREACH,
            severity: check.findings[0]?.severity || ViolationSeverity.MEDIUM,
            description: check.findings.map(f => f.description).join(', '),
            regulation: check.findings[0]?.regulation || 'FCA Rules',
            requiredAction: check.recommendations.join('; '),
            deadline: check.dueDate
          });
          
          recommendations.push(...check.recommendations);
        }
        
        details.push(`${check.area}: ${check.status} - ${check.findings.length} findings`);
      }
      
      const overallRiskLevel = this.calculateOverallRiskLevel(checks);
      const score = this.calculateFCAComplianceScore(violations, overallRiskLevel);
      
      const complianceCheck: ComplianceCheck = {
        id: this.generateUUID(),
        transactionId: transaction.id,
        checkType: 'fca' as any,
        status: violations.length > 0 ? ComplianceStatus.FAILED : ComplianceStatus.PASSED,
        performedAt: new Date(),
        result: {
          passed: violations.length === 0,
          riskLevel: overallRiskLevel,
          score,
          details,
          violations,
          recommendations,
          nextReviewDate: this.calculateNextReviewDate(overallRiskLevel)
        }
      };
      
      // 8. Log compliance check
      await auditService.logComplianceEvent(
        'FCA_CHECK_COMPLETED',
        user.id,
        'fca' as any,
        {
          transactionId: transaction.id,
          checkId: complianceCheck.id,
          failedChecks: checks.filter(c => c.status === ComplianceStatus.FAILED).length,
          totalFindings: checks.reduce((sum, c) => sum + c.findings.length, 0),
          processingTime: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        violations.some(v => v.severity === ViolationSeverity.CRITICAL) 
          ? ViolationSeverity.CRITICAL 
          : violations.length > 0 
            ? ViolationSeverity.HIGH 
            : ViolationSeverity.MEDIUM,
        transaction.id
      );
      
      return complianceCheck;
      
    } catch (error) {
      await auditService.logComplianceEvent(
        'FCA_CHECK_ERROR',
        user.id,
        'fca' as any,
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
        `FCA check failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        ViolationSeverity.HIGH
      );
    }
  }
  
  /**
   * Generate FCA regulatory report
   */
  public async generateFCAReport(
    reportType: FCAReportType,
    reportingPeriod: DateRange,
    data: Partial<FCAReportData> = {}
  ): Promise<FCAReport> {
    try {
      // 1. Collect required data for report type
      const reportData = await this.collectReportData(reportType, reportingPeriod, data);
      
      // 2. Validate report data
      const validation = this.validateReportData(reportType, reportData);
      if (!validation.isValid) {
        throw new Error(`Report validation failed: ${validation.errors?.join(', ')}`);
      }
      
      // 3. Create FCA report
      const fcaReport: FCAReport = {
        id: this.generateUUID(),
        type: reportType,
        reportingPeriod,
        status: ReportStatus.DRAFT,
        data: reportData,
        submittedAt: undefined,
        confirmationNumber: undefined,
        amendments: []
      };
      
      // 4. Submit to FCA
      const submissionResult = await this.submitToFCA(fcaReport);
      
      if (submissionResult.success) {
        fcaReport.status = ReportStatus.SUBMITTED;
        fcaReport.submittedAt = new Date();
        fcaReport.confirmationNumber = submissionResult.confirmationNumber;
        
        await auditService.logRegulatoryReporting(
          reportType,
          fcaReport.id,
          'system',
          'submitted',
          'UK',
          {
            confirmationNumber: submissionResult.confirmationNumber,
            reportingPeriod: `${reportingPeriod.startDate.toISOString()} to ${reportingPeriod.endDate.toISOString()}`,
            timestamp: new Date().toISOString()
          }
        );
      }
      
      return fcaReport;
      
    } catch (error) {
      await auditService.logRegulatoryReporting(
        reportType,
        'failed',
        'system',
        'generated',
        'UK',
        {
          error: error instanceof Error ? error.message : 'Unknown error',
          reportingPeriod: `${reportingPeriod.startDate.toISOString()} to ${reportingPeriod.endDate.toISOString()}`,
          timestamp: new Date().toISOString()
        }
      );
      
      throw error;
    }
  }
  
  /**
   * Check authorization status
   */
  private async checkAuthorization(user: User): Promise<FCAComplianceCheck> {
    const findings: FCAFinding[] = [];
    
    // Check if user is authorized to conduct transactions
    // This would check against FCA authorization database
    const isAuthorized = true; // Placeholder
    
    if (!isAuthorized) {
      findings.push({
        id: this.generateUUID(),
        area: FCAComplianceArea.AUTHORISATION,
        severity: ViolationSeverity.HIGH,
        description: 'Customer not authorized for requested transaction type',
        regulation: 'FSMA 2000',
        impact: 'Regulatory breach',
        remediation: 'Verify customer authorization before proceeding',
        status: 'open'
      });
    }
    
    return {
      area: FCAComplianceArea.AUTHORISATION,
      status: findings.length === 0 ? ComplianceStatus.PASSED : ComplianceStatus.FAILED,
      riskLevel: findings.length > 0 ? RiskLevel.HIGH : RiskLevel.LOW,
      findings,
      recommendations: findings.length > 0 ? ['Verify customer authorization status'] : [],
      nextReviewDate: moment().add(1, 'year').toDate()
    };
  }
  
  /**
   * Check conduct of business rules
   */
  private async checkConductOfBusiness(
    transaction: Transaction,
    user: User
  ): Promise<FCAComplianceCheck> {
    const findings: FCAFinding[] = [];
    
    // Check fair treatment of customers
    if (transaction.amount > await this.getCustomerLimit(user)) {
      findings.push({
        id: this.generateUUID(),
        area: FCAComplianceArea.CONDUCT_OF_BUSINESS,
        severity: ViolationSeverity.MEDIUM,
        description: 'Transaction exceeds customer capability',
        regulation: 'COBS 2.1.1R',
        impact: 'Potential customer harm',
        remediation: 'Verify customer suitability and risk tolerance',
        status: 'open'
      });
    }
    
    // Check disclosure requirements
    const disclosureRequired = await this.checkDisclosureRequirements(transaction);
    if (!disclosureRequired) {
      findings.push({
        id: this.generateUUID(),
        area: FCAComplianceArea.CONDUCT_OF_BUSINESS,
        severity: ViolationSeverity.MEDIUM,
        description: 'Insufficient disclosure to customer',
        regulation: 'COBS 14.3.1R',
        impact: 'Customer detriment',
        remediation: 'Provide required disclosure information',
        status: 'open'
      });
    }
    
    return {
      area: FCAComplianceArea.CONDUCT_OF_BUSINESS,
      status: findings.length === 0 ? ComplianceStatus.PASSED : ComplianceStatus.FAILED,
      riskLevel: findings.length > 0 ? RiskLevel.MEDIUM : RiskLevel.LOW,
      findings,
      recommendations: findings.length > 0 ? ['Review conduct of business procedures'] : [],
      nextReviewDate: moment().add(1, 'month').toDate()
    };
  }
  
  /**
   * Check financial crime compliance
   */
  private async checkFinancialCrimeCompliance(
    transaction: Transaction,
    user: User
  ): Promise<FCAComplianceCheck> {
    const findings: FCAFinding[] = [];
    
    // This would integrate with AML/KYC service
    const amlCheckPassed = true; // Placeholder
    
    if (!amlCheckPassed) {
      findings.push({
        id: this.generateUUID(),
        area: FCAComplianceArea.FINANCIAL_CRIME,
        severity: ViolationSeverity.HIGH,
        description: 'AML compliance check failed',
        regulation: 'SYSC 6.1.1R',
        impact: 'Money laundering risk',
        remediation: 'Enhanced due diligence required',
        status: 'open'
      });
    }
    
    // Check sanctions compliance
    const sanctionsCheck = await this.checkSanctionsCompliance(user, transaction);
    if (sanctionsCheck.flagged) {
      findings.push({
        id: this.generateUUID(),
        area: FCAComplianceArea.FINANCIAL_CRIME,
        severity: ViolationSeverity.CRITICAL,
        description: sanctionsCheck.reason,
        regulation: 'International Sanctions Regulations',
        impact: 'Regulatory breach',
        remediation: 'Do not proceed with transaction',
        status: 'open'
      });
    }
    
    return {
      area: FCAComplianceArea.FINANCIAL_CRIME,
      status: findings.length === 0 ? ComplianceStatus.PASSED : ComplianceStatus.FAILED,
      riskLevel: findings.some(f => f.severity === ViolationSeverity.CRITICAL) 
        ? RiskLevel.CRITICAL 
        : findings.length > 0 
          ? RiskLevel.HIGH 
          : RiskLevel.LOW,
      findings,
      recommendations: findings.length > 0 ? ['Review financial crime controls'] : [],
      nextReviewDate: moment().add(1, 'month').toDate()
    };
  }
  
  /**
   * Check client protection requirements
   */
  private async checkClientProtection(
    transaction: Transaction,
    user: User
  ): Promise<FCAComplianceCheck> {
    const findings: FCAFinding[] = [];
    
    // Check client categorisation
    const clientCategory = await this.determineClientCategory(user);
    if (clientCategory === 'retail' && transaction.amount > 10000) {
      findings.push({
        id: this.generateUUID(),
        area: FCAComplianceArea.CONSUMER_PROTECTION,
        severity: ViolationSeverity.MEDIUM,
        description: 'High-value transaction for retail client requires additional protections',
        regulation: 'COBS 5',
        impact: 'Consumer harm risk',
        remediation: 'Apply appropriate retail client protections',
        status: 'open'
      });
    }
    
    return {
      area: FCAComplianceArea.CONSUMER_PROTECTION,
      status: findings.length === 0 ? ComplianceStatus.PASSED : ComplianceStatus.FAILED,
      riskLevel: findings.length > 0 ? RiskLevel.MEDIUM : RiskLevel.LOW,
      findings,
      recommendations: findings.length > 0 ? ['Review client protection measures'] : [],
      nextReviewDate: moment().add(3, 'months').toDate()
    };
  }
  
  /**
   * Check market abuse surveillance
   */
  private async checkMarketAbuse(
    transaction: Transaction,
    user: User
  ): Promise<FCAComplianceCheck> {
    const findings: FCAFinding[] = [];
    
    // This would check for potential market abuse patterns
    // For example: insider dealing, market manipulation
    const marketAbuseFlag = false; // Placeholder
    
    if (marketAbuseFlag) {
      findings.push({
        id: this.generateUUID(),
        area: FCAComplianceArea.MARKET_ABUSE,
        severity: ViolationSeverity.HIGH,
        description: 'Potential market abuse detected',
        regulation: 'MAR',
        impact: 'Market integrity risk',
        remediation: 'Investigate potential market abuse and report to FCA',
        status: 'open'
      });
    }
    
    return {
      area: FCAComplianceArea.MARKET_ABUSE,
      status: findings.length === 0 ? ComplianceStatus.PASSED : ComplianceStatus.FAILED,
      riskLevel: findings.length > 0 ? RiskLevel.HIGH : RiskLevel.LOW,
      findings,
      recommendations: findings.length > 0 ? ['Review market abuse surveillance systems'] : [],
      nextReviewDate: moment().add(1, 'week').toDate()
    };
  }
  
  /**
   * Check client money rules
   */
  private async checkClientMoneyRules(
    transaction: Transaction,
    user: User
  ): Promise<FCAComplianceCheck> {
    const findings: FCAFinding[] = [];
    
    // Check if transaction involves client money
    const involvesClientMoney = await this.involvesClientMoney(transaction);
    
    if (involvesClientMoney) {
      // Check CASS compliance
      const cassCompliant = await this.checkCASSCompliance(transaction);
      
      if (!cassCompliant) {
        findings.push({
          id: this.generateUUID(),
          area: FCAComplianceArea.CLIENT_MONEY,
          severity: ViolationSeverity.HIGH,
          description: 'CASS compliance issues detected',
          regulation: 'CASS',
          impact: 'Client asset protection risk',
          remediation: 'Remediate CASS compliance issues immediately',
          status: 'open'
        });
      }
    }
    
    return {
      area: FCAComplianceArea.CLIENT_MONEY,
      status: findings.length === 0 ? ComplianceStatus.PASSED : ComplianceStatus.FAILED,
      riskLevel: findings.length > 0 ? RiskLevel.HIGH : RiskLevel.LOW,
      findings,
      recommendations: findings.length > 0 ? ['Review client money procedures'] : [],
      nextReviewDate: moment().add(1, 'month').toDate()
    };
  }
  
  /**
   * Collect report data for FCA reporting
   */
  private async collectReportData(
    reportType: FCAReportType,
    reportingPeriod: DateRange,
    providedData: Partial<FCAReportData>
  ): Promise<FCAReportData> {
    const baseData: FCAReportData = {
      firmReferenceNumber: this.config.firmReferenceNumber,
      submissionType: 'regular',
      reportingPeriod: {
        startDate: reportingPeriod.startDate,
        endDate: reportingPeriod.endDate
      },
      businessMetrics: {
        customerCount: providedData.businessMetrics?.customerCount || 0,
        transactionVolume: providedData.businessMetrics?.transactionVolume || 0,
        averageTransactionValue: providedData.businessMetrics?.averageTransactionValue || 0,
        highRiskCustomers: providedData.businessMetrics?.highRiskCustomers || 0,
        suspiciousActivityReports: providedData.businessMetrics?.suspiciousActivityReports || 0
      },
      complianceMetrics: {
        complianceScore: providedData.complianceMetrics?.complianceScore || 0,
        auditFindings: providedData.complianceMetrics?.auditFindings || 0,
        regulatoryBreaches: providedData.complianceMetrics?.regulatoryBreaches || 0,
        remediationActions: providedData.complianceMetrics?.remediationActions || 0
      },
      riskManagement: {
        operationalRisk: providedData.riskManagement?.operationalRisk || RiskLevel.LOW,
        marketRisk: providedData.riskManagement?.marketRisk || RiskLevel.LOW,
        creditRisk: providedData.riskManagement?.creditRisk || RiskLevel.LOW,
        liquidityRisk: providedData.riskManagement?.liquidityRisk || RiskLevel.LOW
      },
      financialCrime: {
        amlViolations: providedData.financialCrime?.amlViolations || 0,
        sanctionsBreaches: providedData.financialCrime?.sanctionsBreaches || 0,
        fraudCases: providedData.financialCrime?.fraudCases || 0,
        cyberSecurityIncidents: providedData.financialCrime?.cyberSecurityIncidents || 0
      }
    };
    
    return baseData;
  }
  
  /**
   * Validate report data
   */
  private validateReportData(
    reportType: FCAReportType,
    data: FCAReportData
  ): { isValid: boolean; errors?: string[] } {
    const errors: string[] = [];
    
    // Basic validation
    if (!data.firmReferenceNumber) {
      errors.push('Firm reference number is required');
    }
    
    if (!data.reportingPeriod.startDate || !data.reportingPeriod.endDate) {
      errors.push('Reporting period is required');
    }
    
    if (data.reportingPeriod.startDate >= data.reportingPeriod.endDate) {
      errors.push('Reporting period start date must be before end date');
    }
    
    // Type-specific validation
    switch (reportType) {
      case FCAReportType.CONFIRMATION:
        if (!data.businessMetrics.customerCount && !data.businessMetrics.transactionVolume) {
          errors.push('Business metrics are required for confirmation reports');
        }
        break;
      case FCAReportType.AUDIT:
        if (!data.complianceMetrics.auditFindings) {
          errors.push('Audit findings are required for audit reports');
        }
        break;
      case FCAReportType.MONITORING:
        if (!data.riskManagement) {
          errors.push('Risk management data is required for monitoring reports');
        }
        break;
    }
    
    return {
      isValid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined
    };
  }
  
  /**
   * Submit report to FCA
   */
  private async submitToFCA(report: FCAReport): Promise<{
    success: boolean;
    confirmationNumber?: string;
    error?: string;
  }> {
    try {
      // This would make actual API call to FCA
      const response = await axios.post(`${this.config.apiEndpoint}/reporting/submit`, {
        reportId: report.id,
        type: report.type,
        data: report.data,
        apiKey: this.config.apiKey
      }, {
        headers: {
          'Content-Type': 'application/json',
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
  private async getCustomerLimit(user: User): Promise<number> {
    // This would determine customer limits based on profile
    return 10000; // Placeholder
  }
  
  private async checkDisclosureRequirements(transaction: Transaction): Promise<boolean> {
    // This would check disclosure requirements
    return true; // Placeholder
  }
  
  private async checkSanctionsCompliance(user: User, transaction: Transaction): Promise<{
    flagged: boolean;
    reason: string;
  }> {
    // This would check sanctions compliance
    return {
      flagged: false,
      reason: ''
    };
  }
  
  private async determineClientCategory(user: User): Promise<'retail' | 'professional' | 'eligible_counterparty'> {
    // This would determine client category
    return 'retail'; // Placeholder
  }
  
  private async involvesClientMoney(transaction: Transaction): Promise<boolean> {
    // This would check if transaction involves client money
    return false; // Placeholder
  }
  
  private async checkCASSCompliance(transaction: Transaction): Promise<boolean> {
    // This would check CASS compliance
    return true; // Placeholder
  }
  
  private calculateOverallRiskLevel(checks: FCAComplianceCheck[]): RiskLevel {
    const criticalCount = checks.filter(c => c.riskLevel === RiskLevel.CRITICAL).length;
    const highCount = checks.filter(c => c.riskLevel === RiskLevel.HIGH).length;
    const mediumCount = checks.filter(c => c.riskLevel === RiskLevel.MEDIUM).length;
    
    if (criticalCount > 0) return RiskLevel.CRITICAL;
    if (highCount > 0) return RiskLevel.HIGH;
    if (mediumCount > 0) return RiskLevel.MEDIUM;
    return RiskLevel.LOW;
  }
  
  private calculateFCAComplianceScore(
    violations: ComplianceViolation[],
    riskLevel: RiskLevel
  ): number {
    let score = 100;
    
    score -= violations.length * 20;
    
    switch (riskLevel) {
      case RiskLevel.CRITICAL:
        score = Math.min(score, 25);
        break;
      case RiskLevel.HIGH:
        score = Math.min(score, 50);
        break;
      case RiskLevel.MEDIUM:
        score = Math.min(score, 75);
        break;
      case RiskLevel.LOW:
        score = Math.min(score, 95);
        break;
    }
    
    return Math.max(0, score);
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
      checkType: 'fca' as any,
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
          regulation: 'FCA Rules',
          requiredAction: 'Review and remediate FCA compliance issues',
          resolved: false
        }],
        recommendations: ['Review FCA requirements and implement necessary controls']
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
    return `FCA${moment().format('YYYYMMDD')}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }
}

export const fcaService = new FCAService();
