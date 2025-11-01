import winston from 'winston';
import { DateTime } from 'luxon';
import * as fs from 'fs';
import * as path from 'path';

import {
  AuditLogEntry,
  ComplianceReport,
  ComplianceFinding,
  ComplianceSummary
} from '../../types';

export interface AuditConfig {
  enabled: boolean;
  logLevel: 'error' | 'warn' | 'info' | 'debug';
  destination: 'console' | 'file' | 'database' | 'cloudwatch';
  retentionDays: number;
  includeSensitiveData: boolean;
  redactKeys: boolean;
  logPath?: string;
  databaseConfig?: {
    host: string;
    port: number;
    database: string;
    username: string;
    password: string;
  };
  cloudWatchConfig?: {
    logGroupName: string;
    logStreamName: string;
    region: string;
  };
}

export interface AuditQuery {
  userId?: string;
  operation?: string;
  resource?: string;
  result?: 'success' | 'failure' | 'partial';
  startDate?: Date;
  endDate?: Date;
  limit?: number;
}

export interface AuditStatistics {
  totalOperations: number;
  successfulOperations: number;
  failedOperations: number;
  operationBreakdown: Record<string, number>;
  userActivity: Array<{ userId: string; count: number }>;
  resourceAccess: Array<{ resource: string; count: number }>;
  averageResponseTime: number;
  topErrorMessages: Array<{ error: string; count: number }>;
  timeSeriesData: Array<{ timestamp: Date; count: number }>;
}

/**
 * Audit Logging Service
 */
export class AuditLoggingService {
  private config: AuditConfig;
  private logger: winston.Logger;
  private auditLogs: Map<string, AuditLogEntry> = new Map();
  private operationStats: Map<string, { count: number; totalTime: number; errors: number }> = new Map();
  private userStats: Map<string, { count: number; operations: string[] }> = new Map();

  constructor(config: AuditConfig) {
    this.config = config;
    this.initializeLogger();
  }

