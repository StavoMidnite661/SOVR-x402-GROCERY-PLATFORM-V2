import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '@/types';
import { Logger } from '@/utils/logger';
import { v4 as uuidv4 } from 'uuid';
import { config } from '@/config';

// Extended Request interface for logging
interface LoggedRequest extends AuthenticatedRequest {
  startTime: number;
  requestId: string;
}

// Response logging middleware
export const requestLogger = (req: Request, res: Response, next: NextFunction) => {
  const loggedReq = req as LoggedRequest;
  
  // Generate or extract request ID
  loggedReq.requestId = req.headers['x-request-id'] as string || uuidv4();
  loggedReq.startTime = Date.now();

  // Extract request information
  const requestInfo = {
    requestId: loggedReq.requestId,
    method: req.method,
    url: req.originalUrl || req.url,
    path: req.path,
    query: req.query,
    params: req.params,
    headers: sanitizeHeaders(req.headers),
    ip: loggedReq.ip || req.connection.remoteAddress,
    userAgent: req.headers['user-agent'],
    contentType: req.headers['content-type'],
    contentLength: req.headers['content-length'],
    referer: req.headers.referer,
  };

  // Log request start
  Logger.info('Request started', {
    ...requestInfo,
    userId: loggedReq.user?.sub,
    sessionId: loggedReq.user?.session_id,
  });

  // Capture response
  const originalSend = res.send;
  const originalJson = res.json;

  let responseBody: any;
  let responseLogged = false;

  const logResponse = (body?: any) => {
    if (responseLogged) return;
    responseLogged = true;

    const responseTime = Date.now() - loggedReq.startTime;
    const responseSize = body ? JSON.stringify(body).length : 0;

    // Determine log level based on status code
    let logLevel = 'info';
    if (res.statusCode >= 500) {
      logLevel = 'error';
    } else if (res.statusCode >= 400) {
      logLevel = 'warn';
    }

    const responseInfo = {
      requestId: loggedReq.requestId,
      method: req.method,
      url: req.originalUrl || req.url,
      statusCode: res.statusCode,
      statusMessage: res.statusMessage,
      responseTime,
      responseSize,
      userId: loggedReq.user?.sub,
      sessionId: loggedReq.user?.session_id,
    };

    // Log response with appropriate level
    switch (logLevel) {
      case 'error':
        Logger.error('Request completed with error', responseInfo);
        break;
      case 'warn':
        Logger.warn('Request completed with warning', responseInfo);
        break;
      default:
        Logger.info('Request completed', responseInfo);
    }

    // Log performance metrics for slow requests
    if (responseTime > 5000) {
      Logger.warn('Slow request detected', {
        ...responseInfo,
        threshold: 5000,
        slow: true,
      });
    }

    // Log compliance events for sensitive operations
    if (isSensitiveOperation(req.path, req.method)) {
      Logger.logCompliance('SENSITIVE_OPERATION_ACCESS', loggedReq.user?.sub || 'anonymous', {
        ...responseInfo,
        operation: `${req.method} ${req.path}`,
        isSensitive: true,
      });
    }
  };

  // Override res.send to capture response
  res.send = function(body: any) {
    responseBody = body;
    logResponse(body);
    return originalSend.call(this, body);
  };

  // Override res.json to capture response
  res.json = function(body: any) {
    responseBody = body;
    logResponse(body);
    return originalJson.call(this, body);
  };

  // Handle response end
  res.on('finish', () => {
    if (!responseLogged) {
      logResponse();
    }
  });

  // Handle response error
  res.on('error', (error: Error) => {
    Logger.error('Response error', error, {
      requestId: loggedReq.requestId,
      method: req.method,
      url: req.originalUrl || req.url,
    });
  });

  next();
};

// Security event logging middleware
export const securityLogger = (req: Request, res: Response, next: NextFunction) => {
  const loggedReq = req as LoggedRequest;
  const user = loggedReq.user;

  // Log suspicious requests
  const suspiciousIndicators = detectSuspiciousActivity(req);
  
  if (suspiciousIndicators.length > 0) {
    Logger.logSecurityEvent('Suspicious Activity Detected', 'high', {
      requestId: loggedReq.requestId,
      method: req.method,
      url: req.originalUrl || req.url,
      ip: loggedReq.ip,
      userAgent: req.headers['user-agent'],
      userId: user?.sub,
      indicators: suspiciousIndicators,
      severity: suspiciousIndicators.length > 2 ? 'high' : 'medium',
    });
  }

  // Log potential injection attempts
  if (detectInjectionAttempt(req)) {
    Logger.logSecurityEvent('Potential Injection Attempt', 'high', {
      requestId: loggedReq.requestId,
      method: req.method,
      url: req.originalUrl || req.url,
      ip: loggedReq.ip,
      userAgent: req.headers['user-agent'],
      userId: user?.sub,
      blocked: false, // Let it through but log it
    });
  }

  // Log brute force attempts
  if (detectBruteForceAttempt(req)) {
    Logger.logSecurityEvent('Potential Brute Force Attempt', 'high', {
      requestId: loggedReq.requestId,
      method: req.method,
      url: req.originalUrl || req.url,
      ip: loggedReq.ip,
      userAgent: req.headers['user-agent'],
      userId: user?.sub,
    });
  }

  // Log unauthorized access attempts
  if (req.path.startsWith('/admin') && !user?.roles.includes('admin')) {
    Logger.logSecurityEvent('Unauthorized Admin Access Attempt', 'medium', {
      requestId: loggedReq.requestId,
      method: req.method,
      url: req.originalUrl || req.url,
      ip: loggedReq.ip,
      userAgent: req.headers['user-agent'],
      userId: user?.sub,
      userRoles: user?.roles,
    });
  }

  next();
};

