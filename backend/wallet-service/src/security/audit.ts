/**
 * Audit logging system for wallet management service
 * Provides comprehensive logging for security, compliance, and monitoring
 */

import winston from 'winston';
import pino from 'pino';
import { v4 as uuidv4 } from 'uuid';
import { EventEmitter } from 'events';
import {
  AuditLogEntry,
  SecurityEvent,
  WalletAddress,
  TransactionResponse,
  BlockchainType,
  WalletStatus
} from '../types';

export interface AuditConfig {
  level: 'error' | 'warn' | 'info' | 'debug';
  retentionDays: number;
  enableConsole: boolean;
  enableFile: boolean;
  enableDatabase: boolean;
  filePath?: string;
  databaseUrl?: string;
  alertThresholds: {
    failedAuthAttempts: number;
    suspiciousTransactions: number;
    keyOperations: number;
  };
}

export interface SecurityAlertConfig {
  enabled: boolean;
  channels: ('email' | 'webhook' | 'slack' | 'sms')[];
  webhookUrl?: string;
  emailRecipients?: string[];
  slackChannel?: string;
  phoneNumbers?: string[];
}

export class AuditLogger extends EventEmitter {
  private static instance: AuditLogger;
  private winstonLogger: winston.Logger;
  private pinoLogger: pino.Logger;
  private config: AuditConfig;
  private securityAlertConfig: SecurityAlertConfig;
  private failedAuthAttempts: Map<string, number> = new Map();
  private suspiciousActivityTracker: Map<string, number> = new Map();

  private constructor(config: AuditConfig, securityAlertConfig: SecurityAlertConfig) {
    super();
    this.config = config;
    this.securityAlertConfig = securityAlertConfig;
    this.initializeLoggers();
  }

  public static getInstance(
    config?: AuditConfig,
    securityAlertConfig?: SecurityAlertConfig
  ): AuditLogger {
    if (!AuditLogger.instance && config && securityAlertConfig) {
      AuditLogger.instance = new AuditLogger(config, securityAlertConfig);
    } else if (!AuditLogger.instance) {
      throw new Error('AuditLogger must be initialized with configuration');
    }
    return AuditLogger.instance;
  }

