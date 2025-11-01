import { Request, Response, NextFunction } from 'express';
import { Logger } from '@/utils/logger';
import { config } from '@/config';
import { AuthenticatedRequest } from '@/types';

export interface VersionInfo {
  version: string;
  deprecated?: boolean;
  sunsetDate?: string;
  supportLevel: 'active' | 'maintenance' | 'deprecated';
}

/**
 * API Versioning middleware
 */
export const apiVersioning = (req: Request, res: Response, next: NextFunction) => {
  const authenticatedReq = req as AuthenticatedRequest;
  
  // Extract version from request
  const version = extractVersion(req);
  
  if (!version) {
    // Use default version if no version specified
    authenticatedReq.apiVersion = config.api.defaultVersion;
    return next();
  }

  // Validate version
  if (!config.api.supportedVersions.includes(version)) {
    Logger.warn('Unsupported API version requested', {
      requestedVersion: version,
      supportedVersions: config.api.supportedVersions,
      endpoint: req.path,
      method: req.method,
      ip: req.ip,
    });

    return res.status(400).json({
      status: {
        code: 400,
        message: 'Unsupported API version',
        success: false,
      },
      error: {
        code: 'UNSUPPORTED_VERSION',
        message: `API version '${version}' is not supported`,
        details: {
          requestedVersion: version,
          supportedVersions: config.api.supportedVersions,
          defaultVersion: config.api.defaultVersion,
        },
      },
      metadata: {
        requestId: authenticatedReq.requestId,
        timestamp: new Date().toISOString(),
        version: config.api.defaultVersion,
      },
    });
  }

  // Check if version is deprecated
  if (isDeprecated(version)) {
    Logger.warn('Deprecated API version requested', {
      requestedVersion: version,
      endpoint: req.path,
      method: req.method,
      ip: req.ip,
    });

    // Add deprecation warning header
    res.set('Warning', `299 - "API version '${version}' is deprecated and will be removed on ${getSunsetDate(version)}"`);
  }

  // Attach version to request for downstream use
  authenticatedReq.apiVersion = version;
  authenticatedReq.requestedVersion = version;

  // Add version header to response
  res.set('X-API-Version', version);

  next();
};

/**
 * Deprecation warning middleware
 */
export const deprecationWarning = (req: Request, res: Response, next: NextFunction) => {
  const version = (req as AuthenticatedRequest).apiVersion;
  
  if (isDeprecated(version)) {
    Logger.info('Deprecated API version request', {
      version,
      endpoint: req.path,
      method: req.method,
      sunsetDate: getSunsetDate(version),
    });
  }

  next();
};

/**
 * API version info endpoint
 */
export const getVersionInfo = (version?: string): VersionInfo => {
  const targetVersion = version || config.api.defaultVersion;
  
  const versionInfo: VersionInfo = {
    version: targetVersion,
    supportLevel: getSupportLevel(targetVersion),
  };

  if (isDeprecated(targetVersion)) {
    versionInfo.deprecated = true;
    versionInfo.sunsetDate = getSunsetDate(targetVersion);
  }

  return versionInfo;
};

/**
 * Check if version is deprecated
 */
function isDeprecated(version?: string): boolean {
  if (!version) return false;
  return getSupportLevel(version) !== 'active';
}

/**
 * Get support level for a version
 */
function getSupportLevel(version: string): 'active' | 'maintenance' | 'deprecated' {
  // Define version support levels
  const supportLevels: Record<string, 'active' | 'maintenance' | 'deprecated'> = {
    'v1': 'active',
    // Add more versions as they are introduced
  };

  return supportLevels[version] || 'deprecated';
}

/**
 * Get sunset date for deprecated versions
 */
function getSunsetDate(version: string): string {
  const sunsetDates: Record<string, string> = {
    // Define sunset dates for deprecated versions
    // 'v1': '2025-12-31',
  };

  return sunsetDates[version] || 'TBD';
}

/**
 * Extract version from request
 */
function extractVersion(req: Request): string | null {
  // Priority order: header, query parameter, path prefix
  
  // 1. Check X-API-Version header
  const headerVersion = req.headers['x-api-version'] as string;
  if (headerVersion) {
    return normalizeVersion(headerVersion);
  }

  // 2. Check version query parameter
  const queryVersion = req.query.version as string;
  if (queryVersion) {
    return normalizeVersion(queryVersion);
  }

  // 3. Check path prefix (e.g., /api/v1/users)
  const pathVersion = extractVersionFromPath(req.path);
  if (pathVersion) {
    return pathVersion;
  }

  return null;
}

