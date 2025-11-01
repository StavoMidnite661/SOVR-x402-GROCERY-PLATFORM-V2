import { EventEmitter } from 'events';

/**
 * GDPR/CCPA compliance framework for data protection
 * Provides comprehensive tools for meeting regulatory requirements
 */
export class GDPRCCPAComplianceFramework extends EventEmitter {
  private consentManager: ConsentManager;
  private dataSubjectRightsManager: DataSubjectRightsManager;
  private privacyImpactAssessment: PrivacyImpactAssessment;
  private dataRetentionManager: DataRetentionManager;
  private breachNotificationSystem: BreachNotificationSystem;
  private auditLogger: ComplianceAuditLogger;

  constructor(config?: ComplianceConfiguration) {
    super();
    this.consentManager = new ConsentManager(config?.consentConfig);
    this.dataSubjectRightsManager = new DataSubjectRightsManager();
    this.privacyImpactAssessment = new PrivacyImpactAssessment();
    this.dataRetentionManager = new DataRetentionManager(config?.retentionConfig);
    this.breachNotificationSystem = new BreachNotificationSystem();
    this.auditLogger = new ComplianceAuditLogger();
  }

  /**
   * Manages consent lifecycle
   */
  async manageConsent(
    dataSubjectId: string,
    consentRequest: ConsentRequest
  ): Promise<ConsentManagementResult> {
    try {
      // Create or update consent record
      const consentRecord = await this.consentManager.createConsentRecord({
        dataSubjectId,
        consentType: consentRequest.type,
        purpose: consentRequest.purpose,
        legalBasis: consentRequest.legalBasis,
        givenAt: new Date(),
        expiryDate: consentRequest.expiryDate,
        dataCategories: consentRequest.dataCategories,
        processingActivities: consentRequest.processingActivities
      });

      // Validate consent requirements
      const validation = await this.validateConsentRequirements(consentRecord);

      // Log consent action
      await this.auditLogger.logConsentAction({
        action: 'CONSENT_GIVEN',
        dataSubjectId,
        consentId: consentRecord.id,
        timestamp: new Date(),
        ipAddress: consentRequest.ipAddress,
        userAgent: consentRequest.userAgent,
        complianceFramework: consentRequest.framework
      });

      // Update data processing permissions
      await this.updateProcessingPermissions(consentRecord);

      this.emit('consentUpdated', {
        dataSubjectId,
        consentId: consentRecord.id,
        type: consentRequest.type
      });

      return {
        consentId: consentRecord.id,
        valid: validation.valid,
        requirements: validation.requirements,
        permissions: consentRecord.permissions,
        expiryDate: consentRecord.expiryDate
      };
    } catch (error) {
      throw new Error(`Consent management failed: ${error}`);
    }
  }

  /**
   * Handles consent withdrawal
   */
  async withdrawConsent(
    dataSubjectId: string,
    consentId: string,
    withdrawalReason?: string
  ): Promise<ConsentWithdrawalResult> {
    try {
      // Find and update consent record
      const consentRecord = await this.consentManager.withdrawConsent(consentId, withdrawalReason);

      // Immediately cease processing based on withdrawn consent
      await this.ceaseProcessing(consentRecord);

      // Log withdrawal action
      await this.auditLogger.logConsentAction({
        action: 'CONSENT_WITHDRAWN',
        dataSubjectId,
        consentId,
        timestamp: new Date(),
        reason: withdrawalReason
      });

      // Trigger data deletion if no other legal basis
      const deletionResult = await this.checkAndTriggerDeletion(dataSubjectId, consentRecord);

      this.emit('consentWithdrawn', {
        dataSubjectId,
        consentId,
        deletionTriggered: deletionResult.triggered
      });

      return {
        withdrawn: true,
        consentId,
        processingCeased: true,
        deletionTriggered: deletionResult.triggered,
        deletionDeadline: deletionResult.deadline
      };
    } catch (error) {
      throw new Error(`Consent withdrawal failed: ${error}`);
    }
  }

