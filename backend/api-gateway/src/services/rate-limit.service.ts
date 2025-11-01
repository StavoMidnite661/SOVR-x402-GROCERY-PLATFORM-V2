import Redis from 'redis';
import { RateLimitOptions, RateLimitInfo } from '@/types';
import { Logger } from '@/utils/logger';
import { config } from '@/config';

export class RateLimitService {
  private redisClient: Redis.RedisClientType;
  private defaultOptions: RateLimitOptions;

  constructor() {
    this.redisClient = Redis.createClient({
      url: config.rateLimit.redisUrl,
      password: config.redis.password || undefined,
    });

    this.defaultOptions = {
      windowMs: config.rateLimit.windowMs,
      maxRequests: config.rateLimit.maxRequests,
      burstLimit: config.rateLimit.burstLimit,
      skipSuccessfulRequests: false,
      skipFailedRequests: false,
    };

    this.connect();
  }

  private async connect() {
    try {
      await this.redisClient.connect();
      Logger.info('Redis connection established for rate limiting');
    } catch (error) {
      Logger.error('Failed to connect to Redis for rate limiting', error as Error);
      throw error;
    }
  }

  /**
   * Check if request is within rate limit
   */
  async checkRateLimit(
    key: string,
    options: Partial<RateLimitOptions> = {}
  ): Promise<RateLimitInfo> {
    const rateLimitOptions = { ...this.defaultOptions, ...options };
    const now = Date.now();
    const windowStart = now - rateLimitOptions.windowMs;

    try {
      const redisKey = `ratelimit:${key}:${Math.floor(windowStart / rateLimitOptions.windowMs)}`;
      
      // Get current count
      const current = await this.redisClient.incr(redisKey);
      
      if (current === 1) {
        // Set expiration for new window
        await this.redisClient.expire(redisKey, Math.ceil(rateLimitOptions.windowMs / 1000));
      }

      const remaining = Math.max(0, rateLimitOptions.maxRequests - current);
      const reset = Math.ceil((Math.floor(now / rateLimitOptions.windowMs) * rateLimitOptions.windowMs + rateLimitOptions.windowMs) / 1000);

      const rateLimitInfo: RateLimitInfo = {
        limit: rateLimitOptions.maxRequests,
        remaining,
        reset,
        totalHits: current,
      };

      Logger.debug('Rate limit check completed', {
        key,
        current,
        limit: rateLimitOptions.maxRequests,
        remaining,
        reset,
      });

      // Log rate limit hit for monitoring
      if (remaining === 0) {
        Logger.warn('Rate limit exceeded', {
          key,
          current,
          limit: rateLimitOptions.maxRequests,
          windowMs: rateLimitOptions.windowMs,
        });
      }

      return rateLimitInfo;
    } catch (error) {
      Logger.error('Rate limit check failed', error as Error, { key });
      // Fail open - allow request if Redis is unavailable
      return {
        limit: rateLimitOptions.maxRequests,
        remaining: rateLimitOptions.maxRequests,
        reset: Math.ceil(now / 1000) + Math.ceil(rateLimitOptions.windowMs / 1000),
        totalHits: 0,
      };
    }
  }

  /**
   * Check burst limit (shorter window for burst protection)
   */
  async checkBurstLimit(key: string, burstWindowMs: number = 10000): Promise<boolean> {
    try {
      const now = Date.now();
      const burstKey = `burst:${key}:${Math.floor(now / burstWindowMs)}`;
      
      const current = await this.redisClient.incr(burstKey);
      
      if (current === 1) {
        await this.redisClient.expire(burstKey, Math.ceil(burstWindowMs / 1000));
      }

      const allowed = current <= (this.defaultOptions.burstLimit || 10);

      if (!allowed) {
        Logger.warn('Burst limit exceeded', {
          key,
          current,
          burstLimit: this.defaultOptions.burstLimit,
          windowMs: burstWindowMs,
        });
      }

      return allowed;
    } catch (error) {
      Logger.error('Burst limit check failed', error as Error, { key });
      // Fail open for burst limit
      return true;
    }
  }