/**
 * Extract version from URL path
 */
function extractVersionFromPath(path: string): string | null {
  // Match /api/v1, /v1, etc.
  const versionMatch = path.match(/\/api\/v(\d+)|\/(v\d+)/);
  if (versionMatch) {
    return versionMatch[1] ? `v${versionMatch[1]}` : versionMatch[2];
  }
  return null;
}

/**
 * Normalize version string
 */
function normalizeVersion(version: string): string {
  // Remove 'v' prefix if present and ensure it starts with 'v'
  const normalized = version.startsWith('v') ? version : `v${version}`;
  
  // Ensure it's a valid version format
  if (!/^v\d+$/.test(normalized)) {
    return config.api.defaultVersion;
  }
  
  return normalized;
}

/**
 * Version compatibility checker
 */
export const checkVersionCompatibility = (requiredVersion: string, actualVersion: string): boolean => {
  const required = extractNumericVersion(requiredVersion);
  const actual = extractNumericVersion(actualVersion);
  
  return actual >= required;
};

/**
 * Extract numeric version for comparison
 */
function extractNumericVersion(version: string): number {
  const match = version.match(/^v(\d+)$/);
  return match ? parseInt(match[1], 10) : 0;
}

/**
 * Version-specific middleware factory
 */
export const versionSpecific = (version: string, middleware: any) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const actualVersion = (req as AuthenticatedRequest).apiVersion;
    
    if (actualVersion === version) {
      return middleware(req, res, next);
    }
    
    next();
  };
};

/**
 * Version range middleware
 */
export const requireVersion = (minVersion: string, maxVersion?: string) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const version = (req as AuthenticatedRequest).apiVersion;
    
    if (!version) {
      return res.status(400).json({
        status: {
          code: 400,
          message: 'API version required',
          success: false,
        },
        error: {
          code: 'VERSION_REQUIRED',
          message: 'An API version must be specified',
        },
        metadata: {
          requestId: (req as AuthenticatedRequest).requestId,
          timestamp: new Date().toISOString(),
          version: config.api.defaultVersion,
        },
      });
    }

    // Check minimum version
    if (!checkVersionCompatibility(minVersion, version)) {
      return res.status(400).json({
        status: {
          code: 400,
          message: 'Minimum API version required',
          success: false,
        },
        error: {
          code: 'INSUFFICIENT_VERSION',
          message: `Minimum API version required: ${minVersion}`,
          details: {
            currentVersion: version,
            minimumVersion: minVersion,
          },
        },
        metadata: {
          requestId: (req as AuthenticatedRequest).requestId,
          timestamp: new Date().toISOString(),
          version: config.api.defaultVersion,
        },
      });
    }

    // Check maximum version if specified
    if (maxVersion && !checkVersionCompatibility(version, maxVersion)) {
      return res.status(400).json({
        status: {
          code: 400,
          message: 'Maximum API version exceeded',
          success: false,
        },
        error: {
          code: 'VERSION_TOO_HIGH',
          message: `Maximum API version allowed: ${maxVersion}`,
          details: {
            currentVersion: version,
            maximumVersion: maxVersion,
          },
        },
        metadata: {
          requestId: (req as AuthenticatedRequest).requestId,
          timestamp: new Date().toISOString(),
          version: config.api.defaultVersion,
        },
      });
    }

    next();
  };
};

/**
 * Get all supported versions
 */
export const getSupportedVersions = (): VersionInfo[] => {
  return config.api.supportedVersions.map(version => getVersionInfo(version));
};

/**
 * Version-aware route handler
 */
export const versionHandler = (handlers: { [version: string]: any }) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const version = (req as AuthenticatedRequest).apiVersion || config.api.defaultVersion;
    const handler = handlers[version];

    if (handler) {
      return handler(req, res, next);
    }

    // Fallback to default version handler
    const defaultHandler = handlers[config.api.defaultVersion];
    if (defaultHandler) {
      return defaultHandler(req, res, next);
    }

    return res.status(404).json({
      status: {
        code: 404,
        message: 'Handler not found for this version',
        success: false,
      },
      error: {
        code: 'VERSION_HANDLER_NOT_FOUND',
        message: `No handler available for version ${version}`,
      },
      metadata: {
        requestId: (req as AuthenticatedRequest).requestId,
        timestamp: new Date().toISOString(),
        version: config.api.defaultVersion,
      },
    });
  };
};

export default {
  apiVersioning,
  deprecationWarning,
  getVersionInfo,
  checkVersionCompatibility,
  versionSpecific,
  requireVersion,
  getSupportedVersions,
  versionHandler,
};