// Performance monitoring middleware
export const performanceLogger = (req: Request, res: Response, next: NextFunction) => {
  const loggedReq = req as LoggedRequest;
  const startTime = process.hrtime.bigint();

  res.on('finish', () => {
    const endTime = process.hrtime.bigint();
    const duration = Number(endTime - startTime) / 1000000; // Convert to milliseconds

    // Log performance metrics
    Logger.info('Performance metric', {
      requestId: loggedReq.requestId,
      method: req.method,
      url: req.originalUrl || req.url,
      statusCode: res.statusCode,
      responseTime: duration,
      userId: loggedReq.user?.sub,
      endpoint: req.route?.path || req.path,
    });

    // Track slow queries
    if (duration > 2000) {
      Logger.warn('Slow request detected', {
        requestId: loggedReq.requestId,
        duration,
        threshold: 2000,
        method: req.method,
        url: req.originalUrl || req.url,
      });
    }
  });

  next();
};

// Audit trail middleware for compliance
export const auditLogger = (req: Request, res: Response, next: NextFunction) => {
  const loggedReq = req as LoggedRequest;
  const user = loggedReq.user;

  // Only log for authenticated requests and sensitive operations
  if (user && isAuditRequired(req.path, req.method)) {
    const auditData = {
      userId: user.sub,
      action: `${req.method} ${req.path}`,
      resource: extractResourceFromPath(req.path),
      resourceId: req.params.id || req.params.walletId || null,
      method: req.method,
      url: req.originalUrl || req.url,
      ip: loggedReq.ip,
      userAgent: req.headers['user-agent'],
      sessionId: user.session_id,
      userRoles: user.roles,
      requestId: loggedReq.requestId,
      timestamp: new Date().toISOString(),
    };

    Logger.logCompliance('API_ACCESS', user.sub, auditData);
  }

  next();
};

// Helper functions
function sanitizeHeaders(headers: any): any {
  const sanitized = { ...headers };
  
  // Remove sensitive headers
  const sensitiveHeaders = ['authorization', 'cookie', 'x-api-key'];
  sensitiveHeaders.forEach(header => {
    if (sanitized[header]) {
      sanitized[header] = '[REDACTED]';
    }
  });

  return sanitized;
}

function detectSuspiciousActivity(req: Request): string[] {
  const indicators: string[] = [];
  const url = req.originalUrl || req.url;
  const userAgent = req.headers['user-agent'] || '';

  // Check for common attack patterns in URL
  const suspiciousPatterns = [
    /(\.\.\/)|(\.\.\\)/, // Path traversal
    /(<script|javascript:|vbscript:)/i, // XSS
    /union.*select/i, // SQL injection
    /exec\(/i, // Command injection
    /\$_\[|system\(/i, // PHP injection
    /\[.*\]/i, // Array injection
  ];

  suspiciousPatterns.forEach((pattern, index) => {
    if (pattern.test(url)) {
      indicators.push(`Suspicious pattern ${index + 1}`);
    }
  });

  // Check for missing user agent
  if (!userAgent || userAgent.length < 10) {
    indicators.push('Missing or invalid user agent');
  }

  // Check for automation indicators
  if (/bot|crawler|spider/i.test(userAgent) && !req.path.includes('/health')) {
    indicators.push('Automated client detected');
  }

  return indicators;
}

function detectInjectionAttempt(req: Request): boolean {
  const url = req.originalUrl || req.url;
  const injectionPatterns = [
    /(\bor\b|\band\b).*(\b1\b.*=\b1\b|\btrue\b.*=\btrue\b)/i, // SQL boolean injection
    /'.*--|--.*'/, // SQL comment injection
    /(\$\{)|(\$\()/, // Command injection
    /<iframe|<object|<embed/i, // XSS
    /javascript:|vbscript:|onload=|onerror=/i, // Event injection
  ];

  return injectionPatterns.some(pattern => pattern.test(url));
}

function detectBruteForceAttempt(req: Request): boolean {
  // Check for multiple failed login attempts in short time
  // This would typically involve checking a cache or database
  // For now, we'll just check the path pattern
  return req.path.includes('/auth/login') && req.method === 'POST';
}

function isSensitiveOperation(path: string, method: string): boolean {
  const sensitivePaths = [
    /^\/auth\/login/,
    /^\/auth\/logout/,
    /^\/auth\/refresh/,
    /^\/wallets\/.*\/(deposit|withdraw)/,
    /^\/transactions\/.*\/(cancel|reverse)/,
    /^\/admin\//,
    /^\/api\/.*\/admin\//,
  ];

  const sensitiveMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];

  return sensitivePaths.some(pattern => pattern.test(path)) && 
         sensitiveMethods.includes(method.toUpperCase());
}

function isAuditRequired(path: string, method: string): boolean {
  const auditPaths = [
    /^\/auth\//,
    /^\/wallets\//,
    /^\/transactions\//,
    /^\/admin\//,
    /^\/compliance\//,
  ];

  const auditMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];

  return auditPaths.some(pattern => pattern.test(path)) && 
         auditMethods.includes(method.toUpperCase());
}

function extractResourceFromPath(path: string): string {
  // Extract resource name from path
  const parts = path.split('/').filter(part => part && !part.startsWith(':'));
  return parts.length > 1 ? parts[1] : parts[0] || 'unknown';
}

export default {
  requestLogger,
  securityLogger,
  performanceLogger,
  auditLogger,
};
