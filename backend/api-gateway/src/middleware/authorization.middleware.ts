import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest, JWTPayload } from '@/types';
import { Logger } from '@/utils/logger';
import { config } from '@/config';

export interface AuthorizationOptions {
  roles?: string[];
  permissions?: string[];
  resourceLevel?: 'user' | 'wallet' | 'global';
  requireAll?: boolean; // If true, user must have ALL specified roles/permissions
  kycLevel?: number;
  riskLevel?: 'low' | 'medium' | 'high';
  requireMfa?: boolean;
}

// Authorization middleware factory
export const authorize = (options: AuthorizationOptions = {}) => {
  const {
    roles = [],
    permissions = [],
    resourceLevel,
    requireAll = false,
    kycLevel,
    riskLevel,
    requireMfa = false,
  } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = (req as AuthenticatedRequest).user;
      const requestId = (req as AuthenticatedRequest).requestId;

      // Check if user is authenticated
      if (!user) {
        Logger.logSecurityEvent('Unauthorized Access Attempt', 'high', {
          requestId,
          endpoint: req.path,
          method: req.method,
          ip: req.ip,
          reason: 'No authenticated user',
        });

        return res.status(403).json({
          status: {
            code: 403,
            message: 'Authorization required',
            success: false,
          },
          error: {
            code: 'AUTHORIZATION_REQUIRED',
            message: 'You must be authenticated to access this resource',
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

      // Check role requirements
      if (roles.length > 0) {
        const hasRequiredRole = requireAll
          ? roles.every(role => user.roles.includes(role))
          : roles.some(role => user.roles.includes(role));

        if (!hasRequiredRole) {
          Logger.logSecurityEvent('Insufficient Role Privileges', 'medium', {
            requestId,
            userId: user.sub,
            endpoint: req.path,
            method: req.method,
            requiredRoles: roles,
            userRoles: user.roles,
            requireAll,
          });

          return res.status(403).json({
            status: {
              code: 403,
              message: 'Insufficient privileges',
              success: false,
            },
            error: {
              code: 'INSUFFICIENT_ROLE',
              message: `Required role(s): ${roles.join(', ')}`,
              details: {
                requestId,
                userRoles: user.roles,
                requiredRoles: roles,
                requireAll,
              },
            },
            metadata: {
              requestId,
              timestamp: new Date().toISOString(),
              version: config.api.defaultVersion,
            },
          });
        }
      }

      // Check permission requirements
      if (permissions.length > 0) {
        const hasRequiredPermission = requireAll
          ? permissions.every(permission => user.permissions.includes(permission))
          : permissions.some(permission => user.permissions.includes(permission));

        if (!hasRequiredPermission) {
          Logger.logSecurityEvent('Insufficient Permission Privileges', 'medium', {
            requestId,
            userId: user.sub,
            endpoint: req.path,
            method: req.method,
            requiredPermissions: permissions,
            userPermissions: user.permissions,
            requireAll,
          });

          return res.status(403).json({
            status: {
              code: 403,
              message: 'Insufficient privileges',
              success: false,
            },
            error: {
              code: 'INSUFFICIENT_PERMISSION',
              message: `Required permission(s): ${permissions.join(', ')}`,
              details: {
                requestId,
                userPermissions: user.permissions,
                requiredPermissions: permissions,
                requireAll,
              },
            },
            metadata: {
              requestId,
              timestamp: new Date().toISOString(),
              version: config.api.defaultVersion,
            },
          });
        }
      }

      // Check KYC level requirement
      if (kycLevel !== undefined && user.kyc_level < kycLevel) {
        Logger.logSecurityEvent('Insufficient KYC Level', 'medium', {
          requestId,
          userId: user.sub,
          endpoint: req.path,
          method: req.method,
          userKycLevel: user.kyc_level,
          requiredKycLevel: kycLevel,
        });

        return res.status(403).json({
          status: {
            code: 403,
            message: 'Insufficient verification level',
            success: false,
          },
          error: {
            code: 'INSUFFICIENT_KYC_LEVEL',
            message: `Required KYC level: ${kycLevel}, current level: ${user.kyc_level}`,
            details: {
              requestId,
              userKycLevel: user.kyc_level,
              requiredKycLevel: kycLevel,
            },
          },
          metadata: {
            requestId,
            timestamp: new Date().toISOString(),
            version: config.api.defaultVersion,
          },
        });
      }

      // Check risk level requirement
      if (riskLevel) {
        const riskLevels = { low: 0, medium: 1, high: 2 };
        const userRiskLevel = riskLevels[user.risk_level];
        const maxAllowedRiskLevel = riskLevels[riskLevel];

        if (userRiskLevel > maxAllowedRiskLevel) {
          Logger.logSecurityEvent('High Risk User Access Denied', 'high', {
            requestId,
            userId: user.sub,
            endpoint: req.path,
            method: req.method,
            userRiskLevel: user.risk_level,
            allowedRiskLevel: riskLevel,
          });

          return res.status(403).json({
            status: {
              code: 403,
              message: 'Access denied due to risk level',
              success: false,
            },
            error: {
              code: 'HIGH_RISK_ACCESS_DENIED',
              message: `Access denied. Maximum allowed risk level: ${riskLevel}`,
              details: {
                requestId,
                userRiskLevel: user.risk_level,
                allowedRiskLevel: riskLevel,
              },
            },
            metadata: {
              requestId,
              timestamp: new Date().toISOString(),
              version: config.api.defaultVersion,
            },
          });
        }
      }

      // Check MFA requirement
      if (requireMfa && !user.mfa_verified) {
        Logger.logSecurityEvent('MFA Required But Not Verified', 'medium', {
          requestId,
          userId: user.sub,
          endpoint: req.path,
          method: req.method,
        });

        return res.status(403).json({
          status: {
            code: 403,
            message: 'Multi-factor authentication required',
            success: false,
          },
          error: {
            code: 'MFA_REQUIRED',
            message: 'This operation requires multi-factor authentication to be verified',
            details: {
              requestId,
              requiresMfa: true,
            },
          },
          metadata: {
            requestId,
            timestamp: new Date().toISOString(),
            version: config.api.defaultVersion,
          },
        });
      }

      // Check resource-level authorization
      if (resourceLevel) {
        const canAccess = checkResourceAccess(user, resourceLevel, req);
        if (!canAccess) {
          Logger.logSecurityEvent('Resource Access Denied', 'medium', {
            requestId,
            userId: user.sub,
            endpoint: req.path,
            method: req.method,
            resourceLevel,
            reason: 'Resource-level access check failed',
          });

          return res.status(403).json({
            status: {
              code: 403,
              message: 'Access denied to this resource',
              success: false,
            },
            error: {
              code: 'RESOURCE_ACCESS_DENIED',
              message: 'You do not have permission to access this resource',
              details: {
                requestId,
                resourceLevel,
              },
            },
            metadata: {
              requestId,
              timestamp: new Date().toISOString(),
              version: config.api.defaultVersion,
            },
          });
        }
      }

      // Log successful authorization
      Logger.logCompliance('AUTHORIZATION_SUCCESS', user.sub, {
        requestId,
        endpoint: req.path,
        method: req.method,
        roles: user.roles,
        permissions: user.permissions,
        kycLevel: user.kyc_level,
        riskLevel: user.risk_level,
        mfaVerified: user.mfa_verified,
        resourceLevel,
      });

      next();
    } catch (error) {
      Logger.error('Authorization middleware error', error as Error, {
        endpoint: req.path,
        method: req.method,
      });

      return res.status(500).json({
        status: {
          code: 500,
          message: 'Authorization service error',
          success: false,
        },
        error: {
          code: 'AUTH_SERVICE_ERROR',
          message: 'An error occurred during authorization',
          details: {
            requestId: (req as AuthenticatedRequest).requestId,
          },
        },
        metadata: {
          requestId: (req as AuthenticatedRequest).requestId || 'unknown',
          timestamp: new Date().toISOString(),
          version: config.api.defaultVersion,
        },
      });
    }
  };
};

/**
 * Check resource-level access
 */
function checkResourceAccess(user: JWTPayload, resourceLevel: 'user' | 'wallet' | 'global', req: Request): boolean {
  switch (resourceLevel) {
    case 'user':
      // User can only access their own resources
      // This would typically involve checking resource IDs against user ID
      return true; // Simplified for this example

    case 'wallet':
      // User must have wallet-specific permissions
      return user.permissions.includes('wallet:read') || user.roles.includes('admin');

    case 'global':
      // Only users with global permissions can access
      return user.permissions.includes('global:admin') || user.roles.includes('admin');

    default:
      return false;
  }
}

// Pre-defined authorization middlewares
export const requireAdmin = authorize({ roles: ['admin'] });
export const requireUser = authorize({ roles: ['user', 'admin'] });
export const requireModerator = authorize({ roles: ['moderator', 'admin'] });
export const requireKycLevel1 = authorize({ kycLevel: 1 });
export const requireKycLevel2 = authorize({ kycLevel: 2 });
export const requireKycLevel3 = authorize({ kycLevel: 3 });
export const requireMfa = authorize({ requireMfa: true });
export const requireLowRisk = authorize({ riskLevel: 'low' });
export const requireWalletAccess = authorize({ permissions: ['wallet:read'], resourceLevel: 'wallet' });
export const requireGlobalAdmin = authorize({ permissions: ['global:admin'], resourceLevel: 'global' });

// Role-based middleware factory
export const requireRole = (role: string) => authorize({ roles: [role] });
export const requireAnyRole = (roles: string[]) => authorize({ roles });
export const requireAllRoles = (roles: string[]) => authorize({ roles, requireAll: true });

// Permission-based middleware factory
export const requirePermission = (permission: string) => authorize({ permissions: [permission] });
export const requireAnyPermission = (permissions: string[]) => authorize({ permissions });
export const requireAllPermissions = (permissions: string[]) => authorize({ permissions, requireAll: true });

// Combined role and permission middleware
export const requireRoleAndPermission = (role: string, permission: string) =>
  authorize({ roles: [role], permissions: [permission], requireAll: true });

export default {
  authorize,
  requireAdmin,
  requireUser,
  requireModerator,
  requireKycLevel1,
  requireKycLevel2,
  requireKycLevel3,
  requireMfa,
  requireLowRisk,
  requireWalletAccess,
  requireGlobalAdmin,
  requireRole,
  requireAnyRole,
  requireAllRoles,
  requirePermission,
  requireAnyPermission,
  requireAllPermissions,
  requireRoleAndPermission,
};
