import { Request, Response, NextFunction } from 'express';
import { logger } from '../database/logger';
import { v4 as uuidv4 } from 'uuid';

/**
 * Request logging middleware
 */
export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const startTime = Date.now();
  const requestId = generateRequestId();
  
  // Add correlation ID for request tracing
  req.correlationId = requestId;
  
  // Log request start
  logger.debug('Request started', {
    requestId,
    method: req.method,
    url: req.url,
    path: req.path,
    query: sanitizeQuery(req.query),
    userAgent: req.get('User-Agent'),
    ip: req.ip,
    contentLength: req.get('Content-Length'),
    contentType: req.get('Content-Type'),
    origin: req.get('Origin'),
    referer: req.get('Referer')
  });

  // Capture response
  const originalSend = res.send;
  const originalJson = res.json;
  
  let responseBody: any;
  
  res.send = function(body: any) {
    responseBody = body;
    return originalSend.call(this, body);
  };
  
  res.json = function(obj: any) {
    responseBody = obj;
    return originalJson.call(this, obj);
  };
  
  // Log response when finished
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    
    // Determine log level based on status code
    const logLevel = getLogLevel(res.statusCode);
    
    // Log the response
    logger[logLevel]('Request completed', {
      requestId,
      method: req.method,
      url: req.url,
      path: req.path,
      statusCode: res.statusCode,
      statusMessage: res.statusMessage,
      duration: `${duration}ms`,
      contentLength: res.get('Content-Length'),
      userAgent: req.get('User-Agent'),
      ip: req.ip,
      responseSize: responseBody ? JSON.stringify(responseBody).length : 0
    });
    
    // Log slow requests
    if (duration > 1000) {
      logger.warn('Slow request detected', {
        requestId,
        method: req.method,
        url: req.url,
        duration: `${duration}ms`,
        threshold: '1000ms'
      });
    }
    
    // Log errors with additional context
    if (res.statusCode >= 400) {
      logger.warn('Request error', {
        requestId,
        method: req.method,
        url: req.url,
        statusCode: res.statusCode,
        errorResponse: responseBody,
        userAgent: req.get('User-Agent'),
        ip: req.ip
      });
    }
  });
  
  next();
}

/**
 * Security logging middleware
 */
export function securityLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // Log suspicious requests
  const suspiciousPatterns = [
    /\.\./, // Directory traversal
    /<script/i, // XSS attempts
    /union.*select/i, // SQL injection
    /javascript:/i, // JavaScript protocol
    /on\w+\s*=/i, // Event handlers
    /\.env/i, // Environment file access attempts
    /\.git/i, // Git directory access
    /wp-admin/i, // WordPress admin access
    /admin/i, // Admin path access
    /phpmyadmin/i, // PHP admin access
    /cgi-bin/i // CGI bin access
  ];
  
  const url = req.url.toLowerCase();
  const userAgent = (req.get('User-Agent') || '').toLowerCase();
  const referer = (req.get('Referer') || '').toLowerCase();
  
  const isSuspicious = suspiciousPatterns.some(pattern => 
    pattern.test(url) || 
    pattern.test(userAgent) || 
    pattern.test(referer)
  );
  
  if (isSuspicious) {
    logger.securityEvent('suspicious_request', (req as any).user?.id, {
      requestId: req.correlationId,
      method: req.method,
      url: req.url,
      userAgent: req.get('User-Agent'),
      ip: req.ip,
      referer: req.get('Referer'),
      origin: req.get('Origin')
    });
  }
  
  // Log authentication attempts
  if (req.path.includes('/auth') || req.path.includes('/login')) {
    const result = res.statusCode < 400 ? 'success' : 'failure';
    
    logger.authenticationAttempt(result === 'success', (req as any).user?.id, {
      requestId: req.correlationId,
      method: req.method,
      url: req.url,
      userAgent: req.get('User-Agent'),
      ip: req.ip
    });
  }
  
  next();
}

