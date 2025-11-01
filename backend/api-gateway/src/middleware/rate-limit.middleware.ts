import { Request, Response, NextFunction } from 'express';
import { RateLimitService } from '@/services/rate-limit.service';
import { Logger } from '@/utils/logger';
import { config } from '@/config';
import { RateLimitOptions, AuthenticatedRequest } from '@/types';

export class RateLimitMiddleware {
  private rateLimitService: RateLimitService;

  constructor() {
    this.rateLimitService = new RateLimitService();
  }

  /**
   * Create rate limiting middleware
   */
  create(options: Partial<RateLimitOptions> = {}) {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authenticatedReq = req as AuthenticatedRequest;
        const requestId = authenticatedReq.requestId;

        // Generate rate limit key
        const identifier = RateLimitMiddleware.getClientIdentifier(req);
        const endpoint = `${req.method}:${req.route?.path || req.path}`;
        const key = RateLimitService.generateKey(identifier, endpoint, req.method);

        // Get rate limit options
        const rateLimitOptions = {
          ...config.rateLimit,
          ...options,
        };

        // Check rate limit
        const rateLimitInfo = await this.rateLimitService.checkRateLimit(key, rateLimitOptions);

        // Check burst limit
        const burstAllowed = await this.rateLimitService.checkBurstLimit(key);
        if (!burstAllowed) {
          Logger.logSecurityEvent('Burst Limit Exceeded', 'medium', {
            requestId,
            clientId: identifier,
            endpoint,
            method: req.method,
            ip: req.ip,
          });

          return res.status(429).json({
            status: {
              code: 429,
              message: 'Burst limit exceeded',
              success: false,
            },
            error: {
              code: 'BURST_LIMIT_EXCEEDED',
              message: 'Too many requests in short time period',
              details: {
                requestId,
                limit: rateLimitOptions.burstLimit || 10,
                windowMs: 10000,
              },
            },
            metadata: {
              requestId,
              timestamp: new Date().toISOString(),
              version: config.api.defaultVersion,
            },
          });
        }

        // Set rate limit headers
        res.set({
          'X-RateLimit-Limit': rateLimitInfo.limit.toString(),
          'X-RateLimit-Remaining': rateLimitInfo.remaining.toString(),
          'X-RateLimit-Reset': rateLimitInfo.reset.toString(),
          'X-RateLimit-Request-ID': requestId || '',
        });

        // Check if limit exceeded
        if (rateLimitInfo.remaining === 0) {
          Logger.logSecurityEvent('Rate Limit Exceeded', 'medium', {
            requestId,
            clientId: identifier,
            endpoint,
            method: req.method,
            ip: req.ip,
            userAgent: req.headers['user-agent'],
            limit: rateLimitInfo.limit,
            windowMs: rateLimitOptions.windowMs,
          });

          return res.status(429).json({
            status: {
              code: 429,
              message: 'Rate limit exceeded',
              success: false,
            },
            error: {
              code: 'RATE_LIMIT_EXCEEDED',
              message: `Rate limit exceeded. Try again after ${rateLimitInfo.reset} seconds`,
              details: {
                requestId,
                limit: rateLimitInfo.limit,
                remaining: rateLimitInfo.remaining,
                reset: rateLimitInfo.reset,
                windowMs: rateLimitOptions.windowMs,
              },
            },
            metadata: {
              requestId,
              timestamp: new Date().toISOString(),
              version: config.api.defaultVersion,
            },
          });
        }

        // Log successful rate limit check
        Logger.logRateLimit(identifier, endpoint, rateLimitInfo.limit, rateLimitInfo.remaining);

        next();
      } catch (error) {
        Logger.error('Rate limiting middleware error', error as Error, {
          endpoint: req.path,
          method: req.method,
        });

        // Fail open - allow request if rate limiting service fails
        next();
      }
    };
  }

  /**
   * Get client identifier for rate limiting
   */
  static getClientIdentifier(req: Request): string {
    const user = (req as AuthenticatedRequest).user;
    const apiKey = (req as AuthenticatedRequest).apiKey;
    const ip = req.ip || req.connection.remoteAddress || 'unknown';

    if (user?.sub) {
      return `user:${user.sub}`;
    }

    if (apiKey) {
      return `api_key:${apiKey.substring(0, 8)}`;
    }

    return `ip:${ip}`;
  }
}