  /**
   * Get rate limit information for a key
   */
  async getRateLimitInfo(key: string): Promise<RateLimitInfo | null> {
    try {
      const now = Date.now();
      const windowStart = now - this.defaultOptions.windowMs;
      const redisKey = `ratelimit:${key}:${Math.floor(windowStart / this.defaultOptions.windowMs)}`;
      
      const current = await this.redisClient.get(redisKey);
      
      if (current === null) {
        return {
          limit: this.defaultOptions.maxRequests,
          remaining: this.defaultOptions.maxRequests,
          reset: Math.ceil((Math.floor(now / this.defaultOptions.windowMs) * this.defaultOptions.windowMs + this.defaultOptions.windowMs) / 1000),
          totalHits: 0,
        };
      }

      return {
        limit: this.defaultOptions.maxRequests,
        remaining: Math.max(0, this.defaultOptions.maxRequests - parseInt(current)),
        reset: Math.ceil((Math.floor(now / this.defaultOptions.windowMs) * this.defaultOptions.windowMs + this.defaultOptions.windowMs) / 1000),
        totalHits: parseInt(current),
      };
    } catch (error) {
      Logger.error('Failed to get rate limit info', error as Error, { key });
      return null;
    }
  }

  /**
   * Reset rate limit for a key
   */
  async resetRateLimit(key: string): Promise<boolean> {
    try {
      const keys = await this.redisClient.keys(`ratelimit:${key}:*`);
      const burstKeys = await this.redisClient.keys(`burst:${key}:*`);
      
      const allKeys = [...keys, ...burstKeys];
      
      if (allKeys.length > 0) {
        await this.redisClient.del(allKeys);
      }

      Logger.info('Rate limit reset', { key, removedKeys: allKeys.length });
      return true;
    } catch (error) {
      Logger.error('Failed to reset rate limit', error as Error, { key });
      return false;
    }
  }

  /**
   * Get rate limit statistics for monitoring
   */
  async getRateLimitStats(): Promise<any> {
    try {
      const keys = await this.redisClient.keys('ratelimit:*');
      const stats = {
        totalKeys: keys.length,
        rateLimitKeys: keys.filter(k => !k.startsWith('burst:')).length,
        burstKeys: keys.filter(k => k.startsWith('burst:')).length,
      };

      // Sample some keys for detailed stats
      const sampleKeys = keys.slice(0, 10);
      const sampleStats = await Promise.all(
        sampleKeys.map(async (key) => {
          const value = await this.redisClient.get(key);
          return {
            key: key.substring(10), // Remove 'ratelimit:' prefix
            hits: parseInt(value || '0'),
          };
        })
      );

      return {
        ...stats,
        samples: sampleStats,
      };
    } catch (error) {
      Logger.error('Failed to get rate limit stats', error as Error);
      return null;
    }
  }

  /**
   * Clean up expired rate limit keys
   */
  async cleanup(): Promise<number> {
    try {
      const keys = await this.redisClient.keys('ratelimit:*');
      let cleaned = 0;

      for (const key of keys) {
        const ttl = await this.redisClient.ttl(key);
        if (ttl === -1) {
          // Key has no expiry, remove it
          await this.redisClient.del(key);
          cleaned++;
        }
      }

      if (cleaned > 0) {
        Logger.info('Rate limit cleanup completed', { cleanedKeys: cleaned });
      }

      return cleaned;
    } catch (error) {
      Logger.error('Rate limit cleanup failed', error as Error);
      return 0;
    }
  }

  /**
   * Close Redis connection
   */
  async close(): Promise<void> {
    try {
      await this.redisClient.quit();
      Logger.info('Redis connection closed for rate limiting');
    } catch (error) {
      Logger.error('Failed to close Redis connection', error as Error);
    }
  }

  /**
   * Generate rate limit key for client identification
   */
  static generateKey(
    identifier: string,
    endpoint: string,
    method: string
  ): string {
    return `${identifier}:${method}:${endpoint}`;
  }

  /**
   * Extract client identifier from request
   */
  static getClientIdentifier(req: any): string {
    // Priority order: API key, user ID, IP address
    if (req.user?.sub) {
      return `user:${req.user.sub}`;
    }
    
    if (req.apiKey) {
      return `apikey:${req.apiKey.substring(0, 8)}`;
    }
    
    return `ip:${req.ip || req.connection.remoteAddress}`;
  }
}

export default RateLimitService;
