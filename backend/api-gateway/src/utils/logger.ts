import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { LogEntry } from '@/types';
import { config } from '@/config';

// Custom log format
const logFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss',
  }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.prettyPrint()
);

// Console format for development
const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({
    format: 'HH:mm:ss',
  }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    let msg = `${timestamp} [${level}]: ${message}`;
    if (Object.keys(meta).length) {
      msg += `\n${JSON.stringify(meta, null, 2)}`;
    }
    return msg;
  })
);

// Create transports
const transports: winston.transport[] = [];

// Console transport for development
if (config.server.env === 'development') {
  transports.push(
    new winston.transports.Console({
      format: consoleFormat,
      level: config.logging.level,
    })
  );
}

// File transport for all environments
const fileRotateTransport = new DailyRotateFile({
  filename: `${config.logging.dir}/api-gateway-%DATE%.log`,
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '14d',
  format: logFormat,
  level: config.logging.level,
});

transports.push(fileRotateTransport);

// Error log transport
transports.push(
  new DailyRotateFile({
    filename: `${config.logging.dir}/error-%DATE%.log`,
    datePattern: 'YYYY-MM-DD',
    zippedArchive: true,
    maxSize: '20m',
    maxFiles: '30d',
    format: logFormat,
    level: 'error',
  })
);

// Audit log transport (separate file for compliance)
if (config.compliance.pciDssMode) {
  transports.push(
    new DailyRotateFile({
      filename: `${config.logging.dir}/audit-%DATE%.log`,
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxSize: '50m',
      maxFiles: `${config.compliance.auditLogRetentionDays}d`,
      format: logFormat,
      level: 'info',
    })
  );
}

// Create logger instance
export const logger = winston.createLogger({
  level: config.logging.level,
  format: logFormat,
  transports,
  exitOnError: false,
});

// Performance logger
export const performanceLogger = winston.createLogger({
  level: 'info',
  format: logFormat,
  transports: [
    new DailyRotateFile({
      filename: `${config.logging.dir}/performance-%DATE%.log`,
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxSize: '20m',
      maxFiles: '7d',
      format: logFormat,
    }),
  ],
});

// Security logger
export const securityLogger = winston.createLogger({
  level: 'warn',
  format: logFormat,
  transports: [
    new DailyRotateFile({
      filename: `${config.logging.dir}/security-%DATE%.log`,
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxSize: '50m',
      maxFiles: `${config.compliance.auditLogRetentionDays}d`,
      format: logFormat,
    }),
  ],
});

// Logger utility functions
export class Logger {
  static info(message: string, metadata?: Record<string, any>) {
    logger.info(message, metadata);
  }

  static error(message: string, error?: Error | any, metadata?: Record<string, any>) {
    if (error instanceof Error) {
      logger.error(message, {
        error: error.message,
        stack: error.stack,
        ...metadata,
      });
    } else {
      logger.error(message, { error, ...metadata });
    }
  }

  static warn(message: string, metadata?: Record<string, any>) {
    logger.warn(message, metadata);
  }

  static debug(message: string, metadata?: Record<string, any>) {
    logger.debug(message, metadata);
  }

  // Request logging
  static logRequest(req: any, res: any, responseTime: number) {
    const logEntry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: 'info',
      message: 'HTTP Request',
      requestId: req.id || req.headers['x-request-id'],
      userId: req.user?.sub,
      ip: req.ip || req.connection.remoteAddress,
      userAgent: req.headers['user-agent'],
      method: req.method,
      url: req.originalUrl,
      statusCode: res.statusCode,
      responseTime,
      metadata: {
        query: req.query,
        params: req.params,
        headers: {
          'content-type': req.headers['content-type'],
          authorization: req.headers.authorization ? '[REDACTED]' : undefined,
        },
      },
    };

    logger.info(logEntry.message, logEntry);

    // Log performance metrics
    if (responseTime > 1000) {
      performanceLogger.warn('Slow Request Detected', {
        ...logEntry,
        responseTime,
        threshold: 1000,
      });
    }
  }

  // Security event logging
  static logSecurityEvent(event: string, severity: 'low' | 'medium' | 'high' | 'critical', metadata?: Record<string, any>) {
    securityLogger.warn(`Security Event: ${event}`, {
      severity,
      timestamp: new Date().toISOString(),
      metadata,
    });

    // Alert on high severity events
    if (severity === 'high' || severity === 'critical') {
      logger.error(`Security Alert: ${event}`, {
        severity,
        timestamp: new Date().toISOString(),
        metadata,
      });
    }
  }

  // Compliance logging
  static logCompliance(action: string, userId: string, metadata?: Record<string, any>) {
    if (!config.compliance.pciDssMode) return;

    const auditEntry = {
      timestamp: new Date().toISOString(),
      level: 'info',
      message: 'Compliance Event',
      action,
      userId,
      resource: 'api_gateway',
      metadata: {
        ...metadata,
        pci_dss_compliant: true,
        audit_trail: true,
      },
    };

    logger.info(auditEntry.message, auditEntry);
  }

  // API Gateway specific logging
  static logGatewayEvent(event: string, metadata?: Record<string, any>) {
    logger.info(`Gateway Event: ${event}`, {
      timestamp: new Date().toISOString(),
      component: 'api_gateway',
      ...metadata,
    });
  }

  // Rate limit logging
  static logRateLimit(clientId: string, endpoint: string, limit: number, remaining: number) {
    logger.info('Rate Limit Check', {
      clientId,
      endpoint,
      limit,
      remaining,
      timestamp: new Date().toISOString(),
    });
  }

  // Circuit breaker logging
  static logCircuitBreaker(action: string, service: string, state: string, metadata?: Record<string, any>) {
    logger.info(`Circuit Breaker: ${action}`, {
      service,
      state,
      timestamp: new Date().toISOString(),
      ...metadata,
    });
  }

  // WebSocket logging
  static logWebSocketEvent(event: string, clientId: string, metadata?: Record<string, any>) {
    logger.info(`WebSocket Event: ${event}`, {
      clientId,
      timestamp: new Date().toISOString(),
      ...metadata,
    });
  }
}

export default Logger;