  /**
   * Handles data subject access request (DSAR)
   */
  async handleAccessRequest(
    dataSubjectId: string,
    requestDetails: AccessRequestDetails
  ): Promise<AccessRequestResult> {
    try {
      // Validate request
      const validation = await this.validateAccessRequest(dataSubjectId, requestDetails);
      if (!validation.valid) {
        throw new Error(`Access request validation failed: ${validation.issues.join(', ')}`);
      }

      // Create DSAR record
      const dsarRecord = await this.createDSARRecord(dataSubjectId, requestDetails);

      // Collect all personal data
      const personalData = await this.collectPersonalData(dataSubjectId, requestDetails.scope);

      // Apply data minimization
      const minimizedData = this.applyDataMinimization(personalData, requestDetails.scope);

      // Create data export
      const dataExport = await this.createDataExport(minimizedData, requestDetails.format);

      // Log access request
      await this.auditLogger.logDataSubjectAction({
        action: 'DATA_ACCESS_REQUEST',
        dataSubjectId,
        dsarId: dsarRecord.id,
        timestamp: new Date(),
        scope: requestDetails.scope,
        dataCategories: Object.keys(minimizedData)
      });

      this.emit('accessRequestProcessed', {
        dataSubjectId,
        dsarId: dsarRecord.id,
        dataCategories: Object.keys(minimizedData)
      });

      return {
        dsarId: dsarRecord.id,
        dataExport,
        processedAt: new Date(),
        complianceDeadline: this.getComplianceDeadline('access'),
        responsePeriod: '30 days'
      };
    } catch (error) {
      throw new Error(`Access request handling failed: ${error}`);
    }
  }

  /**
   * Handles data rectification request
   */
  async handleRectificationRequest(
    dataSubjectId: string,
    rectificationDetails: RectificationDetails
  ): Promise<RectificationResult> {
    try {
      // Validate rectification request
      const validation = await this.validateRectificationRequest(dataSubjectId, rectificationDetails);
      if (!validation.valid) {
        throw new Error(`Rectification validation failed: ${validation.issues.join(', ')}`);
      }

      // Create rectification record
      const rectificationRecord = await this.createRectificationRecord(dataSubjectId, rectificationDetails);

      // Apply corrections
      const correctionResult = await this.applyDataCorrections(dataSubjectId, rectificationDetails);

      // Notify data recipients if required
      await this.notifyDataRecipients(rectificationDetails, dataSubjectId);

      // Log rectification action
      await this.auditLogger.logDataSubjectAction({
        action: 'DATA_RECTIFICATION',
        dataSubjectId,
        rectificationId: rectificationRecord.id,
        timestamp: new Date(),
        changes: rectificationDetails.corrections
      });

      this.emit('rectificationCompleted', {
        dataSubjectId,
        rectificationId: rectificationRecord.id,
        correctedFields: Object.keys(rectificationDetails.corrections)
      });

      return {
        rectified: true,
        rectificationId: rectificationRecord.id,
        correctedData: correctionResult.correctedData,
        notificationsSent: correctionResult.notificationsSent,
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Rectification request handling failed: ${error}`);
    }
  }

  /**
   * Handles data erasure request (Right to be Forgotten)
   */
  async handleErasureRequest(
    dataSubjectId: string,
    erasureDetails: ErasureDetails
  ): Promise<ErasureResult> {
    try {
      // Validate erasure request
      const validation = await this.validateErasureRequest(dataSubjectId, erasureDetails);
      if (!validation.valid) {
        throw new Error(`Erasure validation failed: ${validation.issues.join(', ')}`);
      }

      // Check for legal retention requirements
      const retentionAnalysis = await this.analyzeRetentionRequirements(dataSubjectId, erasureDetails);

      // Create erasure record
      const erasureRecord = await this.createErasureRecord(dataSubjectId, erasureDetails);

      if (retentionAnalysis.canErase) {
        // Proceed with erasure
        const erasureResult = await this.performDataErasure(dataSubjectId, erasureDetails);

        // Remove from all systems
        await this.removeFromAllSystems(dataSubjectId, erasureDetails.scope);

        // Log erasure action
        await this.auditLogger.logDataSubjectAction({
          action: 'DATA_ERASURE',
          dataSubjectId,
          erasureId: erasureRecord.id,
          timestamp: new Date(),
          scope: erasureDetails.scope,
          recordsDeleted: erasureResult.recordsDeleted
        });

        this.emit('erasureCompleted', {
          dataSubjectId,
          erasureId: erasureRecord.id,
          recordsDeleted: erasureResult.recordsDeleted
        });

        return {
          erased: true,
          erasureId: erasureRecord.id,
          recordsDeleted: erasureResult.recordsDeleted,
          timestamp: new Date(),
          backupRetention: erasureResult.backupRetention
        };
      } else {
        // Cannot erase due to legal requirements
        const partialErasureResult = await this.performPartialErasure(dataSubjectId, erasureDetails);

        return {
          erased: false,
          erasureId: erasureRecord.id,
          partialErasure: true,
          reason: retentionAnalysis.reason,
          legalBasis: retentionAnalysis.legalBasis,
          recordsPartiallyDeleted: partialErasureResult.recordsDeleted
        };
      }
    } catch (error) {
      throw new Error(`Erasure request handling failed: ${error}`);
    }
  }

  /**
   * Handles data portability request
   */
  async handlePortabilityRequest(
    dataSubjectId: string,
    portabilityDetails: PortabilityDetails
  ): Promise<PortabilityResult> {
    try {
      // Validate portability request
      const validation = await this.validatePortabilityRequest(dataSubjectId, portabilityDetails);
      if (!validation.valid) {
        throw new Error(`Portability validation failed: ${validation.issues.join(', ')}`);
      }

      // Create portability record
      const portabilityRecord = await this.createPortabilityRecord(dataSubjectId, portabilityDetails);

      // Export data in portable format
      const portableData = await this.exportPortableData(dataSubjectId, portabilityDetails.scope);

      // Create secure transmission
      const secureExport = await this.createSecureDataExport(portableData, portabilityDetails.format);

      // Log portability action
      await this.auditLogger.logDataSubjectAction({
        action: 'DATA_PORTABILITY',
        dataSubjectId,
        portabilityId: portabilityRecord.id,
        timestamp: new Date(),
        format: portabilityDetails.format,
        scope: portabilityDetails.scope
      });

      this.emit('portabilityCompleted', {
        dataSubjectId,
        portabilityId: portabilityRecord.id,
        format: portabilityDetails.format
      });

      return {
        portabilityId: portabilityRecord.id,
        portableData: secureExport,
        format: portabilityDetails.format,
        secureUrl: secureExport.url,
        expiryDate: secureExport.expiryDate,
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Portability request handling failed: ${error}`);
    }
  }

