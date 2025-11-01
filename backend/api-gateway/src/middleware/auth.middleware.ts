import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest, JWTPayload } from '@/types';
import { JWTService } from '@/services/jwt.service';
import { Logger } from '@/utils/logger';
import { config } from '@/config';
import { v4 as uuidv4 } from 'uuid';

export interface AuthenticationOptions {
  required?: boolean;
  tokenType?: 'access' | 'refresh' | 'api_key' | 'any';
  allowExpired?: boolean;
  issuer?: string;
  audience?: string;
}

export const authenticate = (options: AuthenticationOptions = {}) => {
  const {
    required = true,
    tokenType = 'access',
    allowExpired = false,
    issuer = config.jwt.issuer,
    audience = config.jwt.audience,
  } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      const apiKey = req.headers['x-api-key'] as string;
      const requestId = req.headers['x-request-id'] as string || uuidv4();

      // Attach request ID to request for tracing
      (req as AuthenticatedRequest).requestId = requestId;

      // Check for API key
      if (apiKey) {
        try {
          const payload = JWTService.verifyApiKey(apiKey);
          (req as AuthenticatedRequest).user = payload;
          (req as AuthenticatedRequest).apiKey = apiKey;

          Logger.logCompliance('API_KEY_AUTHENTICATION', payload.sub, {
            requestId,
            tokenType: 'api_key',
            permissions: payload.permissions,
          });

          return next();
        } catch (error) {
          Logger.logSecurityEvent('Invalid API Key', 'medium', {
            requestId,
            apiKey: apiKey.substring(0, 8) + '...',
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }

      // Extract JWT token
      const token = JWTService.extractTokenFromHeader(authHeader);
      if (!token) {
        if (!required) {
          return next();
        }

        Logger.logSecurityEvent('Missing Authentication Token', 'medium', {
          requestId,
          endpoint: req.path,
          method: req.method,
          ip: req.ip,
        });

        return res.status(401).json({
          status: {
            code: 401,
            message: 'Authentication required',
            success: false,
          },
          error: {
            code: 'AUTHENTICATION_REQUIRED',
            message: 'Authorization header with Bearer token or X-API-Key header is required',
            details: {
              requestId,
            },
          },
          metadata: {
            requestId,
            timestamp: new Date().toISOString(),
            version: config.api.defaultVersion,
          },
        });
      }

      // Verify and decode token
      let payload: JWTPayload;

      try {
        if (tokenType === 'api_key') {
          payload = JWTService.verifyApiKey(token);
        } else {
          payload = JWTService.verifyAccessToken(token);
        }

        // Additional token type validation
        if (tokenType !== 'any' && payload.token_type !== tokenType) {
          throw new Error(`Invalid token type: expected ${tokenType}, got ${payload.token_type}`);
        }

        // Validate issuer and audience
        if (payload.iss !== issuer) {
          throw new Error(`Invalid token issuer: expected ${issuer}, got ${payload.iss}`);
        }

        if (payload.aud !== audience) {
          throw new Error(`Invalid token audience: expected ${audience}, got ${payload.aud}`);
        }

      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Token verification failed';
        
        Logger.logSecurityEvent('Token Verification Failed', 'high', {
          requestId,
          endpoint: req.path,
          method: req.method,
          ip: req.ip,
          userAgent: req.headers['user-agent'],
          tokenType: tokenType,
          error: errorMessage,
        });

        return res.status(401).json({
          status: {
            code: 401,
            message: 'Invalid or expired token',
            success: false,
          },
          error: {
            code: 'INVALID_TOKEN',
            message: errorMessage,
            details: {
              requestId,
            },
          },
          metadata: {
            requestId,
            timestamp: new Date().toISOString(),
            version: config.api.defaultVersion,
          },
        });
      }

      // Check token expiration
      if (JWTService.isTokenExpired(token) && !allowExpired) {
        Logger.logSecurityEvent('Expired Token Used', 'medium', {
          requestId,
          userId: payload.sub,
          endpoint: req.path,
          tokenExpiry: JWTService.getTokenExpiration(token),
        });

        return res.status(401).json({
          status: {
            code: 401,
            message: 'Token expired',
            success: false,
          },
          error: {
            code: 'TOKEN_EXPIRED',
            message: 'The provided token has expired',
            details: {
              requestId,
              expiredAt: JWTService.getTokenExpiration(token),
            },
          },
          metadata: {
            requestId,
            timestamp: new Date().toISOString(),
            version: config.api.defaultVersion,
          },
        });
      }

      // Attach user to request
      (req as AuthenticatedRequest).user = payload;

      // Log successful authentication
      Logger.logCompliance('JWT_AUTHENTICATION', payload.sub, {
        requestId,
        tokenType: payload.token_type,
        roles: payload.roles,
        kycLevel: payload.kyc_level,
        riskLevel: payload.risk_level,
        mfaVerified: payload.mfa_verified,
      });

      next();
    } catch (error) {
      Logger.error('Authentication middleware error', error as Error, {
        endpoint: req.path,
        method: req.method,
      });

      return res.status(500).json({
        status: {
          code: 500,
          message: 'Authentication service error',
          success: false,
        },
        error: {
          code: 'AUTH_SERVICE_ERROR',
          message: 'An error occurred during authentication',
          details: {
            requestId: (req as AuthenticatedRequest).requestId,
          },
        },
        metadata: {
          requestId: (req as AuthenticatedRequest).requestId || uuidv4(),
          timestamp: new Date().toISOString(),
          version: config.api.defaultVersion,
        },
      });
    }
  };
};

// Middleware to check if user is authenticated (optional authentication)
export const optionalAuth = authenticate({ required: false });

// Middleware to require API key specifically
export const requireApiKey = authenticate({ tokenType: 'api_key' });

// Middleware to require access token
export const requireAccessToken = authenticate({ tokenType: 'access' });

// Middleware to check for refresh token
export const requireRefreshToken = authenticate({ tokenType: 'refresh' });

// Middleware to extract user information without authentication
export const extractUser = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  const token = JWTService.extractTokenFromHeader(authHeader);

  if (token) {
    try {
      const payload = JWTService.decodeToken(token);
      if (payload) {
        (req as AuthenticatedRequest).user = payload;
      }
    } catch (error) {
      // Silent fail for extraction
      Logger.debug('Failed to extract user info', error as Error);
    }
  }

  next();
};

