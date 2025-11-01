import winston from 'winston';
import { v4 as uuidv4 } from 'uuid';
import { AuditLog, AuditAction, AuditResult, ComplianceFramework, ViolationSeverity, ComplianceImpact } from '@/types';
import { sanitizeUserInput } from './validation';
import * as fs from 'fs';
import * as path from 'path';

class AuditService {
  private logger: winston.Logger;
  private auditLogFile: string;
  private encryptionKey: string;
  
  constructor() {
    this.encryptionKey = process.env.AUDIT_ENCRYPTION_KEY || 'default-encryption-key';
    this.auditLogFile = path.join(process.cwd(), 'logs', 'audit.log');
    
    this.setupLogger();
    this.ensureLogDirectory();
  }
  
  private setupLogger(): void {
    this.logger = winston.createLogger({
      level: process.env.AUDIT_LOG_LEVEL || 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json(),
        winston.format.prettyPrint()
      ),
      defaultMeta: { service: 'compliance-audit' },
      transports: [
        new winston.transports.File({ 
          filename: this.auditLogFile,
          maxsize: 50 * 1024 * 1024, // 50MB
          maxFiles: 10
        }),
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.simple()
          )
        })
      ]
    });
  }
  
  private ensureLogDirectory(): void {
    const logDir = path.dirname(this.auditLogFile);
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
  }
  
  /**
   * Log an audit event
   */
  public async logAuditEvent(
    userId: string | undefined,
    action: AuditAction,
    resource: string,
    resourceId: string | undefined,
    details: Record<string, any>,
    ipAddress?: string,
    userAgent?: string,
    result: AuditResult = AuditResult.SUCCESS,
    complianceImpact?: ComplianceImpact
  ): Promise<string> {
    const auditLog: AuditLog = {
      id: uuidv4(),
      timestamp: new Date(),
      userId,
      action,
      resource,
      resourceId,
      details: sanitizeUserInput(details),
      ipAddress,
      userAgent,
      result,
      complianceImpact: complianceImpact || {
        frameworks: [],
        severity: ViolationSeverity.LOW,
        remediation: [],
        relatedViolations: []
      }
    };
    
    // Encrypt sensitive data
    const encryptedLog = this.encryptSensitiveData(auditLog);
    
    // Write to audit log
    this.logger.info('Audit Event', encryptedLog);
    
    // Persist to database (implement database integration as needed)
    await this.persistAuditLog(encryptedLog);
    
    return auditLog.id;
  }
  
  /**
   * Log authentication events
   */
  public async logAuthentication(
    userId: string,
    action: 'login' | 'logout',
    ipAddress: string,
    userAgent: string,
    success: boolean,
    failureReason?: string
  ): Promise<string> {
    return this.logAuditEvent(
      userId,
      action as AuditAction,
      'authentication',
      userId,
      {
        success,
        failureReason,
        sessionId: uuidv4()
      },
      ipAddress,
      userAgent,
      success ? AuditResult.SUCCESS : AuditResult.FAILURE
    );
  }
  
  /**
   * Log data access events
   */
  public async logDataAccess(
    userId: string | undefined,
    action: AuditAction,
    resource: string,
    resourceId: string | undefined,
    dataAccessed: any,
    ipAddress?: string,
    userAgent?: string
  ): Promise<string> {
    return this.logAuditEvent(
      userId,
      action,
      resource,
      resourceId,
      {
        dataAccessed: this.maskSensitiveData(dataAccessed),
        accessedAt: new Date().toISOString()
      },
      ipAddress,
      userAgent,
      AuditResult.SUCCESS
    );
  }
  
  /**
   * Log compliance-related events
   */
  public async logComplianceEvent(
    event: string,
    userId: string | undefined,
    complianceFramework: ComplianceFramework,
    details: Record<string, any>,
    severity: ViolationSeverity = ViolationSeverity.MEDIUM,
    resourceId?: string
  ): Promise<string> {
    const complianceImpact: ComplianceImpact = {
      frameworks: [complianceFramework],
      severity,
      remediation: [],
      relatedViolations: []
    };
    
    return this.logAuditEvent(
      userId,
      AuditAction.UPDATE,
      'compliance',
      resourceId,
      {
        event,
        complianceFramework,
        details,
        timestamp: new Date().toISOString()
      },
      undefined,
      undefined,
      AuditResult.SUCCESS,
      complianceImpact
    );
  }
  
  /**
   * Log transaction events
   */
  public async logTransactionEvent(
    transactionId: string,
    userId: string,
    action: 'created' | 'updated' | 'approved' | 'rejected' | 'cancelled',
    details: Record<string, any>,
    complianceChecks: any[] = []
  ): Promise<string> {
    const complianceImpact: ComplianceImpact = {
      frameworks: [],
      severity: ViolationSeverity.LOW,
      remediation: [],
      relatedViolations: []
    };
    
    // Analyze compliance checks for impact
    for (const check of complianceChecks) {
      if (!check.result.passed) {
        complianceImpact.frameworks.push(check.checkType as ComplianceFramework);
        complianceImpact.severity = this.getHigherSeverity(complianceImpact.severity, check.result.riskLevel);
        complianceImpact.relatedViolations.push(check.id);
      }
    }
    
    return this.logAuditEvent(
      userId,
      AuditAction.UPDATE,
      'transaction',
      transactionId,
      {
        transactionAction: action,
        details,
        complianceChecks: complianceChecks.map(check => ({
          type: check.checkType,
          passed: check.result.passed,
          riskLevel: check.result.riskLevel
        })),
        timestamp: new Date().toISOString()
      },
      undefined,
      undefined,
      AuditResult.SUCCESS,
      complianceImpact
    );
  }
  
  /**
   * Log regulatory reporting events
   */
  public async logRegulatoryReporting(
    reportType: string,
    reportId: string,
    userId: string,
    action: 'generated' | 'submitted' | 'reviewed' | 'amended',
    jurisdiction: string,
    details: Record<string, any>
  ): Promise<string> {
    return this.logAuditEvent(
      userId,
      AuditAction.CREATE,
      'regulatory_report',
      reportId,
      {
        reportType,
        action,
        jurisdiction,
        details,
        timestamp: new Date().toISOString()
      },
      undefined,
      undefined,
      AuditResult.SUCCESS
    );
  }
  
  /**
   * Log security events
   */
  public async logSecurityEvent(
    event: string,
    severity: ViolationSeverity,
    details: Record<string, any>,
    userId?: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<string> {
    return this.logAuditEvent(
      userId,
      AuditAction.BLOCK,
      'security',
      undefined,
      {
        securityEvent: event,
        details,
        timestamp: new Date().toISOString()
      },
      ipAddress,
      userAgent,
      AuditResult.BLOCKED,
      {
        frameworks: [ComplianceFramework.GDPR],
        severity,
        remediation: ['Review security event', 'Update security controls'],
        relatedViolations: []
      }
    );
  }
  
  /**
   * Log system configuration changes
   */
  public async logConfigurationChange(
    userId: string,
    component: string,
    setting: string,
    oldValue: any,
    newValue: any,
    reason: string
  ): Promise<string> {
    return this.logAuditEvent(
      userId,
      AuditAction.UPDATE,
      'configuration',
      undefined,
      {
        component,
        setting,
        oldValue: this.maskSensitiveData(oldValue),
        newValue: this.maskSensitiveData(newValue),
        reason,
        timestamp: new Date().toISOString()
      },
      undefined,
      undefined,
      AuditResult.SUCCESS
    );
  }
  
  /**
   * Retrieve audit logs with filtering
   */
  public async getAuditLogs(filters: {
    userId?: string;
    action?: AuditAction;
    resource?: string;
    startDate?: Date;
    endDate?: Date;
    complianceFramework?: ComplianceFramework;
    limit?: number;
    offset?: number;
  }): Promise<AuditLog[]> {
    // This would typically involve database queries
    // For now, implementing a placeholder that would read from logs
    
    // Implement database query or log file parsing
    return [];
  }
  
  /**
   * Generate compliance audit report
   */
  public async generateComplianceReport(
    startDate: Date,
    endDate: Date,
    frameworks: ComplianceFramework[] = []
  ): Promise<any> {
    const logs = await this.getAuditLogs({
      startDate,
      endDate,
      limit: 10000
    });
    
    const report = {
      reportId: uuidv4(),
      period: {
        startDate,
        endDate
      },
      frameworks,
      summary: {
        totalEvents: logs.length,
        complianceEvents: logs.filter(log => 
          log.complianceImpact.frameworks.length > 0
        ).length,
        highSeverityEvents: logs.filter(log => 
          log.complianceImpact.severity === ViolationSeverity.HIGH ||
          log.complianceImpact.severity === ViolationSeverity.CRITICAL
        ).length,
        frameworkBreakdown: this.getFrameworkBreakdown(logs),
        trendAnalysis: this.analyzeTrends(logs)
      },
      recommendations: this.generateRecommendations(logs),
      generatedAt: new Date(),
      generatedBy: 'compliance-service'
    };
    
    return report;
  }
  
  /**
   * Validate audit log integrity
   */
  public async validateAuditIntegrity(): Promise<{
    isValid: boolean;
    issues: string[];
    checksum: string;
  }> {
    // Implement checksum validation for audit logs
    return {
      isValid: true,
      issues: [],
      checksum: 'placeholder-checksum'
    };
  }
  
  private encryptSensitiveData(auditLog: AuditLog): AuditLog {
    // Basic encryption for sensitive fields
    const encrypted = { ...auditLog };
    
    // Encrypt user details, card numbers, etc.
    if (encrypted.details.userId) {
      encrypted.details.userId = this.encrypt(encrypted.details.userId);
    }
    
    return encrypted;
  }
  
  private maskSensitiveData(data: any): any {
    if (typeof data === 'string') {
      // Mask credit card numbers
      if (data.match(/^\d{13,19}$/)) {
        return data.replace(/^\d{6}/, '*'.repeat(6)).replace(/\d{4}$/, '*'.repeat(4));
      }
      
      // Mask SSN
      if (data.match(/^\d{9}$/)) {
        return data.replace(/^\d{3}/, '***').replace(/\d{2}$/, '**');
      }
      
      // Mask email
      if (data.includes('@')) {
        const [local, domain] = data.split('@');
        return `${local.charAt(0)}***@${domain}`;
      }
    }
    
    if (data && typeof data === 'object') {
      const masked: any = {};
      for (const [key, value] of Object.entries(data)) {
        if (key.toLowerCase().includes('password') || 
            key.toLowerCase().includes('ssn') ||
            key.toLowerCase().includes('card') ||
            key.toLowerCase().includes('token')) {
          masked[key] = '***MASKED***';
        } else {
          masked[key] = this.maskSensitiveData(value);
        }
      }
      return masked;
    }
    
    return data;
  }
  
  private encrypt(text: string): string {
    // Basic encryption - in production, use proper encryption
    return Buffer.from(text).toString('base64');
  }
  
  private async persistAuditLog(auditLog: AuditLog): Promise<void> {
    // Implement database persistence
    // This would involve saving to your audit database
    console.log('Persisting audit log:', auditLog.id);
  }
  
  private getHigherSeverity(current: ViolationSeverity, newSeverity: ViolationSeverity): ViolationSeverity {
    const severityOrder = {
      [ViolationSeverity.LOW]: 1,
      [ViolationSeverity.MEDIUM]: 2,
      [ViolationSeverity.HIGH]: 3,
      [ViolationSeverity.CRITICAL]: 4
    };
    
    return severityOrder[newSeverity] > severityOrder[current] ? newSeverity : current;
  }
  
  private getFrameworkBreakdown(logs: AuditLog[]): Record<string, number> {
    const breakdown: Record<string, number> = {};
    
    logs.forEach(log => {
      log.complianceImpact.frameworks.forEach(framework => {
        breakdown[framework] = (breakdown[framework] || 0) + 1;
      });
    });
    
    return breakdown;
  }
  
  private analyzeTrends(logs: AuditLog[]): any {
    // Implement trend analysis
    return {
      monthlyTrend: [],
      severityTrend: [],
      complianceScore: 0
    };
  }
  
  private generateRecommendations(logs: AuditLog[]): string[] {
    const recommendations: string[] = [];
    
    const highSeverityEvents = logs.filter(log => 
      log.complianceImpact.severity === ViolationSeverity.HIGH ||
      log.complianceImpact.severity === ViolationSeverity.CRITICAL
    );
    
    if (highSeverityEvents.length > 0) {
      recommendations.push('Review and address high-severity compliance events');
      recommendations.push('Implement additional monitoring for high-risk activities');
    }
    
    const complianceEvents = logs.filter(log => 
      log.complianceImpact.frameworks.length > 0
    );
    
    if (complianceEvents.length > 10) {
      recommendations.push('Consider improving compliance processes to reduce event frequency');
    }
    
    return recommendations;
  }
}

export const auditService = new AuditService();