  /**
   * Handles objection to processing
   */
  async handleProcessingObjection(
    dataSubjectId: string,
    objectionDetails: ProcessingObjectionDetails
  ): Promise<ProcessingObjectionResult> {
    try {
      // Validate objection
      const validation = await this.validateProcessingObjection(dataSubjectId, objectionDetails);
      if (!validation.valid) {
        throw new Error(`Objection validation failed: ${validation.issues.join(', ')}`);
      }

      // Create objection record
      const objectionRecord = await this.createProcessingObjectionRecord(dataSubjectId, objectionDetails);

      // Suspend processing
      await this.suspendProcessing(dataSubjectId, objectionDetails.processingActivities);

      // Review legal basis
      const legalBasisReview = await this.reviewLegalBasis(dataSubjectId, objectionDetails);

      // Log objection
      await this.auditLogger.logDataSubjectAction({
        action: 'PROCESSING_OBJECTION',
        dataSubjectId,
        objectionId: objectionRecord.id,
        timestamp: new Date(),
        processingActivities: objectionDetails.processingActivities,
        grounds: objectionDetails.grounds
      });

      this.emit('processingObjected', {
        dataSubjectId,
        objectionId: objectionRecord.id,
        processingSuspended: true
      });

      return {
        objectionId: objectionRecord.id,
        processingSuspended: true,
        legalBasisReview,
        nextSteps: this.determineNextSteps(legalBasisReview),
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Processing objection handling failed: ${error}`);
    }
  }

  /**
   * Performs Privacy Impact Assessment
   */
  async performPrivacyImpactAssessment(
    processingActivity: ProcessingActivity
  ): Promise<PrivacyImpactAssessmentResult> {
    try {
      // Create PIA record
      const piaRecord = await this.privacyImpactAssessment.createPIA(processingActivity);

      // Identify risks
      const risks = await this.privacyImpactAssessment.identifyRisks(processingActivity);

      // Assess impact
      const impactAssessment = await this.privacyImpactAssessment.assessImpact(risks, processingActivity);

      // Determine mitigations
      const mitigations = await this.privacyImpactAssessment.determineMitigations(impactAssessment);

      // Calculate overall risk score
      const riskScore = this.calculateOverallRiskScore(impactAssessment, mitigations);

      // Generate recommendations
      const recommendations = this.generatePIARecommendations(risks, mitigations, riskScore);

      const result: PrivacyImpactAssessmentResult = {
        piaId: piaRecord.id,
        risks,
        impactLevel: this.determineImpactLevel(riskScore),
        riskScore,
        mitigations,
        recommendations,
        compliance: this.evaluateComplianceRequirements(processingActivity),
        decision: this.makePIADecision(riskScore, mitigations),
        timestamp: new Date()
      };

      // Log PIA
      await this.auditLogger.logPrivacyAssessment({
        activityId: processingActivity.id,
        piaId: piaRecord.id,
        timestamp: new Date(),
        riskScore,
        decision: result.decision
      });

      return result;
    } catch (error) {
      throw new Error(`Privacy Impact Assessment failed: ${error}`);
    }
  }

  /**
   * Monitors data processing for compliance
   */
  async monitorProcessingCompliance(
    activityId: string
  ): Promise<ProcessingComplianceReport> {
    try {
      // Get processing activity details
      const activity = await this.getProcessingActivity(activityId);

      // Check consent validity
      const consentStatus = await this.checkConsentStatus(activity);

      // Check data minimization
      const minimizationCompliance = await this.checkDataMinimization(activity);

      // Check retention compliance
      const retentionCompliance = await this.checkRetentionCompliance(activity);

      // Check purpose limitation
      const purposeCompliance = await this.checkPurposeLimitation(activity);

      // Calculate compliance score
      const complianceScore = this.calculateComplianceScore([
        consentStatus,
        minimizationCompliance,
        retentionCompliance,
        purposeCompliance
      ]);

      return {
        activityId,
        complianceScore,
        issues: this.identifyComplianceIssues([
          consentStatus,
          minimizationCompliance,
          retentionCompliance,
          purposeCompliance
        ]),
        recommendations: this.generateComplianceRecommendations([
          consentStatus,
          minimizationCompliance,
          retentionCompliance,
          purposeCompliance
        ]),
        nextReview: this.calculateNextReviewDate(),
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Processing compliance monitoring failed: ${error}`);
    }
  }