  /**
   * Log a cryptographic operation
   */
  logOperation(
    userId: string,
    userType: 'human' | 'service' | 'system',
    operation: string,
    resource: string,
    resourceType: 'kms' | 'hsm' | 'key' | 'backup' | 'audit',
    result: 'success' | 'failure' | 'partial',
    metadata: Record<string, any> = {},
    errorMessage?: string,
    sourceIP?: string,
    userAgent?: string
  ): string {
    const logId = `audit-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    const entry: AuditLogEntry = {
      id: logId,
      timestamp: new Date(),
      userId,
      userType,
      operation,
      resource,
      resourceType,
      result,
      errorMessage,
      sourceIP,
      userAgent,
      metadata: this.sanitizeMetadata(metadata),
      sensitiveData: this.containsSensitiveData(metadata)
    };

    this.auditLogs.set(logId, entry);
    this.updateStatistics(entry);

    // Log to Winston logger
    this.logToWinston(entry);

    return logId;
  }

  /**
   * Log KMS operation
   */
  logKMSOperation(
    userId: string,
    operation: string,
    keyId: string,
    result: 'success' | 'failure' | 'partial',
    metadata: Record<string, any> = {},
    errorMessage?: string,
    sourceIP?: string
  ): string {
    return this.logOperation(
      userId,
      'service',
      operation,
      keyId,
      'kms',
      result,
      { operation, keyId, ...metadata },
      errorMessage,
      sourceIP
    );
  }

  /**
   * Log HSM operation
   */
  logHSMOperation(
    userId: string,
    operation: string,
    keyId: string,
    clusterId: string,
    result: 'success' | 'failure' | 'partial',
    metadata: Record<string, any> = {},
    errorMessage?: string,
    sourceIP?: string
  ): string {
    return this.logOperation(
      userId,
      'service',
      operation,
      keyId,
      'hsm',
      result,
      { operation, keyId, clusterId, ...metadata },
      errorMessage,
      sourceIP
    );
  }

  /**
   * Log key management operation
   */
  logKeyManagementOperation(
    userId: string,
    operation: string,
    keyId: string,
    result: 'success' | 'failure' | 'partial',
    metadata: Record<string, any> = {},
    errorMessage?: string,
    sourceIP?: string,
    userType: 'human' | 'service' | 'system' = 'service'
  ): string {
    return this.logOperation(
      userId,
      userType,
      operation,
      keyId,
      'key',
      result,
      { operation, keyId, ...metadata },
      errorMessage,
      sourceIP,
      userAgent
    );
  }

  /**
   * Log backup operation
   */
  logBackupOperation(
    userId: string,
    operation: string,
    backupId: string,
    result: 'success' | 'failure' | 'partial',
    metadata: Record<string, any> = {},
    errorMessage?: string,
    sourceIP?: string
  ): string {
    return this.logOperation(
      userId,
      'service',
      operation,
      backupId,
      'backup',
      result,
      { operation, backupId, ...metadata },
      errorMessage,
      sourceIP
    );
  }

  /**
   * Log authentication event
   */
  logAuthenticationEvent(
    userId: string,
    event: 'login' | 'logout' | 'failed_login' | 'token_refresh',
    result: 'success' | 'failure' | 'partial',
    metadata: Record<string, any> = {},
    sourceIP?: string,
    userAgent?: string
  ): string {
    return this.logOperation(
      userId,
      'human',
      event,
      `auth-${userId}`,
      'audit',
      result,
      { event, ...metadata },
      undefined,
      sourceIP,
      userAgent
    );
  }

  /**
   * Log access control event
   */
  logAccessControlEvent(
    userId: string,
    action: string,
    resource: string,
    result: 'success' | 'failure' | 'partial',
    reason?: string,
    metadata: Record<string, any> = {},
    sourceIP?: string
  ): string {
    return this.logOperation(
      userId,
      'human',
      action,
      resource,
      'audit',
      result,
      { action, resource, reason, ...metadata },
      reason,
      sourceIP
    );
  }

  /**
   * Query audit logs
   */
  queryLogs(query: AuditQuery): AuditLogEntry[] {
    let logs = Array.from(this.auditLogs.values());

    // Apply filters
    if (query.userId) {
      logs = logs.filter(log => log.userId === query.userId);
    }

    if (query.operation) {
      logs = logs.filter(log => log.operation === query.operation);
    }

    if (query.resource) {
      logs = logs.filter(log => log.resource === query.resource);
    }

    if (query.result) {
      logs = logs.filter(log => log.result === query.result);
    }

    if (query.startDate) {
      logs = logs.filter(log => log.timestamp >= query.startDate!);
    }

    if (query.endDate) {
      logs = logs.filter(log => log.timestamp <= query.endDate!);
    }

    // Sort by timestamp (newest first)
    logs.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

    // Apply limit
    if (query.limit) {
      logs = logs.slice(0, query.limit);
    }

    return logs;
  }

  /**
   * Get audit log by ID
   */
  getAuditLog(logId: string): AuditLogEntry | undefined {
    return this.auditLogs.get(logId);
  }

  /**
   * Get audit statistics
   */
  getAuditStatistics(startDate?: Date, endDate?: Date): AuditStatistics {
    let logs = Array.from(this.auditLogs.values());

    if (startDate) {
      logs = logs.filter(log => log.timestamp >= startDate);
    }

    if (endDate) {
      logs = logs.filter(log => log.timestamp <= endDate);
    }

    const successfulOperations = logs.filter(log => log.result === 'success').length;
    const failedOperations = logs.filter(log => log.result === 'failure').length;
    const totalOperations = logs.length;

    // Operation breakdown
    const operationBreakdown: Record<string, number> = {};
    logs.forEach(log => {
      operationBreakdown[log.operation] = (operationBreakdown[log.operation] || 0) + 1;
    });

    // User activity
    const userActivityMap: Map<string, number> = new Map();
    logs.forEach(log => {
      userActivityMap.set(log.userId, (userActivityMap.get(log.userId) || 0) + 1);
    });
    const userActivity = Array.from(userActivityMap.entries())
      .map(([userId, count]) => ({ userId, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Resource access
    const resourceAccessMap: Map<string, number> = new Map();
    logs.forEach(log => {
      resourceAccessMap.set(log.resource, (resourceAccessMap.get(log.resource) || 0) + 1);
    });
    const resourceAccess = Array.from(resourceAccessMap.entries())
      .map(([resource, count]) => ({ resource, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Average response time (if available in metadata)
    const responseTimes = logs
      .filter(log => log.metadata.responseTime)
      .map(log => log.metadata.responseTime);
    const averageResponseTime = responseTimes.length > 0
      ? responseTimes.reduce((sum, time) => sum + time, 0) / responseTimes.length
      : 0;

    // Top error messages
    const errorMessages = logs
      .filter(log => log.errorMessage)
      .map(log => log.errorMessage!);
    const errorMap: Map<string, number> = new Map();
    errorMessages.forEach(error => {
      errorMap.set(error, (errorMap.get(error) || 0) + 1);
    });
    const topErrorMessages = Array.from(errorMap.entries())
      .map(([error, count]) => ({ error, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Time series data (by hour)
    const timeSeriesMap: Map<string, number> = new Map();
    logs.forEach(log => {
      const hour = DateTime.fromJSDate(log.timestamp).toFormat('yyyy-LL-dd HH');
      timeSeriesMap.set(hour, (timeSeriesMap.get(hour) || 0) + 1);
    });
    const timeSeriesData = Array.from(timeSeriesMap.entries())
      .map(([timestamp, count]) => ({ timestamp: new Date(timestamp), count }))
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    return {
      totalOperations,
      successfulOperations,
      failedOperations,
      operationBreakdown,
      userActivity,
      resourceAccess,
      averageResponseTime,
      topErrorMessages,
      timeSeriesData
    };
  }

  /**
   * Generate compliance report
   */
  generateComplianceReport(
    framework: 'SOX' | 'PCI-DSS' | 'GDPR' | 'HIPAA' | 'FIPS',
    startDate: Date,
    endDate: Date
  ): ComplianceReport {
    const logs = this.queryLogs({ startDate, endDate });
    const findings: ComplianceFinding[] = [];

    // Generate framework-specific compliance checks
    switch (framework) {
      case 'PCI-DSS':
        findings.push(...this.performPCIComplianceChecks(logs));
        break;
      case 'SOX':
        findings.push(...this.performSOXComplianceChecks(logs));
        break;
      case 'GDPR':
        findings.push(...this.performGDPRComplianceChecks(logs));
        break;
      case 'HIPAA':
        findings.push(...this.performHIPAAComplianceChecks(logs));
        break;
      case 'FIPS':
        findings.push(...this.performFIPSComplianceChecks(logs));
        break;
    }

    const passed = findings.filter(f => f.severity === 'low').length;
    const failed = findings.filter(f => f.severity === 'high' || f.severity === 'critical').length;
    const warnings = findings.filter(f => f.severity === 'medium').length;
    const totalChecks = findings.length;
    const score = totalChecks > 0 ? (passed / totalChecks) * 100 : 100;

    const summary: ComplianceSummary = {
      totalChecks,
      passed,
      failed,
      warnings,
      score
    };

    return {
      framework,
      generatedAt: new Date(),
      period: {
        start: startDate,
        end: endDate
      },
      findings,
      summary
    };
  }

  /**
   * Export audit logs
   */
  exportAuditLogs(
    query: AuditQuery,
    format: 'json' | 'csv' | 'xml' = 'json'
  ): string {
    const logs = this.queryLogs(query);

    switch (format) {
      case 'json':
        return JSON.stringify(logs, null, 2);
      
      case 'csv':
        return this.convertToCSV(logs);
      
      case 'xml':
        return this.convertToXML(logs);
      
      default:
        throw new Error(`Unsupported format: ${format}`);
    }
  }

  /**
   * Clean up old audit logs
   */
  cleanupOldLogs(): number {
    const cutoffDate = DateTime.now().minus({ days: this.config.retentionDays }).toJSDate();
    let deletedCount = 0;

    for (const [logId, log] of this.auditLogs) {
      if (log.timestamp < cutoffDate) {
        this.auditLogs.delete(logId);
        deletedCount++;
      }
    }

    return deletedCount;
  }

  /**
   * Set up real-time audit monitoring
   */
  setupAuditMonitoring(
    filter: AuditQuery,
    callback: (log: AuditLogEntry) => void,
    intervalMs: number = 5000
  ): NodeJS.Timer {
    return setInterval(() => {
      const newLogs = this.queryLogs({ ...filter, startDate: new Date(Date.now() - intervalMs) });
      newLogs.forEach(callback);
    }, intervalMs);
  }

  private initializeLogger(): void {
    const transports: winston.transport[] = [];

    if (this.config.destination === 'console' || this.config.destination === 'file') {
      transports.push(
        new winston.transports.Console({
          level: this.config.logLevel,
          format: winston.format.combine(
            winston.format.timestamp(),
            winston.format.errors({ stack: true }),
            winston.format.json()
          )
        })
      );
    }

    if (this.config.destination === 'file' && this.config.logPath) {
      transports.push(
        new winston.transports.File({
          filename: this.config.logPath,
          level: this.config.logLevel,
          format: winston.format.combine(
            winston.format.timestamp(),
            winston.format.errors({ stack: true }),
            winston.format.json()
          )
        })
      );
    }

    this.logger = winston.createLogger({
      level: this.config.logLevel,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      transports
    });
  }

  private sanitizeMetadata(metadata: Record<string, any>): Record<string, any> {
    if (this.config.redactKeys) {
      // Redact sensitive fields
      const sensitiveFields = ['password', 'secret', 'key', 'token', 'credential'];
      const sanitized = { ...metadata };

      Object.keys(sanitized).forEach(key => {
        if (sensitiveFields.some(field => key.toLowerCase().includes(field))) {
          sanitized[key] = '***REDACTED***';
        }
      });

      return sanitized;
    }

    return metadata;
  }

  private containsSensitiveData(metadata: Record<string, any>): boolean {
    if (this.config.includeSensitiveData) {
      return false;
    }

    const sensitiveFields = ['password', 'secret', 'key', 'token', 'credential', 'pii'];
    return Object.keys(metadata).some(key => 
      sensitiveFields.some(field => key.toLowerCase().includes(field))
    );
  }

  private updateStatistics(entry: AuditLogEntry): void {
    // Update operation statistics
    const opStats = this.operationStats.get(entry.operation) || { count: 0, totalTime: 0, errors: 0 };
    opStats.count++;
    if (entry.result === 'failure') {
      opStats.errors++;
    }
    this.operationStats.set(entry.operation, opStats);

    // Update user statistics
    const userStats = this.userStats.get(entry.userId) || { count: 0, operations: [] };
    userStats.count++;
    userStats.operations.push(entry.operation);
    this.userStats.set(entry.userId, userStats);
  }

  private logToWinston(entry: AuditLogEntry): void {
    const logData = {
      ...entry,
      timestamp: entry.timestamp.toISOString()
    };

    const level = entry.result === 'success' ? 'info' : 'warn';
    this.logger.log(level, 'Audit Log', logData);
  }

  private convertToCSV(logs: AuditLogEntry[]): string {
    if (logs.length === 0) return '';

    const headers = Object.keys(logs[0]);
    const csvRows = [headers.join(',')];

    logs.forEach(log => {
      const values = headers.map(header => {
        const value = (log as any)[header];
        if (typeof value === 'object' && value !== null) {
          return `"${JSON.stringify(value).replace(/"/g, '""')}"`;
        }
        return `"${String(value).replace(/"/g, '""')}"`;
      });
      csvRows.push(values.join(','));
    });

    return csvRows.join('\n');
  }

  private convertToXML(logs: AuditLogEntry[]): string {
    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<AuditLogs>\n';
    
    logs.forEach(log => {
      xml += '  <AuditLog>\n';
      Object.entries(log).forEach(([key, value]) => {
        if (typeof value === 'object') {
          xml += `    <${key}>${JSON.stringify(value)}</${key}>\n`;
        } else {
          xml += `    <${key}><![CDATA[${value}]]></${key}>\n`;
        }
      });
      xml += '  </AuditLog>\n';
    });
    
    xml += '</AuditLogs>';
    return xml;
  }

  private performPCIComplianceChecks(logs: AuditLogEntry[]): ComplianceFinding[] {
    const findings: ComplianceFinding[] = [];

    // Check for proper authentication
    const failedAuths = logs.filter(log => log.operation.includes('failed'));
    if (failedAuths.length > logs.length * 0.1) {
      findings.push({
        id: 'pci-001',
        severity: 'medium',
        category: 'Authentication',
        description: 'High rate of failed authentication attempts detected',
        remediation: 'Review authentication mechanisms and implement proper rate limiting',
        timestamp: new Date()
      });
    }

    // Check for encryption usage
    const encryptionOperations = logs.filter(log => 
      log.operation.includes('encrypt') || log.operation.includes('decrypt')
    );
    if (encryptionOperations.length < logs.length * 0.5) {
      findings.push({
        id: 'pci-002',
        severity: 'high',
        category: 'Encryption',
        description: 'Low usage of encryption operations',
        remediation: 'Ensure all sensitive data is encrypted at rest and in transit',
        timestamp: new Date()
      });
    }

    return findings;
  }

  private performSOXComplianceChecks(logs: AuditLogEntry[]): ComplianceFinding[] {
    const findings: ComplianceFinding[] = [];

    // Check for complete audit trail
    const criticalOperations = logs.filter(log => 
      ['create', 'delete', 'modify', 'access'].some(op => log.operation.includes(op))
    );
    if (criticalOperations.length === 0) {
      findings.push({
        id: 'sox-001',
        severity: 'high',
        category: 'Audit Trail',
        description: 'No critical operations logged',
        remediation: 'Ensure all critical business operations are logged and monitored',
        timestamp: new Date()
      });
    }

    return findings;
  }

  private performGDPRComplianceChecks(logs: AuditLogEntry[]): ComplianceFinding[] {
    const findings: ComplianceFinding[] = [];

    // Check for data access logging
    const dataAccess = logs.filter(log => 
      log.operation.includes('read') || log.operation.includes('access')
    );
    if (dataAccess.length === 0) {
      findings.push({
        id: 'gdpr-001',
        severity: 'high',
        category: 'Data Access',
        description: 'No data access operations logged',
        remediation: 'Log all personal data access for GDPR compliance',
        timestamp: new Date()
      });
    }

    return findings;
  }

  private performHIPAAComplianceChecks(logs: AuditLogEntry[]): ComplianceFinding[] {
    const findings: ComplianceFinding[] = [];

    // Check for PHI access logging
    const phiAccess = logs.filter(log => 
      log.metadata.containsPHI || log.operation.includes('phi')
    );
    if (phiAccess.length === 0) {
      findings.push({
        id: 'hipaa-001',
        severity: 'critical',
        category: 'PHI Access',
        description: 'No PHI access logged',
        remediation: 'Implement comprehensive PHI access logging',
        timestamp: new Date()
      });
    }

    return findings;
  }

  private performFIPSComplianceChecks(logs: AuditLogEntry[]): ComplianceFinding[] {
    const findings: ComplianceFinding[] = [];

    // Check for FIPS-approved algorithms
    const nonFipsOperations = logs.filter(log => 
      ['MD5', 'SHA1', 'DES', 'RC4'].some(algo => log.metadata.algorithm?.includes(algo))
    );
    if (nonFipsOperations.length > 0) {
      findings.push({
        id: 'fips-001',
        severity: 'critical',
        category: 'Cryptographic Algorithms',
        description: 'Non-FIPS approved algorithms detected',
        remediation: 'Replace with FIPS 140-2 approved algorithms',
        timestamp: new Date()
      });
    }

    return findings;
  }
}