/**
 * Business logic logger middleware
 */
export function businessLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // Add business context to request object
  (req as any).businessContext = {
    operation: extractOperation(req.path),
    resource: extractResource(req.path),
    action: req.method.toLowerCase(),
    timestamp: new Date(),
    userId: (req as any).user?.id,
    correlationId: req.correlationId
  };
  
  next();
}

/**
 * Performance logging middleware
 */
export function performanceLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const startTime = process.hrtime.bigint();
  
  res.on('finish', () => {
    const endTime = process.hrtime.bigint();
    const duration = Number(endTime - startTime) / 1000000; // Convert to milliseconds
    
    // Log performance metrics
    logger.debug('Performance metrics', {
      requestId: req.correlationId,
      method: req.method,
      url: req.url,
      duration: `${duration.toFixed(2)}ms`,
      statusCode: res.statusCode,
      memoryUsage: process.memoryUsage(),
      cpuUsage: process.cpuUsage()
    });
    
    // Alert on slow queries
    if (duration > 5000) {
      logger.error('Very slow request detected', {
        requestId: req.correlationId,
        method: req.method,
        url: req.url,
        duration: `${duration.toFixed(2)}ms`,
        threshold: '5000ms'
      });
    }
  });
  
  next();
}

/**
 * GDPR compliance logger middleware
 */
export function gdprLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // Log data access requests
  const dataAccessPaths = [
    '/users',
    '/accounts',
    '/transactions',
    '/wallets'
  ];
  
  if (dataAccessPaths.some(path => req.path.startsWith(path))) {
    logger.info('Data access logged for GDPR compliance', {
      requestId: req.correlationId,
      userId: (req as any).user?.id,
      method: req.method,
      url: req.url,
      resource: extractResource(req.path),
      timestamp: new Date(),
      purpose: 'Legitimate business purpose',
      legalBasis: 'Contract performance and legal obligations'
    });
  }
  
  next();
}

/**
 * Get log level based on HTTP status code
 */
function getLogLevel(statusCode: number): 'error' | 'warn' | 'info' | 'debug' {
  if (statusCode >= 500) {
    return 'error';
  } else if (statusCode >= 400) {
    return 'warn';
  } else if (statusCode >= 300) {
    return 'info';
  } else {
    return 'debug';
  }
}

/**
 * Generate unique request ID
 */
function generateRequestId(): string {
  return uuidv4();
}

/**
 * Extract operation from URL path
 */
function extractOperation(path: string): string {
  const operations: Record<string, string> = {
    '/users': 'user_read',
    '/accounts': 'account_read',
    '/transactions': 'transaction_read',
    '/wallets': 'wallet_read',
    '/compliance': 'compliance_check'
  };
  
  for (const [pattern, operation] of Object.entries(operations)) {
    if (path.startsWith(pattern)) {
      return operation;
    }
  }
  
  return 'unknown_operation';
}

/**
 * Extract resource from URL path
 */
function extractResource(path: string): string {
  const parts = path.split('/').filter(part => part);
  return parts[0] || 'unknown';
}

/**
 * Sanitize query parameters for logging
 */
function sanitizeQuery(query: any): any {
  if (!query || typeof query !== 'object') {
    return query;
  }
  
  const sanitized: any = {};
  const sensitiveFields = ['password', 'token', 'secret', 'key', 'auth'];
  
  for (const [key, value] of Object.entries(query)) {
    if (sensitiveFields.some(field => key.toLowerCase().includes(field))) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = value;
    }
  }
  
  return sanitized;
}

/**
 * Health check logger middleware
 */
export function healthLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.path === '/health' || req.path === '/health/ready' || req.path === '/health/live') {
    logger.debug('Health check request', {
      requestId: req.correlationId,
      method: req.method,
      url: req.url,
      userAgent: req.get('User-Agent'),
      ip: req.ip
    });
  }
  
  next();
}
