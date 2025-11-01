import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { db } from '../database/connection';
import { logger } from '../database/logger';
import { UnauthorizedError, ForbiddenError } from './error-handler';

/**
 * Authentication middleware
 */
export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Authorization header required');
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    // Verify JWT token
    const decoded = jwt.verify(token, config.jwt.secret) as any;
    
    // Check if user still exists and is active
    const userQuery = `
      SELECT id, email, status, first_name, last_name, kyc_status, aml_status, risk_level
      FROM users 
      WHERE id = $1 AND status = 'ACTIVE'
    `;
    
    const result = await db.query(userQuery, [decoded.userId]);
    
    if (result.rows.length === 0) {
      throw new UnauthorizedError('User not found or inactive');
    }

    const user = result.rows[0];
    
    // Add user info to request object
    (req as any).user = {
      id: user.id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      kycStatus: user.kyc_status,
      amlStatus: user.aml_status,
      riskLevel: user.risk_level
    };

    // Add correlation ID if not present
    req.correlationId = req.correlationId || generateCorrelationId();

    logger.debug('Authentication successful', {
      userId: user.id,
      email: user.email,
      correlationId: req.correlationId
    });

    next();
  } catch (error) {
    logger.authenticationAttempt(false, undefined, {
      error: error instanceof Error ? error.message : 'Unknown error',
      url: req.url,
      method: req.method,
      userAgent: req.get('User-Agent'),
      ip: req.ip
    });

    if (error instanceof jwt.JsonWebTokenError) {
      throw new UnauthorizedError('Invalid token');
    } else if (error instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Token expired');
    } else {
      throw error;
    }
  }
}

/**
 * Optional authentication middleware
 * Allows requests without authentication but populates user if token is valid
 */
export async function optionalAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    
    if (authHeader && authHeader.startsWith('Bearer ')) {
      await authMiddleware(req, res, next);
    } else {
      next();
    }
  } catch (error) {
    // For optional auth, just continue without user info
    next();
  }
}

/**
 * Role-based authorization middleware
 */
export function requireRole(roles: string | string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as any).user;
    
    if (!user) {
      throw new UnauthorizedError('Authentication required');
    }

    const requiredRoles = Array.isArray(roles) ? roles : [roles];
    
    if (!requiredRoles.includes(user.role)) {
      logger.securityEvent('insufficient_permissions', user.id, {
        requiredRoles,
        userRole: user.role,
        url: req.url
      });
      
      throw new ForbiddenError('Insufficient permissions');
    }

    next();
  };
}

/**
 * KYC verification required middleware
 */
export function requireKYC(
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const user = (req as any).user;
  
  if (!user) {
    throw new UnauthorizedError('Authentication required');
  }

  if (user.kycStatus !== 'VERIFIED') {
    logger.complianceCheck(user.id, 'kyc_required', {
      url: req.url,
      currentStatus: user.kycStatus
    });
    
    throw new ForbiddenError('KYC verification required');
  }

  next();
};

/**
 * AML clearance required middleware
 */
export function requireAML(
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const user = (req as any).user;
  
  if (!user) {
    throw new UnauthorizedError('Authentication required');
  }

  if (user.amlStatus === 'BLOCKED' || user.amlStatus === 'FLAGGED') {
    logger.complianceCheck(user.id, 'aml_blocked', {
      url: req.url,
      status: user.amlStatus
    });
    
    throw new ForbiddenError('AML clearance required');
  }

  next();
};

/**
 * Risk level check middleware
 */
export function requireRiskLevel(maxRiskLevel: string) {
  const riskLevels = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
  const maxRiskIndex = riskLevels.indexOf(maxRiskLevel);
  
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as any).user;
    
    if (!user) {
      throw new UnauthorizedError('Authentication required');
    }

    const userRiskIndex = riskLevels.indexOf(user.riskLevel);
    
    if (userRiskIndex > maxRiskIndex) {
      logger.complianceCheck(user.id, 'risk_level_too_high', {
        url: req.url,
        userRiskLevel: user.riskLevel,
        maxRiskLevel,
        requiredRiskLevel: maxRiskLevel
      });
      
      throw new ForbiddenError('Risk level too high for this operation');
    }

    next();
  };
}

/**
 * Generate correlation ID for request tracing
 */
function generateCorrelationId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Add correlation ID middleware
 */
export function correlationIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  req.correlationId = req.correlationId || generateCorrelationId();
  
  // Add correlation ID to response headers
  res.setHeader('X-Correlation-ID', req.correlationId);
  
  next();
}

/**
 * Rate limiting by user
 */
export function userRateLimit(maxRequests: number, windowMs: number) {
  const userRequests = new Map<string, { count: number; resetTime: number }>();
  
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as any).user;
    
    if (!user) {
      return next(); // Skip rate limiting for unauthenticated requests
    }

    const now = Date.now();
    const userRequestData = userRequests.get(user.id);
    
    if (!userRequestData || now > userRequestData.resetTime) {
      userRequests.set(user.id, {
        count: 1,
        resetTime: now + windowMs
      });
      return next();
    }
    
    if (userRequestData.count >= maxRequests) {
      logger.securityEvent('rate_limit_exceeded', user.id, {
        url: req.url,
        method: req.method,
        count: userRequestData.count,
        limit: maxRequests
      });
      
      throw new Error('Rate limit exceeded');
    }
    
    userRequestData.count++;
    next();
  };
}