// Rate limit middleware instances with different configurations
export const defaultRateLimit = new RateLimitMiddleware().create();
export const strictRateLimit = new RateLimitMiddleware().create({
  windowMs: 60000, // 1 minute
  maxRequests: 30,
  burstLimit: 5,
});
export const relaxedRateLimit = new RateLimitMiddleware().create({
  windowMs: 900000, // 15 minutes
  maxRequests: 1000,
  burstLimit: 100,
});
export const authRateLimit = new RateLimitMiddleware().create({
  windowMs: 60000, // 1 minute
  maxRequests: 5,
  burstLimit: 1,
});
export const tradingRateLimit = new RateLimitMiddleware().create({
  windowMs: 60000, // 1 minute
  maxRequests: 100,
  burstLimit: 10,
});

// Endpoint-specific rate limiting
export const createEndpointRateLimit = (endpoint: string, options: Partial<RateLimitOptions>) => {
  return new RateLimitMiddleware().create(options);
};

// Dynamic rate limiting based on user tier
export const tieredRateLimit = (req: Request, res: Response, next: NextFunction) => {
  const user = (req as AuthenticatedRequest).user;

  let options: Partial<RateLimitOptions> = {};

  if (user) {
    // Apply different limits based on user tier/kyc level
    if (user.kyc_level >= 3) {
      // High-tier users get higher limits
      options = {
        windowMs: 60000,
        maxRequests: 500,
        burstLimit: 50,
      };
    } else if (user.kyc_level >= 2) {
      // Medium-tier users
      options = {
        windowMs: 60000,
        maxRequests: 200,
        burstLimit: 20,
      };
    } else {
      // Low-tier users
      options = {
        windowMs: 60000,
        maxRequests: 50,
        burstLimit: 5,
      };
    }
  } else {
    // Anonymous users get the strictest limits
    options = {
      windowMs: 60000,
      maxRequests: 20,
      burstLimit: 2,
    };
  }

  const middleware = new RateLimitMiddleware().create(options);
  middleware(req, res, next);
};

// Skip rate limiting for certain conditions
export const skipRateLimit = (req: Request, res: Response, next: NextFunction) => {
  const user = (req as AuthenticatedRequest).user;

  // Skip rate limiting for admin users
  if (user?.roles.includes('admin')) {
    return next();
  }

  // Skip rate limiting for internal IPs
  const ip = req.ip || req.connection.remoteAddress || '';
  if (ip.startsWith('127.0.0.1') || ip.startsWith('10.') || ip.startsWith('192.168.')) {
    return next();
  }

  // Apply default rate limiting
  defaultRateLimit(req, res, next);
};

// Whitelist specific endpoints from rate limiting
export const createWhitelistRateLimit = (whitelistEndpoints: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const endpoint = req.path;

    if (whitelistEndpoints.some(whitelistEndpoint => {
      if (whitelistEndpoint.endsWith('*')) {
        return endpoint.startsWith(whitelistEndpoint.slice(0, -1));
      }
      return endpoint === whitelistEndpoint;
    })) {
      return next();
    }

    defaultRateLimit(req, res, next);
  };
};

// Custom rate limiting with Redis fallback
export const createCustomRateLimit = (options: {
  keyGenerator?: (req: Request) => string;
  limit?: number;
  window?: number;
  message?: string;
}) => {
  const { keyGenerator, limit = 100, window = 60000, message = 'Too many requests' } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const key = keyGenerator ? keyGenerator(req) : RateLimitMiddleware.getClientIdentifier(req);
      const windowStart = Math.floor(Date.now() / window);
      const redisKey = `custom_ratelimit:${key}:${windowStart}`;

      // For now, use in-memory storage (in production, use Redis)
      // This is a simplified implementation
      const now = Date.now();
      const requestCount = (req as any).requestCount?.[key] || 0;

      if (!req.requestCount) {
        req.requestCount = {};
      }

      if (now > windowStart * window + window) {
        // New window
        req.requestCount[key] = 1;
      } else {
        req.requestCount[key] = requestCount + 1;
      }

      if (req.requestCount[key] > limit) {
        return res.status(429).json({
          status: {
            code: 429,
            message,
            success: false,
          },
          error: {
            code: 'CUSTOM_RATE_LIMIT_EXCEEDED',
            message,
            details: {
              limit,
              window,
              key,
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
    } catch (error) {
      Logger.error('Custom rate limiting error', error as Error);
      // Fail open
      next();
    }
  };
};

export default RateLimitMiddleware;
