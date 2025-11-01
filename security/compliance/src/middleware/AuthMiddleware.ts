import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'COMPLIANCE_OFFICER' | 'AUDITOR' | 'USER';
  permissions: string[];
  frameworkAccess: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      token?: string;
    }
  }
}

export class AuthMiddleware {
  private static jwtSecret: string;
  private static tokenExpiry: string;

  static initialize(secret: string, expiry: string = '24h') {
    this.jwtSecret = secret;
    this.tokenExpiry = expiry;
  }

  /**
   * Generate JWT token
   */
  static generateToken(user: AuthUser): string {
    if (!this.jwtSecret) {
      throw new Error('JWT secret not initialized');
    }

    return jwt.sign(
      {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        permissions: user.permissions,
        frameworkAccess: user.frameworkAccess
      },
      this.jwtSecret,
      { expiresIn: this.tokenExpiry }
    );
  }

  /**
   * Verify JWT token
   */
  static verifyToken(token: string): AuthUser {
    if (!this.jwtSecret) {
      throw new Error('JWT secret not initialized');
    }

    try {
      const decoded = jwt.verify(token, this.jwtSecret) as any;
      return {
        id: decoded.id,
        email: decoded.email,
        name: decoded.name,
        role: decoded.role,
        permissions: decoded.permissions || [],
        frameworkAccess: decoded.frameworkAccess || []
      };
    } catch (error) {
      throw new Error('Invalid token');
    }
  }

  /**
   * Authentication middleware
   */
  static authenticate(req: Request, res: Response, next: NextFunction) {
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (!token) {
      return res.status(401).json({
        error: 'Authentication required',
        message: 'No token provided'
      });
    }

    try {
      const user = this.verifyToken(token);
      req.user = user;
      req.token = token;
      next();
    } catch (error) {
      return res.status(401).json({
        error: 'Invalid token',
        message: error.message
      });
    }
  }

  /**
   * Role-based authorization middleware
   */
  static authorize(roles: string[]) {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.user) {
        return res.status(401).json({
          error: 'Authentication required'
        });
      }

      if (!roles.includes(req.user.role)) {
        return res.status(403).json({
          error: 'Insufficient permissions',
          message: `Required role: ${roles.join(' or ')}`
        });
      }

      next();
    };
  }

  /**
   * Permission-based authorization middleware
   */
  static requirePermission(permission: string) {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.user) {
        return res.status(401).json({
          error: 'Authentication required'
        });
      }

      if (!req.user.permissions.includes(permission)) {
        return res.status(403).json({
          error: 'Insufficient permissions',
          message: `Required permission: ${permission}`
        });
      }

      next();
    };
  }

  /**
   * Framework access middleware
   */
  static requireFrameworkAccess(framework: string) {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.user) {
        return res.status(401).json({
          error: 'Authentication required'
        });
      }

      if (!req.user.frameworkAccess.includes(framework)) {
        return res.status(403).json({
          error: 'Framework access denied',
          message: `Access to ${framework} framework not granted`
        });
      }

      next();
    };
  }

  /**
   * Admin-only middleware
   */
  static adminOnly(req: Request, res: Response, next: NextFunction) {
    return this.authorize(['ADMIN'])(req, res, next);
  }

  /**
   * Compliance officer middleware
   */
  static complianceOfficer(req: Request, res: Response, next: NextFunction) {
    return this.authorize(['ADMIN', 'COMPLIANCE_OFFICER'])(req, res, next);
  }

  /**
   * Auditor middleware
   */
  static auditor(req: Request, res: Response, next: NextFunction) {
    return this.authorize(['ADMIN', 'COMPLIANCE_OFFICER', 'AUDITOR'])(req, res, next);
  }

  /**
   * Optional authentication (for public endpoints with user context)
   */
  static optionalAuth(req: Request, res: Response, next: NextFunction) {
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (token) {
      try {
        const user = this.verifyToken(token);
        req.user = user;
        req.token = token;
      } catch (error) {
        // Ignore invalid token for optional auth
        console.log('Optional auth failed:', error.message);
      }
    }

    next();
  }

  /**
   * Rate limiting for sensitive operations
   */
  static rateLimitSensitive(limit: number = 10, windowMs: number = 60000) {
    const attempts = new Map<string, { count: number; resetTime: number }>();

    return (req: Request, res: Response, next: NextFunction) => {
      const key = req.user?.id || req.ip || 'anonymous';
      const now = Date.now();
      const windowStart = now - windowMs;

      const userAttempts = attempts.get(key);
      
      if (!userAttempts || userAttempts.resetTime < windowStart) {
        attempts.set(key, { count: 1, resetTime: now + windowMs });
        return next();
      }

      if (userAttempts.count >= limit) {
        return res.status(429).json({
          error: 'Rate limit exceeded',
          message: `Maximum ${limit} requests per ${windowMs / 1000} seconds`,
          retryAfter: Math.ceil((userAttempts.resetTime - now) / 1000)
        });
      }

      userAttempts.count++;
      next();
    };
  }

  /**
   * Generate demo user for testing
   */
  static generateDemoUser(role: 'ADMIN' | 'COMPLIANCE_OFFICER' | 'AUDITOR' | 'USER' = 'USER'): AuthUser {
    const basePermissions = ['read:own_data', 'write:own_data'];
    const rolePermissions = {
      ADMIN: ['*'],
      COMPLIANCE_OFFICER: ['read:compliance', 'write:compliance', 'read:reports', 'execute:workflows'],
      AUDITOR: ['read:compliance', 'read:audit_trail', 'read:reports'],
      USER: basePermissions
    };

    const frameworkAccess = {
      ADMIN: ['PCI_DSS', 'AML', 'SOX', 'MICA'],
      COMPLIANCE_OFFICER: ['PCI_DSS', 'AML', 'SOX', 'MICA'],
      AUDITOR: ['PCI_DSS', 'AML', 'SOX', 'MICA'],
      USER: ['PCI_DSS']
    };

    return {
      id: `demo_${role.toLowerCase()}_${Date.now()}`,
      email: `demo.${role.toLowerCase()}@company.com`,
      name: `Demo ${role.replace('_', ' ')}`,
      role,
      permissions: rolePermissions[role],
      frameworkAccess: frameworkAccess[role]
    };
  }

  /**
   * Extract user context from request
   */
  static getUserContext(req: Request) {
    return {
      userId: req.user?.id,
      sessionId: req.sessionId,
      userRole: req.user?.role,
      userFrameworkAccess: req.user?.frameworkAccess,
      userPermissions: req.user?.permissions,
      ipAddress: req.ip || req.connection.remoteAddress,
      userAgent: req.get('User-Agent'),
      requestId: req.requestId
    };
  }
}