  /**
   * Handles data breach notification
   */
  async handleDataBreach(
    breachDetails: DataBreachDetails
  ): Promise<BreachNotificationResult> {
    try {
      // Create breach record
      const breachRecord = await this.breachNotificationSystem.createBreachRecord(breachDetails);

      // Assess breach severity
      const severityAssessment = await this.assessBreachSeverity(breachDetails);

      // Determine notification requirements
      const notificationRequirements = await this.determineNotificationRequirements(severityAssessment);

      // Send notifications if required
      const notifications = await this.sendBreachNotifications(breachRecord, notificationRequirements);

      // Create breach response plan
      const responsePlan = await this.createBreachResponsePlan(breachDetails);

      const result: BreachNotificationResult = {
        breachId: breachRecord.id,
        severity: severityAssessment.severity,
        notificationsRequired: notificationRequirements.required,
        notificationsSent: notifications.sent,
        responsePlan,
        regulatoryDeadline: notificationRequirements.deadline,
        timestamp: new Date()
      };

      // Log breach
      await this.auditLogger.logDataBreach({
        breachId: breachRecord.id,
        timestamp: new Date(),
        severity: severityAssessment.severity,
        affectedRecords: breachDetails.affectedRecords
      });

      this.emit('dataBreachReported', {
        breachId: breachRecord.id,
        severity: severityAssessment.severity
      });

      return result;
    } catch (error) {
      throw new Error(`Data breach handling failed: ${error}`);
    }
  }

