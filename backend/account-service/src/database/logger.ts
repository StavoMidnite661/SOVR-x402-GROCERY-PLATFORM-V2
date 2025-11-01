import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { config } from '../config';

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.prettyPrint()
);

const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message, service, ...meta }) => {
    const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
    return `${timestamp} [${service}] ${level}: ${message} ${metaStr}`;
  })
);

// Create winston logger instance
const logger = winston.createLogger({
  level: config.logging.level,
  defaultMeta: { service: config.logging.serviceName },
  format: logFormat,
  transports: [
    // Console transport for development
    new winston.transports.Console({
      format: consoleFormat,
      handleExceptions: true,
      handleRejections: true
    }),

    // Error log transport
    new DailyRotateFile({
      filename: 'logs/error-%DATE%.log',
      datePattern: config.logging.datePattern,
      zippedArchive: true,
      maxSize: config.logging.maxSize,
      maxFiles: config.logging.maxFiles,
      level: 'error',
      format: logFormat
    }),

    // Combined log transport
    new DailyRotateFile({
      filename: 'logs/combined-%DATE%.log',
      datePattern: config.logging.datePattern,
      zippedArchive: true,
      maxSize: config.logging.maxSize,
      maxFiles: config.logging.maxFiles,
      format: logFormat
    })
  ],
  exitOnError: false
});

// Add custom log methods for structured logging
export interface LogMetadata {
  userId?: string;
  accountId?: string;
  walletId?: string;
  correlationId?: string;
  requestId?: string;
  [key: string]: any;
}

class StructuredLogger {
  info(message: string, meta?: LogMetadata) {
    logger.info(message, meta);
  }

  error(message: string, meta?: LogMetadata & { error?: Error; stack?: string }) {
    if (meta?.error) {
      logger.error(message, {
        ...meta,
        error: meta.error.message,
        stack: meta.error.stack
      });
    } else {
      logger.error(message, meta);
    }
  }

  warn(message: string, meta?: LogMetadata) {
    logger.warn(message, meta);
  }

  debug(message: string, meta?: LogMetadata) {
    logger.debug(message, meta);
  }

  // Blockchain-specific logging methods
  blockchainSync(chain: string, address: string, blockNumber: number, meta?: LogMetadata) {
    logger.info(`Blockchain sync: ${chain}`, {
      ...meta,
      blockchain: {
        chain,
        address,
        blockNumber
      }
    });
  }

  transactionProcessed(txHash: string, status: string, meta?: LogMetadata) {
    logger.info('Transaction processed', {
      ...meta,
      transaction: {
        hash: txHash,
        status
      }
    });
  }

  balanceUpdate(walletId: string, oldBalance: string, newBalance: string, meta?: LogMetadata) {
    logger.info('Balance updated', {
      ...meta,
      balance: {
        walletId,
        oldBalance,
        newBalance
      }
    });
  }

  complianceCheck(userId: string, status: string, meta?: LogMetadata) {
    logger.info('Compliance check', {
      ...meta,
      compliance: {
        userId,
        status
      }
    });
  }

  // Security-specific logging
  securityEvent(event: string, userId?: string, meta?: LogMetadata) {
    logger.warn(`Security event: ${event}`, {
      ...meta,
      security: {
        event,
        userId
      }
    });
  }

  authenticationAttempt(success: boolean, userId?: string, meta?: LogMetadata) {
    if (success) {
      logger.info('Authentication successful', { ...meta, authentication: { success: true, userId } });
    } else {
      logger.warn('Authentication failed', { ...meta, authentication: { success: false, userId } });
    }
  }
}

export const logger = new StructuredLogger();

// Performance monitoring utilities
export const performanceLogger = {
  startTimer(label: string) {
    const start = Date.now();
    return {
      end: (meta?: LogMetadata) => {
        const duration = Date.now() - start;
        logger.debug(`Performance: ${label}`, {
          ...meta,
          performance: {
            label,
            duration: `${duration}ms`
          }
        });
        return duration;
      }
    };
  },

  measureAsync<T>(label: string, fn: () => Promise<T>, meta?: LogMetadata): Promise<T> {
    return performanceLogger.startTimer(label).end, performanceLogger; // TypeScript issue workaround
  }
};

// Request tracing utilities
export const traceLogger = {
  traceRequest(req: any, res: any, startTime: number) {
    const duration = Date.now() - startTime;
    const logLevel = res.statusCode >= 400 ? 'error' : 'info';
    
    logger[logLevel](`HTTP ${req.method} ${req.url}`, {
      request: {
        method: req.method,
        url: req.url,
        userAgent: req.get('User-Agent'),
        ip: req.ip,
        contentLength: req.get('Content-Length')
      },
      response: {
        statusCode: res.statusCode,
        contentLength: res.get('Content-Length'),
        duration: `${duration}ms`
      },
      correlationId: req.correlationId
    });
  }
};

export { winston };