// Helper function to get authenticated user
export const getAuthenticatedUser = (req: Request): JWTPayload | null => {
  return (req as AuthenticatedRequest).user || null;
};

// Helper function to check if user has specific role
export const hasRole = (req: Request, role: string): boolean => {
  const user = getAuthenticatedUser(req);
  return user ? user.roles.includes(role) : false;
};

// Helper function to check if user has specific permission
export const hasPermission = (req: Request, permission: string): boolean => {
  const user = getAuthenticatedUser(req);
  return user ? user.permissions.includes(permission) : false;
};

// Helper function to check if user has any of the specified roles
export const hasAnyRole = (req: Request, roles: string[]): boolean => {
  const user = getAuthenticatedUser(req);
  return user ? roles.some(role => user.roles.includes(role)) : false;
};

// Helper function to check if user has any of the specified permissions
export const hasAnyPermission = (req: Request, permissions: string[]): boolean => {
  const user = getAuthenticatedUser(req);
  return user ? permissions.some(permission => user.permissions.includes(permission)) : false;
};

// Helper function to check KYC level
export const hasKycLevel = (req: Request, requiredLevel: number): boolean => {
  const user = getAuthenticatedUser(req);
  return user ? user.kyc_level >= requiredLevel : false;
};

// Helper function to check risk level
export const hasRiskLevel = (req: Request, maxRiskLevel: 'low' | 'medium' | 'high'): boolean => {
  const user = getAuthenticatedUser(req);
  if (!user) return false;

  const riskLevels = { low: 0, medium: 1, high: 2 };
  const userLevel = riskLevels[user.risk_level];
  const maxLevel = riskLevels[maxRiskLevel];

  return userLevel <= maxLevel;
};

// Helper function to check if MFA is verified
export const isMfaVerified = (req: Request): boolean => {
  const user = getAuthenticatedUser(req);
  return user ? user.mfa_verified : false;
};

// Helper function to get client identifier
export const getClientIdentifier = (req: Request): string => {
  const user = getAuthenticatedUser(req);
  if (user) {
    return `user:${user.sub}`;
  }

  const apiKey = (req as AuthenticatedRequest).apiKey;
  if (apiKey) {
    return `api_key:${apiKey.substring(0, 8)}`;
  }

  return `ip:${req.ip || 'unknown'}`;
};

export default {
  authenticate,
  optionalAuth,
  requireApiKey,
  requireAccessToken,
  requireRefreshToken,
  extractUser,
  getAuthenticatedUser,
  hasRole,
  hasPermission,
  hasAnyRole,
  hasAnyPermission,
  hasKycLevel,
  hasRiskLevel,
  isMfaVerified,
  getClientIdentifier,
};
