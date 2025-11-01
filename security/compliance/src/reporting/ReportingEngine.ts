import { DatabaseManager } from '../database/DatabaseManager';
import { AuditTrailManager } from '../auditing/AuditTrailManager';
import { EventEmitter } from 'events';
import * as xml2js from 'xml2js';
import { XMLBuilder } from 'fast-xml-parser';
import * as fs from 'fs';
import * as path from 'path';

export interface ReportTemplate {
  id: string;
  name: string;
  description: string;
  framework: string;
  regulatoryAuthority: string;
  jurisdiction: string;
  frequency: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual' | 'ad-hoc';
  format: 'JSON' | 'XML' | 'CSV' | 'PDF' | 'XBRL';
  schema: any;
  validationRules: ValidationRule[];
  mappings: FieldMapping[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ValidationRule {
  field: string;
  type: 'required' | 'format' | 'range' | 'custom';
  constraint: any;
  message: string;
}

export interface FieldMapping {
  source: string;
  target: string;
  transformation?: string;
  defaultValue?: any;
}

export interface Report {
  id: string;
  templateId: string;
  name: string;
  status: 'DRAFT' | 'GENERATING' | 'COMPLETED' | 'FAILED' | 'SUBMITTED';
  period: {
    startDate: Date;
    endDate: Date;
  };
  data: any;
  metadata: {
    generatedAt: Date;
    generatedBy: string;
    validationResults: ValidationResult[];
    submissionDeadline?: Date;
    regulatoryReference?: string;
    jurisdiction: string;
  };
  files: ReportFile[];
  auditTrail: string[];
}

export interface ReportFile {
  id: string;
  filename: string;
  format: string;
  size: number;
  content: Buffer;
  generatedAt: Date;
}

export interface ValidationResult {
  field?: string;
  status: 'PASSED' | 'FAILED' | 'WARNING';
  message: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
}

export class ReportingEngine extends EventEmitter {
  private databaseManager: DatabaseManager;
  private auditTrailManager: AuditTrailManager;
  private templates: Map<string, ReportTemplate> = new Map();
  private activeReports: Map<string, Report> = new Map();
  private outputDirectory: string;

  constructor(databaseManager: DatabaseManager, auditTrailManager: AuditTrailManager) {
    super();
    this.databaseManager = databaseManager;
    this.auditTrailManager = auditTrailManager;
    this.outputDirectory = path.join(process.cwd(), 'reports');
    
    // Ensure output directory exists
    if (!fs.existsSync(this.outputDirectory)) {
      fs.mkdirSync(this.outputDirectory, { recursive: true });
    }
  }

  async initialize(): Promise<void> {
    console.log('🔧 Initializing Reporting Engine...');
    
    // Load report templates
    await this.loadReportTemplates();
    
    // Initialize regulatory templates
    await this.initializeRegulatoryTemplates();
    
    console.log('✅ Reporting Engine initialized');
  }

  /**
   * Generate a compliance report
   */
  async generateReport(templateId: string, parameters: any): Promise<string> {
    const template = this.templates.get(templateId);
    if (!template) {
      throw new Error(`Template ${templateId} not found`);
    }

    const reportId = this.generateReportId();
    const auditId = await this.auditTrailManager.createAuditEntry({
      action: 'REPORT_GENERATION_STARTED',
      entityType: 'REPORT',
      entityId: reportId,
      details: {
        templateId,
        templateName: template.name,
        parameters
      },
      timestamp: new Date()
    });

    try {
      // Create report record
      const report: Report = {
        id: reportId,
        templateId,
        name: `${template.name} - ${new Date().toLocaleDateString()}`,
        status: 'GENERATING',
        period: {
          startDate: parameters.startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          endDate: parameters.endDate || new Date()
        },
        data: {},
        metadata: {
          generatedAt: new Date(),
          generatedBy: 'system',
          validationResults: [],
          submissionDeadline: parameters.submissionDeadline,
          regulatoryReference: template.regulatoryAuthority,
          jurisdiction: template.jurisdiction
        },
        files: [],
        auditTrail: [auditId]
      };

      this.activeReports.set(reportId, report);

      // Generate report data
      const data = await this.generateReportData(template, report.period, parameters);
      report.data = data;

      // Validate report data
      const validationResults = await this.validateReportData(template, data);
      report.metadata.validationResults = validationResults;

      // Generate output files
      const files = await this.generateReportFiles(template, data);
      report.files = files;

      // Update report status
      report.status = 'COMPLETED';

      // Save report to database
      await this.saveReport(report);
      
      // Emit completion event
      this.emit('reportGenerated', report);

      console.log(`✅ Report generated: ${report.name}`);
      return reportId;

    } catch (error) {
      console.error(`❌ Failed to generate report:`, error);
      
      const report = this.activeReports.get(reportId);
      if (report) {
        report.status = 'FAILED';
        await this.saveReport(report);
      }

      throw error;
    }
  }

  /**
   * Generate report data based on template
   */
  private async generateReportData(template: ReportTemplate, period: any, parameters: any): Promise<any> {
    const data: any = {
      reportInfo: {
        templateId: template.id,
        templateName: template.name,
        framework: template.framework,
        jurisdiction: template.jurisdiction,
        regulatoryAuthority: template.regulatoryAuthority,
        period: {
          startDate: period.startDate.toISOString(),
          endDate: period.endDate.toISOString()
        },
        generatedAt: new Date().toISOString(),
        generatedBy: parameters.generatedBy || 'system'
      },
      content: {}
    };

    // Generate framework-specific data
    switch (template.framework) {
      case 'PCI_DSS':
        data.content = await this.generatePCIReportData(period, parameters);
        break;
      
      case 'AML':
        data.content = await this.generateAMLReportData(period, parameters);
        break;
      
      case 'SOX':
        data.content = await this.generateSOXReportData(period, parameters);
        break;
      
      case 'MICA':
        data.content = await this.generateMiCAReportData(period, parameters);
        break;
      
      default:
        data.content = await this.generateGenericReportData(period, parameters);
    }

    // Apply field mappings
    data.content = this.applyFieldMappings(data.content, template.mappings);

    return data;
  }

  private async generatePCIReportData(period: any, parameters: any): Promise<any> {
    const metrics = await this.databaseManager.getPCIMetrics(period.startDate, period.endDate);
    
    return {
      executiveSummary: {
        reportingPeriod: `${period.startDate.toISOString().split('T')[0]} to ${period.endDate.toISOString().split('T')[0]}`,
        complianceStatus: 'COMPLIANT',
        totalSystems: metrics.totalSystems,
        systemsInScope: metrics.systemsInScope,
        lastAssessmentDate: metrics.lastAssessmentDate
      },
      cardholderDataEnvironment: {
        systemsInScope: metrics.cdeSystems,
        vulnerabilityScanResults: metrics.vulnerabilityScans,
        penetrationTestResults: metrics.penetrationTests,
        complianceScore: metrics.cdeComplianceScore
      },
      accessControl: {
        totalUsers: metrics.totalUsers,
        privilegedUsers: metrics.privilegedUsers,
        mfaCompliance: metrics.mfaCompliance,
        failedLoginAttempts: metrics.failedLogins,
        accountLockouts: metrics.accountLockouts
      },
      encryption: {
        dataAtRestEncrypted: metrics.encryptionAtRest,
        dataInTransitEncrypted: metrics.encryptionInTransit,
        keyManagementCompliant: metrics.keyManagementCompliance,
        lastKeyRotation: metrics.lastKeyRotation
      },
      networkSecurity: {
        firewallRules: metrics.firewallRules,
        intrusionDetectionActive: metrics.idsActive,
        networkSegments: metrics.networkSegments,
        unauthorizedAccessAttempts: metrics.unauthorizedAccess
      },
      incidentResponse: {
        securityIncidents: metrics.securityIncidents,
        responseTime: metrics.averageResponseTime,
        containmentTime: metrics.averageContainmentTime,
        lessonsLearned: metrics.lessonsLearned
      },
      complianceRequirements: [
        {
          requirement: '1.1',
          title: 'Firewall Configuration',
          status: 'COMPLIANT',
          lastTested: metrics.lastFirewallTest
        },
        {
          requirement: '2.2',
          title: 'Vendor-Supplied Defaults',
          status: 'COMPLIANT',
          lastTested: metrics.lastDefaultsTest
        },
        {
          requirement: '3.2',
          title: 'Stored Cardholder Data Protection',
          status: 'COMPLIANT',
          lastTested: metrics.lastDataProtectionTest
        },
        {
          requirement: '4.1',
          title: 'Encrypted Transmission',
          status: 'COMPLIANT',
          lastTested: metrics.lastEncryptionTest
        },
        {
          requirement: '8.2',
          title: 'Multi-Factor Authentication',
          status: metrics.mfaCompliance >= 95 ? 'COMPLIANT' : 'NON_COMPLIANT',
          lastTested: metrics.lastMFATest
        }
      ]
    };
  }

  private async generateAMLReportData(period: any, parameters: any): Promise<any> {
    const metrics = await this.databaseManager.getAMLMetrics(period.startDate, period.endDate);
    
    return {
      executiveSummary: {
        reportingPeriod: `${period.startDate.toISOString().split('T')[0]} to ${period.endDate.toISOString().split('T')[0]}`,
        complianceStatus: metrics.complianceStatus,
        totalTransactions: metrics.totalTransactions,
        suspiciousTransactions: metrics.suspiciousTransactions,
        sarReportsFiled: metrics.sarReportsFiled
      },
      transactionMonitoring: {
        totalTransactions: metrics.totalTransactions,
        flaggedTransactions: metrics.flaggedTransactions,
        falsePositives: metrics.falsePositives,
        suspiciousPatterns: metrics.suspiciousPatterns,
        averageProcessingTime: metrics.averageProcessingTime,
        alertClosureRate: metrics.alertClosureRate
      },
      customerDueDiligence: {
        totalCustomers: metrics.totalCustomers,
        customersWithCompleteKYC: metrics.completeKYC,
        customersRequiringReview: metrics.customersRequiringReview,
        enhancedDueDiligence: metrics.enhancedDueDiligence,
        pepCustomers: metrics.pepCustomers,
        onboardingRejections: metrics.onboardingRejections
      },
      sanctionsScreening: {
        screeningsPerformed: metrics.screeningsPerformed,
        matchesFound: metrics.matchesFound,
        falsePositives: metrics.falsePositives,
        truePositives: metrics.truePositives,
        screeningAccuracy: metrics.screeningAccuracy
      },
      suspiciousActivityReporting: {
        sarReportsGenerated: metrics.sarReportsGenerated,
        sarReportsFiled: metrics.sarReportsFiled,
        overdueFilings: metrics.overdueFilings,
        averageFilingTime: metrics.averageFilingTime,
        lawEnforcementRequests: metrics.lawEnforcementRequests
      },
      regulatoryExaminations: {
        lastExamination: metrics.lastExaminationDate,
        examinationRating: metrics.examinationRating,
        findingsCount: metrics.findingsCount,
        remediationStatus: metrics.remediationStatus
      }
    };
  }

  private async generateSOXReportData(period: any, parameters: any): Promise<any> {
    const metrics = await this.databaseManager.getSOXMetrics(period.startDate, period.endDate);
    
    return {
      executiveSummary: {
        reportingPeriod: `${period.startDate.toISOString().split('T')[0]} to ${period.endDate.toISOString().split('T')[0]}`,
        complianceStatus: metrics.complianceStatus,
        internalControlRating: metrics.internalControlRating,
        materialWeaknesses: metrics.materialWeaknesses,
        significantDeficiencies: metrics.significantDeficiencies
      },
      section302Compliance: {
        ceoCertification: metrics.ceoCertification,
        cfoCertification: metrics.cfoCertification,
        disclosureControls: metrics.disclosureControls,
        internalControlCertification: metrics.internalControlCertification,
        changesInInternalControls: metrics.changesInInternalControls
      },
      section401Compliance: {
        financialStatementAccuracy: metrics.financialStatementAccuracy,
        offBalanceSheetTransactions: metrics.offBalanceSheetTransactions,
        relatedPartyTransactions: metrics.relatedPartyTransactions,
        subsequentEvents: metrics.subsequentEvents
      },
      section404Compliance: {
        managementAssessment: metrics.managementAssessment,
        auditorAttestation: metrics.auditorAttestation,
        internalControlEffectiveness: metrics.internalControlEffectiveness,
        remediationProgress: metrics.remediationProgress
      },
      itGeneralControls: {
        accessControls: metrics.accessControls,
        changeManagement: metrics.changeManagement,
        backupAndRecovery: metrics.backupAndRecovery,
        incidentManagement: metrics.incidentManagement,
        segregationOfDuties: metrics.segregationOfDuties
      },
      testingResults: {
        controlTestsPerformed: metrics.controlTestsPerformed,
        controlFailures: metrics.controlFailures,
        remediationActions: metrics.remediationActions,
        testingCoverage: metrics.testingCoverage
      }
    };
  }

  private async generateMiCAReportData(period: any, parameters: any): Promise<any> {
    const metrics = await this.databaseManager.getMiCAMetrics(period.startDate, period.endDate);
    
    return {
      executiveSummary: {
        reportingPeriod: `${period.startDate.toISOString().split('T')[0]} to ${period.endDate.toISOString().split('T')[0]}`,
        complianceStatus: metrics.complianceStatus,
        authorizationStatus: metrics.authorizationStatus,
        cryptoAssetsCovered: metrics.cryptoAssetsCovered,
        whitePapersPublished: metrics.whitePapersPublished
      },
      authorization: {
        authorizationStatus: metrics.authorizationStatus,
        applicationDate: metrics.applicationDate,
        approvalDate: metrics.approvalDate,
        conditionsMet: metrics.conditionsMet,
        ongoingObligations: metrics.ongoingObligations
      },
      cryptoAssetServices: {
        servicesAuthorized: metrics.servicesAuthorized,
        whitePapersPublished: metrics.whitePapersPublished,
        disclosureRequirements: metrics.disclosureRequirements,
        investorProtection: metrics.investorProtection
      },
      marketAbusePrevention: {
        detectionSystems: metrics.detectionSystems,
        alertsGenerated: metrics.alertsGenerated,
        investigationsOpened: metrics.investigationsOpened,
        marketAbuseIncidents: metrics.marketAbuseIncidents,
        surveillanceEffectiveness: metrics.surveillanceEffectiveness
      },
      operationalResilience: {
        businessContinuity: metrics.businessContinuity,
        disasterRecovery: metrics.disasterRecovery,
        incidentManagement: metrics.incidentManagement,
        systemAvailability: metrics.systemAvailability,
        resilienceTesting: metrics.resilienceTesting
      },
      systemSecurity: {
        accessControls: metrics.accessControls,
        dataProtection: metrics.dataProtection,
        cybersecurityMeasures: metrics.cybersecurityMeasures,
        thirdPartyRisk: metrics.thirdPartyRisk
      }
    };
  }

  private async generateGenericReportData(period: any, parameters: any): Promise<any> {
    // Generic report data generation
    return {
      summary: {
        period: `${period.startDate.toISOString()} to ${period.endDate.toISOString()}`,
        generatedAt: new Date().toISOString(),
        totalRecords: 0
      },
      details: []
    };
  }

  /**
   * Validate report data against template schema
   */
  private async validateReportData(template: ReportTemplate, data: any): Promise<ValidationResult[]> {
    const results: ValidationResult[] = [];

    // Validate required fields
    for (const rule of template.validationRules) {
      if (rule.type === 'required') {
        const value = this.getNestedValue(data, rule.field);
        if (!value) {
          results.push({
            field: rule.field,
            status: 'FAILED',
            message: rule.message,
            severity: 'HIGH'
          });
        } else {
          results.push({
            field: rule.field,
            status: 'PASSED',
            message: `Required field ${rule.field} is present`,
            severity: 'LOW'
          });
        }
      }
    }

    return results;
  }

  /**
   * Generate report files in various formats
   */
  private async generateReportFiles(template: ReportTemplate, data: any): Promise<ReportFile[]> {
    const files: ReportFile[] = [];

    // Generate JSON file
    if (template.format === 'JSON' || template.format === 'PDF') {
      const jsonContent = JSON.stringify(data, null, 2);
      files.push(await this.createReportFile('data.json', jsonContent, 'application/json'));
    }

    // Generate XML file
    if (template.format === 'XML' || template.format === 'PDF') {
      const xmlContent = await this.generateXML(data, template.schema);
      files.push(await this.createReportFile('data.xml', xmlContent, 'application/xml'));
    }

    // Generate CSV file
    if (template.format === 'CSV') {
      const csvContent = await this.generateCSV(data);
      files.push(await this.createReportFile('data.csv', csvContent, 'text/csv'));
    }

    // Generate XBRL file (for financial reports)
    if (template.format === 'XBRL') {
      const xbrlContent = await this.generateXBRL(data, template.schema);
      files.push(await this.createReportFile('report.xbrl', xbrlContent, 'application/xml'));
    }

    return files;
  }

  private async generateXML(data: any, schema: any): Promise<string> {
    const builder = new XMLBuilder({
      ignoreAttributes: false,
      format: true,
      indentBy: '  ',
      suppressEmptyNode: true
    });

    return builder.build(data);
  }

  private async generateCSV(data: any): Promise<string> {
    // Convert data to CSV format
    const rows: string[] = [];
    
    // Extract headers
    const headers = ['Field', 'Value'];
    rows.push(headers.join(','));

    // Flatten data and add rows
    const flattened = this.flattenObject(data);
    for (const [key, value] of Object.entries(flattened)) {
      rows.push(`"${key}","${value}"`);
    }

    return rows.join('\n');
  }

  private async generateXBRL(data: any, schema: any): Promise<string> {
    // Generate XBRL (eXtensible Business Reporting Language) format
    const xbrlTemplate = `<?xml version="1.0" encoding="UTF-8"?>
<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" 
            xmlns:link="http://www.xbrl.org/2003/linkbase"
            xmlns:xlink="http://www.w3.org/1999/xlink">
    <xbrli:context id="current">
        <xbrli:period>
            <xbrli:startDate>${data.reportInfo.period.startDate}</xbrli:startDate>
            <xbrli:endDate>${data.reportInfo.period.endDate}</xbrli:endDate>
        </xbrli:period>
        <xbrli:entity>
            <xbrli:identifier scheme="http://www.example.com/entities">ENTITY_001</xbrli:identifier>
        </xbrli:entity>
    </xbrli:context>
    <xbrli:unit id="pure">
        <xbrli:measure>xbrli:pure</xbrli:measure>
    </xbrli:unit>
    <!-- Add XBRL facts here -->
</xbrli:xbrl>`;

    return xbrlTemplate;
  }

  private async createReportFile(filename: string, content: string, contentType: string): Promise<ReportFile> {
    const buffer = Buffer.from(content, 'utf8');
    const fileId = this.generateFileId();

    // Save file to disk
    const filePath = path.join(this.outputDirectory, `${fileId}_${filename}`);
    fs.writeFileSync(filePath, buffer);

    return {
      id: fileId,
      filename,
      format: contentType,
      size: buffer.length,
      content: buffer,
      generatedAt: new Date()
    };
  }

  /**
   * Apply field mappings to transform data
   */
  private applyFieldMappings(data: any, mappings: FieldMapping[]): any {
    const transformed = { ...data };

    for (const mapping of mappings) {
      const sourceValue = this.getNestedValue(data, mapping.source);
      if (sourceValue !== undefined) {
        this.setNestedValue(transformed, mapping.target, sourceValue);
      } else if (mapping.defaultValue !== undefined) {
        this.setNestedValue(transformed, mapping.target, mapping.defaultValue);
      }
    }

    return transformed;
  }

  /**
   * Get nested value from object
   */
  private getNestedValue(obj: any, path: string): any {
    return path.split('.').reduce((current, key) => current?.[key], obj);
  }

  /**
   * Set nested value in object
   */
  private setNestedValue(obj: any, path: string, value: any): void {
    const keys = path.split('.');
    const lastKey = keys.pop()!;
    
    let current = obj;
    for (const key of keys) {
      if (!current[key]) current[key] = {};
      current = current[key];
    }
    
    current[lastKey] = value;
  }

  /**
   * Flatten nested object for CSV generation
   */
  private flattenObject(obj: any, prefix = ''): any {
    const flattened: any = {};
    
    for (const [key, value] of Object.entries(obj)) {
      const newKey = prefix ? `${prefix}.${key}` : key;
      
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        Object.assign(flattened, this.flattenObject(value, newKey));
      } else {
        flattened[newKey] = value;
      }
    }
    
    return flattened;
  }

  /**
   * Load report templates
   */
  private async loadReportTemplates(): Promise<void> {
    // Load templates from database
    const templates = await this.databaseManager.getAllReportTemplates();
    
    templates.forEach(template => {
      this.templates.set(template.id, template);
    });

    console.log(`📋 Loaded ${templates.length} report templates`);
  }

  /**
   * Initialize regulatory report templates
   */
  private async initializeRegulatoryTemplates(): Promise<void> {
    const templates = [
      {
        name: 'PCI DSS Quarterly Assessment',
        description: 'Quarterly PCI DSS compliance assessment report',
        framework: 'PCI_DSS',
        regulatoryAuthority: 'PCI Security Standards Council',
        jurisdiction: 'Global',
        frequency: 'quarterly',
        format: 'PDF' as const,
        validationRules: [
          { field: 'content.executiveSummary.complianceStatus', type: 'required', constraint: true, message: 'Compliance status is required' },
          { field: 'content.complianceRequirements', type: 'required', constraint: true, message: 'Compliance requirements section is required' }
        ],
        mappings: [
          { source: 'content.cardholderDataEnvironment.totalSystems', target: 'cde.totalSystems' },
          { source: 'content.accessControl.mfaCompliance', target: 'access.mfaCompliance' }
        ],
        isActive: true
      },
      {
        name: 'AML SAR Monthly Report',
        description: 'Monthly Suspicious Activity Report summary',
        framework: 'AML',
        regulatoryAuthority: 'FinCEN',
        jurisdiction: 'US',
        frequency: 'monthly',
        format: 'XML' as const,
        validationRules: [
          { field: 'content.suspiciousActivityReporting.sarReportsGenerated', type: 'required', constraint: true, message: 'SAR report count is required' }
        ],
        mappings: [
          { source: 'content.transactionMonitoring.flaggedTransactions', target: 'monitoring.flaggedCount' }
        ],
        isActive: true
      },
      {
        name: 'SOX Section 404 Annual Report',
        description: 'Annual SOX Section 404 internal controls assessment',
        framework: 'SOX',
        regulatoryAuthority: 'SEC',
        jurisdiction: 'US',
        frequency: 'annual',
        format: 'XBRL' as const,
        validationRules: [
          { field: 'content.section404Compliance.managementAssessment', type: 'required', constraint: true, message: 'Management assessment is required' }
        ],
        mappings: [
          { source: 'content.section404Compliance.internalControlEffectiveness', target: 'controls.effectiveness' }
        ],
        isActive: true
      },
      {
        name: 'MiCA Authorization Compliance Report',
        description: 'MiCA authorization and compliance status report',
        framework: 'MICA',
        regulatoryAuthority: 'ESMA',
        jurisdiction: 'EU',
        frequency: 'quarterly',
        format: 'JSON' as const,
        validationRules: [
          { field: 'content.authorization.authorizationStatus', type: 'required', constraint: true, message: 'Authorization status is required' }
        ],
        mappings: [
          { source: 'content.marketAbusePrevention.alertsGenerated', target: 'abuse.alertsCount' }
        ],
        isActive: true
      }
    ];

    for (const templateData of templates) {
      await this.createReportTemplate(templateData);
    }

    console.log(`📋 Initialized ${templates.length} regulatory report templates`);
  }

  private async createReportTemplate(templateData: any): Promise<string> {
    const id = this.generateTemplateId();
    const template: ReportTemplate = {
      id,
      ...templateData,
      schema: {},
      createdAt: new Date(),
      updatedAt: new Date()
    };

    this.templates.set(id, template);
    await this.databaseManager.saveReportTemplate(template);
    
    return id;
  }

  /**
   * Save report to database
   */
  private async saveReport(report: Report): Promise<void> {
    await this.databaseManager.saveReport(report);
  }

  /**
   * Get report by ID
   */
  async getReport(reportId: string): Promise<Report | null> {
    const report = this.activeReports.get(reportId) || await this.databaseManager.getReport(reportId);
    return report;
  }

  /**
   * List reports
   */
  async listReports(filters?: any): Promise<Report[]> {
    return await this.databaseManager.listReports(filters);
  }

  private generateReportId(): string {
    return `REPORT_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateTemplateId(): string {
    return `TEMPLATE_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateFileId(): string {
    return `FILE_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}
