import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { auditService } from '../utils/audit';
import { ViolationSeverity } from '../types';

/**
 * Authentication middleware
 */
export const authenticate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    
    if (!token) {
      await auditService.logSecurityEvent(
        'Authentication Failed',
        'medium',
        {
          reason: 'No token provided',
          path: req.path,
          method: req.method,
          ip: req.ip
        },
        undefined,
        req.ip,
        req.headers['user-agent'] as string
      );
      
      return res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication token required',
          timestamp: new Date()
        }
      });
    }
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'default-secret') as any;
    
    // Add user info to request
    req.user = {
      id: decoded.userId,
      email: decoded.email,
      role: decoded.role
    };
    
    next();
    
  } catch (error) {
    await auditService.logSecurityEvent(
      'Authentication Failed',
      'medium',
      {
        reason: 'Invalid token',
        error: error instanceof Error ? error.message : 'Unknown error',
        path: req.path,
        method: req.method,
        ip: req.ip
      },
      undefined,
      req.ip,
      req.headers['user-agent'] as string
    );
    
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Invalid or expired token',
        timestamp: new Date()
      }
    });
  }
};

/**
 * Authorization middleware based on roles
 */
export const authorize = (roles: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required',
          timestamp: new Date()
        }
      });
    }
    
    if (!roles.includes(req.user.role)) {
      auditService.logSecurityEvent(
        'Authorization Failed',
        'medium',
        {
          reason: 'Insufficient permissions',
          userId: req.user.id,
          userRole: req.user.role,
          requiredRoles: roles,
          path: req.path,
          method: req.method,
          ip: req.ip
        },
        req.user.id,
        req.ip,
        req.headers['user-agent'] as string
      );
      
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Insufficient permissions',
          timestamp: new Date()
        }
      });
    }
    
    next();
  };
};

/**
 * Request ID middleware for tracking
 */
export const requestId = (req: Request, res: Response, next: NextFunction) => {
  const requestId = req.headers['x-request-id'] as string || uuidv4();
  
  req.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);
  
  next();
};

/**
 * Compliance requirement middleware
 */
export const requireCompliance = (complianceTypes: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required',
          timestamp: new Date()
        }
      });
    }
    
    // Check if user has required compliance training or certifications
    // This would typically check a user permissions table
    const hasCompliance = true; // Placeholder
    
    if (!hasCompliance) {
      auditService.logComplianceEvent(
        'Compliance Requirement Failed',
        req.user.id,
        'compliance' as any,
        {
          reason: 'Missing compliance training',
          requiredCompliance: complianceTypes,
          userId: req.user.id,
          path: req.path,
          method: req.method
        },
        ViolationSeverity.MEDIUM
      );
      
      return res.status(403).json({
        success: false,
        error: {
          code: 'COMPLIANCE_REQUIRED',
          message: 'Compliance training required for this operation',
          requiredCompliance: complianceTypes,
          timestamp: new Date()
        }
      });
    }
    
    next();
  };
};

/**
 * API key validation middleware for third-party integrations
 */
export const validateApiKey = (req: Request, res: Response, next: NextFunction) => {
  const apiKey = req.headers['x-api-key'] as string;
  
  if (!apiKey) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'API_KEY_REQUIRED',
        message: 'API key required',
        timestamp: new Date()
      }
    });
  }
  
  // Validate API key against allowed keys
  const allowedApiKeys = (process.env.ALLOWED_API_KEYS || '').split(',');
  
  if (!allowedApiKeys.includes(apiKey)) {
    auditService.logSecurityEvent(
      'Invalid API Key',
      'medium',
      {
        providedKey: apiKey.substring(0, 8) + '...',
        path: req.path,
        method: req.method,
        ip: req.ip
      },
      undefined,
      req.ip,
      req.headers['user-agent'] as string
    );
    
    return res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_API_KEY',
        message: 'Invalid API key',
        timestamp: new Date()
      }
    });
  }
  
  next();
};

/**
 * Rate limiting for sensitive operations
 */
export const sensitiveOperationLimit = (maxRequests: number, windowMs: number) => {
  const requests = new Map<string, { count: number; resetTime: number }>();
  
  return (req: Request, res: Response, next: NextFunction) => {
    const identifier = req.user?.id || req.ip;
    const now = Date.now();
    
    let record = requests.get(identifier);
    
    if (!record || now > record.resetTime) {
      record = { count: 1, resetTime: now + windowMs };
    } else {
      record.count++;
    }
    
    requests.set(identifier, record);
    
    if (record.count > maxRequests) {
      auditService.logSecurityEvent(
        'Rate Limit Exceeded',
        'medium',
        {
          userId: req.user?.id,
          count: record.count,
          maxRequests,
          windowMs,
          path: req.path,
          method: req.method,
          ip: req.ip
        },
        req.user?.id,
        req.ip,
        req.headers['user-agent'] as string
      );
      
      return res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests',
          retryAfter: Math.ceil((record.resetTime - now) / 1000),
          timestamp: new Date()
        }
      });
    }
    
    next();
  };
};

/**
 * Data classification middleware
 */
export const classifyData = (classification: 'public' | 'internal' | 'confidential' | 'restricted') => {
  return (req: Request, res: Response, next: NextFunction) => {
    req.dataClassification = classification;
    
    // Set appropriate headers based on classification
    switch (classification) {
      case 'restricted':
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Pragma', 'no-cache');
        break;
      case 'confidential':
        res.setHeader('Cache-Control', 'private, max-age=3600');
        break;
      case 'internal':
        res.setHeader('Cache-Control', 'private, max-age=86400');
        break;
      case 'public':
        res.setHeader('Cache-Control', 'public, max-age=86400');
        break;
    }
    
    next();
  };
};

/**
 * HIPAA/PHI compliance middleware
 */
export const protectPHI = (req: Request, res: Response, next: NextFunction) => {
  // Enable PHI protection headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  
  // Log PHI access
  if (req.user) {
    auditService.logDataAccess(
      req.user.id,
      'read',
      'phi',
      req.params.id,
      {
        reason: req.headers['x-access-reason'] || 'not_specified',
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        path: req.path,
        method: req.method
      },
      req.ip,
      req.headers['user-agent'] as string
    ).catch(console.error);
  }
  
  next();
};

// Extend Request interface to include custom properties
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        role: string;
      };
      requestId?: string;
      dataClassification?: 'public' | 'internal' | 'confidential' | 'restricted';
    }
  }
}