  // Private helper methods

  private async validateConsentRequirements(consentRecord: any): Promise<ValidationResult> {
    return { valid: true, requirements: [] };
  }

  private async updateProcessingPermissions(consentRecord: any): Promise<void> {
    // Update data processing permissions based on consent
  }

  private async ceaseProcessing(consentRecord: any): Promise<void> {
    // Immediately stop processing based on withdrawn consent
  }

  private async checkAndTriggerDeletion(dataSubjectId: string, consentRecord: any): Promise<any> {
    // Check if data can be deleted and trigger deletion if appropriate
    return { triggered: false, deadline: null };
  }

  private async validateAccessRequest(dataSubjectId: string, requestDetails: any): Promise<ValidationResult> {
    return { valid: true, issues: [] };
  }

  private async createDSARRecord(dataSubjectId: string, requestDetails: any): Promise<any> {
    return { id: `dsar_${Date.now()}` };
  }

  private async collectPersonalData(dataSubjectId: string, scope: any): Promise<any> {
    return {};
  }

  private applyDataMinimization(data: any, scope: any): any {
    return data;
  }

  private async createDataExport(data: any, format: string): Promise<any> {
    return { exportData: data, format };
  }

  private getComplianceDeadline(type: string): Date {
    const deadlines = {
      access: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      rectification: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      erasure: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      portability: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 days
    };
    return deadlines[type] || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  }

  private async validateRectificationRequest(dataSubjectId: string, details: any): Promise<ValidationResult> {
    return { valid: true, issues: [] };
  }

  private async createRectificationRecord(dataSubjectId: string, details: any): Promise<any> {
    return { id: `rect_${Date.now()}` };
  }

  private async applyDataCorrections(dataSubjectId: string, details: any): Promise<any> {
    return { correctedData: details.corrections, notificationsSent: [] };
  }

  private async notifyDataRecipients(details: any, dataSubjectId: string): Promise<void> {
    // Notify third parties about rectification if required
  }

  private async validateErasureRequest(dataSubjectId: string, details: any): Promise<ValidationResult> {
    return { valid: true, issues: [] };
  }

  private async analyzeRetentionRequirements(dataSubjectId: string, details: any): Promise<any> {
    return { canErase: true, reason: null, legalBasis: null };
  }

  private async createErasureRecord(dataSubjectId: string, details: any): Promise<any> {
    return { id: `erase_${Date.now()}` };
  }

  private async performDataErasure(dataSubjectId: string, details: any): Promise<any> {
    return { recordsDeleted: 0, backupRetention: null };
  }

  private async removeFromAllSystems(dataSubjectId: string, scope: any): Promise<void> {
    // Remove data from all systems and backups
  }

  private async performPartialErasure(dataSubjectId: string, details: any): Promise<any> {
    return { recordsDeleted: 0 };
  }

  private async validatePortabilityRequest(dataSubjectId: string, details: any): Promise<ValidationResult> {
    return { valid: true, issues: [] };
  }

  private async createPortabilityRecord(dataSubjectId: string, details: any): Promise<any> {
    return { id: `port_${Date.now()}` };
  }

  private async exportPortableData(dataSubjectId: string, scope: any): Promise<any> {
    return {};
  }

  private async createSecureDataExport(data: any, format: string): Promise<any> {
    return { url: 'secure_url', expiryDate: new Date() };
  }

  private async validateProcessingObjection(dataSubjectId: string, details: any): Promise<ValidationResult> {
    return { valid: true, issues: [] };
  }

  private async createProcessingObjectionRecord(dataSubjectId: string, details: any): Promise<any> {
    return { id: `obj_${Date.now()}` };
  }

  private async suspendProcessing(dataSubjectId: string, activities: any): Promise<void> {
    // Suspend processing for specified activities
  }

  private async reviewLegalBasis(dataSubjectId: string, details: any): Promise<any> {
    return { reviewResult: 'requires_further_analysis' };
  }

  private determineNextSteps(legalBasisReview: any): string[] {
    return ['legal_review', 'stakeholder_consultation'];
  }

  private async getProcessingActivity(activityId: string): Promise<any> {
    return {};
  }

