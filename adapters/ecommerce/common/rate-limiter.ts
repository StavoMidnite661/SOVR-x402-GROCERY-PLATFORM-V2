/**
 * Rate Limiting Utility for E-commerce Adapters
 * Implements token bucket rate limiting with burst support
 */

import { RateLimitConfig } from '../base/types';

interface RateLimitBucket {
  tokens: number;
  lastRefill: number;
  requests: number;
  windowStart: number;
}

export class EcommerceRateLimiter {
  private buckets: Map<string, RateLimitBucket> = new Map();
  private config: RateLimitConfig;

  constructor(config: RateLimitConfig) {
    this.config = config;
  }

  /**
   * Check if request is allowed and consume tokens
   */
  async checkLimit(identifier: string = 'default'): Promise<{ allowed: boolean; remaining: number; resetTime: number }> {
    const bucket = this.getOrCreateBucket(identifier);
    const now = Date.now();
    
    // Refill tokens based on time passed
    const timePassed = now - bucket.lastRefill;
    const tokensToAdd = Math.floor(timePassed / 60000) * this.config.requestsPerMinute;
    
    if (tokensToAdd > 0) {
      bucket.tokens = Math.min(this.config.burstLimit, bucket.tokens + tokensToAdd);
      bucket.lastRefill = now;
    }

    // Check if request is allowed
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      bucket.requests += 1;
      
      return {
        allowed: true,
        remaining: bucket.tokens,
        resetTime: this.getNextRefillTime(bucket)
      };
    }

    // Calculate retry after time
    const resetTime = this.getNextRefillTime(bucket);
    const retryAfter = Math.ceil((resetTime - now) / 1000);

    return {
      allowed: false,
      remaining: bucket.tokens,
      resetTime
    };
  }

  /**
   * Wait until request is allowed
   */
  async waitForSlot(identifier: string = 'default'): Promise<void> {
    const result = await this.checkLimit(identifier);
    
    if (!result.allowed) {
      const waitTime = result.resetTime - Date.now();
      if (waitTime > 0) {
        await this.sleep(waitTime);
      }
    }
  }

  /**
   * Get rate limit status for monitoring
   */
  getStatus(identifier: string = 'default'): { tokens: number; resetTime: number; requests: number } {
    const bucket = this.getOrCreateBucket(identifier);
    return {
      tokens: bucket.tokens,
      resetTime: this.getNextRefillTime(bucket),
      requests: bucket.requests
    };
  }

  /**
   * Reset rate limit for specific identifier
   */
  reset(identifier: string = 'default'): void {
    this.buckets.delete(identifier);
  }

  /**
   * Reset all rate limits
   */
  resetAll(): void {
    this.buckets.clear();
  }

  private getOrCreateBucket(identifier: string): RateLimitBucket {
    let bucket = this.buckets.get(identifier);
    
    if (!bucket) {
      bucket = {
        tokens: this.config.burstLimit,
        lastRefill: Date.now(),
        requests: 0,
        windowStart: Date.now()
      };
      this.buckets.set(identifier, bucket);
    }

    return bucket;
  }

  private getNextRefillTime(bucket: RateLimitBucket): number {
    return bucket.lastRefill + 60000; // Next minute
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * Specialized rate limiters for different operations
 */
export class PlatformRateLimiter {
  private api: EcommerceRateLimiter;
  private webhook: EcommerceRateLimiter;
  private auth: EcommerceRateLimiter;

  constructor(config: RateLimitConfig) {
    this.api = new EcommerceRateLimiter(config);
    this.webhook = new EcommerceRateLimiter({
      ...config,
      requestsPerMinute: config.requestsPerMinute * 2 // Webhooks can be more frequent
    });
    this.auth = new EcommerceRateLimiter({
      ...config,
      requestsPerMinute: Math.min(10, config.requestsPerMinute), // Auth is limited
      burstLimit: 3
    });
  }

  async checkApiLimit(): Promise<boolean> {
    const result = await this.api.checkLimit('api');
    return result.allowed;
  }

  async checkWebhookLimit(): Promise<boolean> {
    const result = await this.webhook.checkLimit('webhook');
    return result.allowed;
  }

  async checkAuthLimit(): Promise<boolean> {
    const result = await this.auth.checkLimit('auth');
    return result.allowed;
  }

  async waitForApiSlot(): Promise<void> {
    await this.api.waitForSlot('api');
  }

  async waitForWebhookSlot(): Promise<void> {
    await this.webhook.waitForSlot('webhook');
  }

  async waitForAuthSlot(): Promise<void> {
    await this.auth.waitForSlot('auth');
  }

  getStatus() {
    return {
      api: this.api.getStatus('api'),
      webhook: this.webhook.getStatus('webhook'),
      auth: this.auth.getStatus('auth')
    };
  }
}