  private initializeLoggers(): void {
    // Winston Logger
    this.winstonLogger = winston.createLogger({
      level: this.config.level,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json(),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          return JSON.stringify({
            timestamp,
            level,
            message,
            ...meta
          });
        })
      ),
      transports: [
        ...(this.config.enableConsole ? [
          new winston.transports.Console({
            format: winston.format.combine(
              winston.format.colorize(),
              winston.format.simple()
            )
          })
        ] : []),
        ...(this.config.enableFile && this.config.filePath ? [
          new winston.transports.File({
            filename: this.config.filePath,
            maxsize: 5242880, // 5MB
            maxFiles: 5
          })
        ] : [])
      ]
    });

    // Pino Logger
    this.pinoLogger = pino({
      level: this.config.level,
      base: null,
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: {
        level: (label) => ({ level: label })
      },
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard'
        }
      }
    });
  }

  /**
   * Log wallet creation event
   */
  public logWalletCreation(data: {
    userId: string;
    walletId: string;
    type: 'custodial' | 'non_custodial';
    blockchain: BlockchainType;
    network: 'mainnet' | 'testnet';
    ipAddress?: string;
    userAgent?: string;
  }): void {
    const auditEntry: AuditLogEntry = {
      id: uuidv4(),
      userId: data.userId,
      walletId: data.walletId,
      action: 'WALLET_CREATED',
      resource: 'wallet',
      operation: 'CREATE',
      status: 'success',
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
      timestamp: new Date(),
      details: {
        walletType: data.type,
        blockchain: data.blockchain,
        network: data.network
      },
      metadata: {
        category: 'wallet_management',
        severity: 'low'
      }
    };

    this.logAuditEvent(auditEntry);
  }

  /**
   * Log wallet access event
   */
  public logWalletAccess(data: {
    userId: string;
    walletId: string;
    action: string;
    ipAddress?: string;
    userAgent?: string;
    success: boolean;
  }): void {
    const auditEntry: AuditLogEntry = {
      id: uuidv4(),
      userId: data.userId,
      walletId: data.walletId,
      action: `WALLET_${data.action.toUpperCase()}`,
      resource: 'wallet',
      operation: data.action.toUpperCase(),
      status: data.success ? 'success' : 'failure',
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
      timestamp: new Date(),
      details: {},
      metadata: {
        category: 'wallet_management',
        severity: data.success ? 'low' : 'medium'
      }
    };

    this.logAuditEvent(auditEntry);

    // Check for failed attempts
    if (!data.success) {
      this.trackFailedAttempts(data.userId);
    }
  }

  /**
   * Log transaction events
   */
  public logTransactionEvent(data: {
    userId: string;
    walletId: string;
    transactionHash?: string;
    type: 'initiated' | 'confirmed' | 'failed' | 'cancelled';
    from: string;
    to: string;
    value: string;
    blockchain: BlockchainType;
    success: boolean;
    ipAddress?: string;
    userAgent?: string;
  }): void {
    const auditEntry: AuditLogEntry = {
      id: uuidv4(),
      userId: data.userId,
      walletId: data.walletId,
      action: `TRANSACTION_${data.type.toUpperCase()}`,
      resource: 'transaction',
      operation: 'TRANSFER',
      status: data.success ? 'success' : 'failure',
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
      timestamp: new Date(),
      details: {
        transactionHash: data.transactionHash,
        from: data.from,
        to: data.to,
        value: data.value,
        blockchain: data.blockchain
      },
      metadata: {
        category: 'transaction',
        severity: data.success ? 'low' : 'high'
      }
    };

    this.logAuditEvent(auditEntry);

    // Track suspicious transaction patterns
    if (!data.success) {
      this.trackSuspiciousActivity(data.userId);
    }
  }

  /**
   * Log key management events
   */
  public logKeyManagementEvent(data: {
    userId: string;
    walletId: string;
    keyId?: string;
    operation: 'generate' | 'encrypt' | 'decrypt' | 'rotate' | 'backup' | 'restore' | 'export';
    success: boolean;
    ipAddress?: string;
    userAgent?: string;
    keyType?: string;
  }): void {
    const auditEntry: AuditLogEntry = {
      id: uuidv4(),
      userId: data.userId,
      walletId: data.walletId,
      action: `KEY_${data.operation.toUpperCase()}`,
      resource: 'key',
      operation: data.operation.toUpperCase(),
      status: data.success ? 'success' : 'failure',
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
      timestamp: new Date(),
      details: {
        keyId: data.keyId,
        keyType: data.keyType
      },
      metadata: {
        category: 'key_management',
        severity: 'high', // Key operations are always high severity
        critical: true
      }
    };

    this.logAuditEvent(auditEntry);

    // Alert on key operations if threshold exceeded
    this.checkKeyOperationAlert();
  }

  /**
   * Log security events
   */
  public logSecurityEvent(data: {
    eventType: SecurityEvent['eventType'];
    severity: SecurityEvent['severity'];
    source: string;
    description: string;
    userId?: string;
    walletId?: string;
    metadata?: Record<string, any>;
  }): void {
    const securityEvent: SecurityEvent = {
      id: uuidv4(),
      eventType: data.eventType,
      severity: data.severity,
      source: data.source,
      description: data.description,
      timestamp: new Date(),
      resolved: false,
      metadata: data.metadata || {}
    };

    // Log to Winston
    this.winstonLogger.error('Security event detected', {
      eventType: data.eventType,
      severity: data.severity,
      source: data.source,
      description: data.description,
      userId: data.userId,
      walletId: data.walletId,
      metadata: data.metadata
    });

    // Log to Pino
    this.pinoLogger.error({
      msg: 'Security event detected',
      eventType: data.eventType,
      severity: data.severity,
      source: data.source,
      description: data.description
    });

    // Emit event for external handlers
    this.emit('securityEvent', securityEvent);

    // Send alerts if configured
    if (this.securityAlertConfig.enabled) {
      this.sendSecurityAlert(securityEvent);
    }
  }

  /**
   * Log authentication events
   */
  public logAuthEvent(data: {
    userId?: string;
    email?: string;
    action: 'login' | 'logout' | 'password_change' | 'mfa_verify' | 'account_locked';
    success: boolean;
    ipAddress?: string;
    userAgent?: string;
    reason?: string;
  }): void {
    const auditEntry: AuditLogEntry = {
      id: uuidv4(),
      userId: data.userId,
      action: `AUTH_${data.action.toUpperCase()}`,
      resource: 'authentication',
      operation: data.action.toUpperCase(),
      status: data.success ? 'success' : 'failure',
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
      timestamp: new Date(),
      details: {
        email: data.email,
        reason: data.reason
      },
      metadata: {
        category: 'authentication',
        severity: data.success ? 'low' : 'medium'
      }
    };

    this.logAuditEvent(auditEntry);

    // Track failed authentication attempts
    if (!data.success && data.email) {
      this.trackFailedAuthAttempts(data.email);
    }
  }

  /**
   * Log system events
   */
  public logSystemEvent(data: {
    component: string;
    action: string;
    status: 'success' | 'failure' | 'warning';
    message: string;
    metadata?: Record<string, any>;
  }): void {
    const logLevel = data.status === 'failure' ? 'error' : 
                    data.status === 'warning' ? 'warn' : 'info';

    this.winstonLogger[logLevel](data.message, {
      component: data.component,
      action: data.action,
      status: data.status,
      metadata: data.metadata
    });

    this.pinoLogger[logLevel]({
      msg: data.message,
      component: data.component,
      action: data.action,
      status: data.status
    });
  }

  /**
   * Get audit log entries with filtering and pagination
   */
  public async getAuditLogs(filters: {
    userId?: string;
    walletId?: string;
    action?: string;
    status?: 'success' | 'failure';
    startDate?: Date;
    endDate?: Date;
    page?: number;
    limit?: number;
  }): Promise<{ entries: AuditLogEntry[]; total: number }> {
    // This would typically query a database
    // For now, return empty results
    return {
      entries: [],
      total: 0
    };
  }

  /**
   * Get security events
   */
  public async getSecurityEvents(filters: {
    severity?: SecurityEvent['severity'];
    eventType?: SecurityEvent['eventType'];
    resolved?: boolean;
    startDate?: Date;
    endDate?: Date;
    page?: number;
    limit?: number;
  }): Promise<{ events: SecurityEvent[]; total: number }> {
    // This would typically query a database
    return {
      events: [],
      total: 0
    };
  }

  /**
   * Mark security event as resolved
   */
  public markSecurityEventResolved(eventId: string, resolvedBy: string, notes?: string): void {
    // This would update the database
    this.winstonLogger.info('Security event resolved', {
      eventId,
      resolvedBy,
      notes
    });
  }

  /**
   * Generate compliance report
   */
  public async generateComplianceReport(period: {
    start: Date;
    end: Date;
  }): Promise<{
    period: { start: Date; end: Date };
    summary: {
      totalEvents: number;
      securityEvents: number;
      walletOperations: number;
      keyOperations: number;
      transactions: number;
    };
    events: AuditLogEntry[];
    securityEvents: SecurityEvent[];
  }> {
    // This would query the database for the specified period
    return {
      period,
      summary: {
        totalEvents: 0,
        securityEvents: 0,
        walletOperations: 0,
        keyOperations: 0,
        transactions: 0
      },
      events: [],
      securityEvents: []
    };
  }

  /**
   * Clean up old audit logs
   */
  public async cleanupOldLogs(): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - this.config.retentionDays);

    // This would delete old records from the database
    this.winstonLogger.info('Audit log cleanup completed', {
      cutoffDate: cutoffDate.toISOString()
    });

    return 0; // Return number of deleted records
  }

  private logAuditEvent(entry: AuditLogEntry): void {
    // Log to Winston
    this.winstonLogger.info('Audit event', {
      id: entry.id,
      userId: entry.userId,
      walletId: entry.walletId,
      action: entry.action,
      resource: entry.resource,
      operation: entry.operation,
      status: entry.status,
      timestamp: entry.timestamp,
      details: entry.details,
      metadata: entry.metadata
    });

    // Log to Pino
    this.pinoLogger.info({
      msg: 'Audit event',
      id: entry.id,
      userId: entry.userId,
      walletId: entry.walletId,
      action: entry.action,
      resource: entry.resource,
      operation: entry.operation,
      status: entry.status,
      details: entry.details
    });

    // Emit event for database storage
    this.emit('auditEvent', entry);
  }

  private trackFailedAttempts(userId: string): void {
    const attempts = this.failedAuthAttempts.get(userId) || 0;
    const newCount = attempts + 1;
    this.failedAuthAttempts.set(userId, newCount);

    if (newCount >= this.config.alertThresholds.failedAuthAttempts) {
      this.logSecurityEvent({
        eventType: 'unauthorized_access',
        severity: 'high',
        source: 'audit_logger',
        description: `Multiple failed authentication attempts for user ${userId}`,
        userId,
        metadata: { attemptCount: newCount }
      });

      // Reset counter after alert
      this.failedAuthAttempts.set(userId, 0);
    }
  }

  private trackSuspiciousActivity(userId: string): void {
    const attempts = this.suspiciousActivityTracker.get(userId) || 0;
    const newCount = attempts + 1;
    this.suspiciousActivityTracker.set(userId, newCount);

    if (newCount >= this.config.alertThresholds.suspiciousTransactions) {
      this.logSecurityEvent({
        eventType: 'suspicious_activity',
        severity: 'medium',
        source: 'audit_logger',
        description: `Suspicious transaction activity detected for user ${userId}`,
        userId,
        metadata: { activityCount: newCount }
      });

      this.suspiciousActivityTracker.set(userId, 0);
    }
  }

  private checkKeyOperationAlert(): void {
    // This would track key operations and alert if threshold exceeded
    // Implementation would depend on specific requirements
  }

  private trackFailedAuthAttempts(identifier: string): void {
    const attempts = this.failedAuthAttempts.get(identifier) || 0;
    this.failedAuthAttempts.set(identifier, attempts + 1);

    if (attempts + 1 >= 5) { // Configurable threshold
      this.logSecurityEvent({
        eventType: 'failed_authentication',
        severity: 'high',
        source: 'auth_system',
        description: `Multiple failed authentication attempts for ${identifier}`,
        metadata: { attemptCount: attempts + 1 }
      });
    }
  }

  private async sendSecurityAlert(event: SecurityEvent): Promise<void> {
    if (!this.securityAlertConfig.enabled) return;

    const alertMessage = {
      title: `Security Alert: ${event.eventType}`,
      description: event.description,
      severity: event.severity,
      timestamp: event.timestamp.toISOString(),
      source: event.source,
      eventId: event.id
    };

    // Send to configured channels
    for (const channel of this.securityAlertConfig.channels) {
      try {
        switch (channel) {
          case 'webhook':
            if (this.securityAlertConfig.webhookUrl) {
              await this.sendWebhookAlert(alertMessage);
            }
            break;
          case 'email':
            // Implement email sending
            break;
          case 'slack':
            // Implement Slack notification
            break;
          case 'sms':
            // Implement SMS notification
            break;
        }
      } catch (error) {
        this.winstonLogger.error('Failed to send security alert', {
          channel,
          error: error.message,
          eventId: event.id
        });
      }
    }
  }

  private async sendWebhookAlert(message: any): Promise<void> {
    if (!this.securityAlertConfig.webhookUrl) return;

    const response = await fetch(this.securityAlertConfig.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(message)
    });

    if (!response.ok) {
      throw new Error(`Webhook alert failed: ${response.statusText}`);
    }
  }

  /**
   * Get audit statistics
   */
  public getAuditStatistics(): {
    totalEvents: number;
    securityEvents: number;
    failedAuthAttempts: number;
    suspiciousActivities: number;
    keyOperations: number;
  } {
    return {
      totalEvents: 0, // Would track from database
      securityEvents: 0,
      failedAuthAttempts: this.failedAuthAttempts.size,
      suspiciousActivities: this.suspiciousActivityTracker.size,
      keyOperations: 0
    };
  }

  /**
   * Health check for audit logging system
   */
  public async healthCheck(): Promise<{
    status: 'healthy' | 'unhealthy';
    details: any;
  }> {
    try {
      // Test logger functionality
      this.winstonLogger.info('Audit logger health check');
      
      return {
        status: 'healthy',
        details: {
          loggerActive: true,
          config: this.config,
          statistics: this.getAuditStatistics()
        }
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        details: {
          error: error.message
        }
      };
    }
  }
}

export const auditLogger = AuditLogger.getInstance();