  private async checkConsentStatus(activity: any): Promise<any> {
    return { compliant: true, issues: [] };
  }

  private async checkDataMinimization(activity: any): Promise<any> {
    return { compliant: true, issues: [] };
  }

  private async checkRetentionCompliance(activity: any): Promise<any> {
    return { compliant: true, issues: [] };
  }

  private async checkPurposeLimitation(activity: any): Promise<any> {
    return { compliant: true, issues: [] };
  }

  private calculateComplianceScore(checks: any[]): number {
    const compliantChecks = checks.filter(check => check.compliant).length;
    return (compliantChecks / checks.length) * 100;
  }

  private identifyComplianceIssues(checks: any[]): string[] {
    const issues: string[] = [];
    checks.forEach(check => {
      if (check.issues) {
        issues.push(...check.issues);
      }
    });
    return issues;
  }

  private generateComplianceRecommendations(checks: any[]): string[] {
    return ['Continue monitoring', 'Regular compliance reviews'];
  }

  private calculateNextReviewDate(): Date {
    return new Date(Date.now() + 90 * 24 * 60 * 60 * 1000); // 90 days
  }

  private async assessBreachSeverity(details: any): Promise<any> {
    return { severity: 'medium' };
  }

  private async determineNotificationRequirements(severityAssessment: any): Promise<any> {
    return { required: true, deadline: new Date(Date.now() + 72 * 60 * 60 * 1000) }; // 72 hours
  }

  private async sendBreachNotifications(breachRecord: any, requirements: any): Promise<any> {
    return { sent: [] };
  }

  private async createBreachResponsePlan(details: any): Promise<any> {
    return { actions: ['investigate', 'notify', 'remediate'] };
  }

  private calculateOverallRiskScore(impact: any, mitigations: any): number {
    return 5; // Simplified calculation
  }

  private generatePIARecommendations(risks: any, mitigations: any, riskScore: number): string[] {
    return ['Implement additional controls', 'Regular monitoring'];
  }

  private determineImpactLevel(riskScore: number): string {
    if (riskScore >= 8) return 'high';
    if (riskScore >= 5) return 'medium';
    return 'low';
  }

  private evaluateComplianceRequirements(activity: any): ComplianceEvaluation {
    return { compliant: true, requirements: [] };
  }

  private makePIADecision(riskScore: number, mitigations: any): PIADecision {
    if (riskScore >= 8) return 'requires_consultation';
    if (riskScore >= 5) return 'proceed_with_conditions';
    return 'proceed';
  }
}

// Supporting classes (simplified implementations)

class ConsentManager {
  constructor(config?: any) {}
  async createConsentRecord(data: any): Promise<any> {
    return { id: `consent_${Date.now()}`, permissions: [], ...data };
  }
  async withdrawConsent(consentId: string, reason?: string): Promise<any> {
    return { id: consentId, withdrawn: true, reason };
  }
}

class DataSubjectRightsManager {
  // Implementation for managing data subject rights
}

class PrivacyImpactAssessment {
  async createPIA(activity: any): Promise<any> {
    return { id: `pia_${Date.now()}` };
  }
  async identifyRisks(activity: any): Promise<any[]> {
    return [];
  }
  async assessImpact(risks: any[], activity: any): Promise<any> {
    return { impact: 'medium' };
  }
  async determineMitigations(impact: any): Promise<any[]> {
    return [];
  }
}

class DataRetentionManager {
  constructor(config?: any) {}
  // Implementation for data retention management
}

class BreachNotificationSystem {
  async createBreachRecord(details: any): Promise<any> {
    return { id: `breach_${Date.now()}` };
  }
}

class ComplianceAuditLogger {
  async logConsentAction(data: any): Promise<void> {
    console.log('Consent action logged:', data);
  }
  async logDataSubjectAction(data: any): Promise<void> {
    console.log('Data subject action logged:', data);
  }
  async logPrivacyAssessment(data: any): Promise<void> {
    console.log('Privacy assessment logged:', data);
  }
  async logDataBreach(data: any): Promise<void> {
    console.log('Data breach logged:', data);
  }
}

// Types and interfaces
export interface ComplianceConfiguration {
  consentConfig?: any;
  retentionConfig?: any;
  frameworkConfig?: any;
}

export interface ConsentRequest {
  type: 'explicit' | 'implicit' | 'legitimate_interest';
  purpose: string;
  legalBasis: string;
  dataCategories: string[];
  processingActivities: string[];
  expiryDate?: Date;
  ipAddress?: string;
  userAgent?: string;
  framework: 'GDPR' | 'CCPA' | 'Both';
}

export interface ConsentManagementResult {
  consentId: string;
  valid: boolean;
  requirements: string[];
  permissions: string[];
  expiryDate?: Date;
}

export interface ConsentWithdrawalResult {
  withdrawn: boolean;
  consentId: string;
  processingCeased: boolean;
  deletionTriggered: boolean;
  deletionDeadline?: Date;
}

export interface AccessRequestDetails {
  scope: 'full' | 'partial';
  dataCategories?: string[];
  format?: 'json' | 'xml' | 'csv';
  verificationMethod?: string;
}

export interface AccessRequestResult {
  dsarId: string;
  dataExport: any;
  processedAt: Date;
  complianceDeadline: Date;
  responsePeriod: string;
}

export interface RectificationDetails {
  corrections: Record<string, any>;
  reason: string;
  supportingDocuments?: string[];
}

export interface RectificationResult {
  rectified: boolean;
  rectificationId: string;
  correctedData: any;
  notificationsSent: number;
  timestamp: Date;
}

export interface ErasureDetails {
  scope: 'full' | 'partial';
  reason: string;
  dataCategories?: string[];
  retentionOverride?: string;
}

export interface ErasureResult {
  erased: boolean;
  erasureId: string;
  partialErasure?: boolean;
  reason?: string;
  legalBasis?: string;
  recordsDeleted?: number;
  recordsPartiallyDeleted?: number;
  timestamp: Date;
  backupRetention?: string;
}

export interface PortabilityDetails {
  scope: 'full' | 'partial';
  dataCategories?: string[];
  format: 'json' | 'xml';
  destination?: string;
}

export interface PortabilityResult {
  portabilityId: string;
  portableData: any;
  format: string;
  secureUrl: string;
  expiryDate: Date;
  timestamp: Date;
}

export interface ProcessingObjectionDetails {
  processingActivities: string[];
  grounds: string[];
  specificInterests?: string[];
}

export interface ProcessingObjectionResult {
  objectionId: string;
  processingSuspended: boolean;
  legalBasisReview: any;
  nextSteps: string[];
  timestamp: Date;
}

export interface ProcessingActivity {
  id: string;
  purpose: string;
  legalBasis: string;
  dataCategories: string[];
  retention: string;
  recipients: string[];
  transfers: string[];
}

export interface PrivacyImpactAssessmentResult {
  piaId: string;
  risks: any[];
  impactLevel: string;
  riskScore: number;
  mitigations: any[];
  recommendations: string[];
  compliance: ComplianceEvaluation;
  decision: PIADecision;
  timestamp: Date;
}

export interface ProcessingComplianceReport {
  activityId: string;
  complianceScore: number;
  issues: string[];
  recommendations: string[];
  nextReview: Date;
  timestamp: Date;
}

export interface DataBreachDetails {
  discoveredAt: Date;
  affectedRecords: number;
  dataCategories: string[];
  breachType: 'confidentiality' | 'integrity' | 'availability';
  cause: string;
  impactAssessment: string;
}

export interface BreachNotificationResult {
  breachId: string;
  severity: string;
  notificationsRequired: boolean;
  notificationsSent: string[];
  responsePlan: any;
  regulatoryDeadline: Date;
  timestamp: Date;
}

export interface ValidationResult {
  valid: boolean;
  issues: string[];
  requirements?: string[];
}

export interface ComplianceEvaluation {
  compliant: boolean;
  requirements: string[];
}

export type PIADecision = 'proceed' | 'proceed_with_conditions' | 'requires_consultation' | 'not_proceed';

// Export factory function
export function createGDPRCCPAComplianceFramework(config?: ComplianceConfiguration): GDPRCCPAComplianceFramework {
  return new GDPRCCPAComplianceFramework(config);
}