import Redis from 'ioredis';
import { config } from '../config';
import { logger } from '../database/logger';

// Redis connection with clustering support and monitoring
export class RedisConnection {
  private client: Redis;
  private isHealthy: boolean = false;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 10;

  constructor() {
    this.client = new Redis({
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password || undefined,
      db: config.redis.db,
      retryDelayOnFailover: 100,
      enableReadyCheck: true,
      maxRetriesPerRequest: 3,
      lazyConnect: false,
      keepAlive: 30000,
      family: 4, // IPv4
      connectTimeout: 10000,
      commandTimeout: 5000,
      keyPrefix: config.redis.keyPrefix
    });

    this.setupEventHandlers();
    this.testConnection();
  }

  private setupEventHandlers(): void {
    // Connection events
    this.client.on('connect', () => {
      logger.debug('Redis client connected');
      this.reconnectAttempts = 0;
    });

    this.client.on('ready', () => {
      logger.info('Redis client ready');
      this.isHealthy = true;
    });

    this.client.on('error', (err) => {
      logger.error('Redis client error', {
        error: err.message,
        stack: err.stack
      });
      this.isHealthy = false;
    });

    this.client.on('close', () => {
      logger.warn('Redis client connection closed');
      this.isHealthy = false;
    });

    this.client.on('reconnecting', (delay) => {
      logger.info('Redis client reconnecting', { delay });
      this.reconnectAttempts++;
      
      if (this.reconnectAttempts >= this.maxReconnectAttempts) {
        logger.error('Max Redis reconnection attempts reached');
        this.client.disconnect();
      }
    });

    this.client.on('end', () => {
      logger.info('Redis client connection ended');
      this.isHealthy = false;
    });
  }

  private async testConnection(): Promise<void> {
    try {
      await this.client.ping();
      this.isHealthy = true;
      logger.info('Redis connection established successfully');
    } catch (error) {
      this.isHealthy = false;
      logger.error('Failed to establish Redis connection', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // Basic Redis operations
  async get(key: string): Promise<string | null> {
    try {
      return await this.client.get(key);
    } catch (error) {
      logger.error('Redis GET operation failed', {
        key,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<'OK' | null> {
    try {
      if (ttlSeconds) {
        return await this.client.setex(key, ttlSeconds, value);
      }
      return await this.client.set(key, value);
    } catch (error) {
      logger.error('Redis SET operation failed', {
        key,
        ttlSeconds,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async del(key: string): Promise<number> {
    try {
      return await this.client.del(key);
    } catch (error) {
      logger.error('Redis DEL operation failed', {
        key,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async exists(key: string): Promise<number> {
    try {
      return await this.client.exists(key);
    } catch (error) {
      logger.error('Redis EXISTS operation failed', {
        key,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async expire(key: string, seconds: number): Promise<number> {
    try {
      return await this.client.expire(key, seconds);
    } catch (error) {
      logger.error('Redis EXPIRE operation failed', {
        key,
        seconds,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // Hash operations
  async hget(key: string, field: string): Promise<string | null> {
    try {
      return await this.client.hget(key, field);
    } catch (error) {
      logger.error('Redis HGET operation failed', {
        key,
        field,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async hset(key: string, field: string, value: string): Promise<number> {
    try {
      return await this.client.hset(key, field, value);
    } catch (error) {
      logger.error('Redis HSET operation failed', {
        key,
        field,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    try {
      return await this.client.hgetall(key);
    } catch (error) {
      logger.error('Redis HGETALL operation failed', {
        key,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // List operations
  async lpush(key: string, ...values: string[]): Promise<number> {
    try {
      return await this.client.lpush(key, ...values);
    } catch (error) {
      logger.error('Redis LPUSH operation failed', {
        key,
        values,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async rpop(key: string): Promise<string | null> {
    try {
      return await this.client.rpop(key);
    } catch (error) {
      logger.error('Redis RPOP operation failed', {
        key,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    try {
      return await this.client.lrange(key, start, stop);
    } catch (error) {
      logger.error('Redis LRANGE operation failed', {
        key,
        start,
        stop,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // Set operations
  async sadd(key: string, ...members: string[]): Promise<number> {
    try {
      return await this.client.sadd(key, ...members);
    } catch (error) {
      logger.error('Redis SADD operation failed', {
        key,
        members,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async sismember(key: string, member: string): Promise<number> {
    try {
      return await this.client.sismember(key, member);
    } catch (error) {
      logger.error('Redis SISMEMBER operation failed', {
        key,
        member,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // Pub/Sub operations
  async publish(channel: string, message: string): Promise<number> {
    try {
      return await this.client.publish(channel, message);
    } catch (error) {
      logger.error('Redis PUBLISH operation failed', {
        channel,
        message,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  subscribe(channel: string, callback: (message: string) => void): void {
    try {
      this.client.subscribe(channel);
      this.client.on('message', (ch, message) => {
        if (ch === channel) {
          callback(message);
        }
      });
    } catch (error) {
      logger.error('Redis SUBSCRIBE operation failed', {
        channel,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // Pipeline operations for batch operations
  async pipeline(commands: string[][]): Promise<any[]> {
    try {
      const pipeline = this.client.pipeline();
      commands.forEach(command => {
        pipeline.addCommand(command);
      });
      return await pipeline.exec();
    } catch (error) {
      logger.error('Redis PIPELINE operation failed', {
        commands,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  getHealthStatus(): boolean {
    return this.isHealthy;
  }

  async close(): Promise<void> {
    try {
      await this.client.quit();
      logger.info('Redis connection closed successfully');
    } catch (error) {
      logger.error('Error closing Redis connection', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  getStats() {
    return {
      isHealthy: this.isHealthy,
      reconnectAttempts: this.reconnectAttempts
    };
  }
}

// Singleton Redis connection
export const redis = new RedisConnection();

// Cache management utilities
export class CacheManager {
  private static readonly BALANCE_PREFIX = 'balance:';
  private static readonly USER_PREFIX = 'user:';
  private static readonly ACCOUNT_PREFIX = 'account:';
  private static readonly COMPLIANCE_PREFIX = 'compliance:';
  private static readonly RATE_LIMIT_PREFIX = 'rate_limit:';

  // Balance caching
  static async cacheBalance(walletId: string, balance: any, ttlSeconds: number = config.redis.ttlSeconds): Promise<void> {
    const key = `${this.BALANCE_PREFIX}${walletId}`;
    await redis.set(key, JSON.stringify(balance), ttlSeconds);
  }

  static async getCachedBalance(walletId: string): Promise<any | null> {
    const key = `${this.BALANCE_PREFIX}${walletId}`;
    const value = await redis.get(key);
    return value ? JSON.parse(value) : null;
  }

  // User data caching
  static async cacheUser(userId: string, userData: any, ttlSeconds: number = 3600): Promise<void> {
    const key = `${this.USER_PREFIX}${userId}`;
    await redis.set(key, JSON.stringify(userData), ttlSeconds);
  }

  static async getCachedUser(userId: string): Promise<any | null> {
    const key = `${this.USER_PREFIX}${userId}`;
    const value = await redis.get(key);
    return value ? JSON.parse(value) : null;
  }

  // Account data caching
  static async cacheAccount(accountId: string, accountData: any, ttlSeconds: number = 1800): Promise<void> {
    const key = `${this.ACCOUNT_PREFIX}${accountId}`;
    await redis.set(key, JSON.stringify(accountData), ttlSeconds);
  }

  static async getCachedAccount(accountId: string): Promise<any | null> {
    const key = `${this.ACCOUNT_PREFIX}${accountId}`;
    const value = await redis.get(key);
    return value ? JSON.parse(value) : null;
  }

  // Compliance data caching
  static async cacheComplianceCheck(userId: string, checkType: string, result: any, ttlSeconds: number = config.compliance.cacheTtl): Promise<void> {
    const key = `${this.COMPLIANCE_PREFIX}${userId}:${checkType}`;
    await redis.set(key, JSON.stringify(result), ttlSeconds);
  }

  static async getCachedComplianceCheck(userId: string, checkType: string): Promise<any | null> {
    const key = `${this.COMPLIANCE_PREFIX}${userId}:${checkType}`;
    const value = await redis.get(key);
    return value ? JSON.parse(value) : null;
  }

  // Rate limiting
  static async checkRateLimit(identifier: string, endpoint: string, limit: number, windowMs: number): Promise<boolean> {
    const key = `${this.RATE_LIMIT_PREFIX}${identifier}:${endpoint}`;
    const current = await redis.get(key);
    
    if (!current) {
      await redis.set(key, '1', Math.ceil(windowMs / 1000));
      return true;
    }
    
    const count = parseInt(current);
    if (count >= limit) {
      return false;
    }
    
    await redis.expire(key, Math.ceil(windowMs / 1000));
    await redis.incr(key);
    return true;
  }

  // Cache invalidation
  static async invalidateCache(pattern: string): Promise<number> {
    const keys = await redis.client.keys(pattern);
    if (keys.length > 0) {
      return await redis.client.del(...keys);
    }
    return 0;
  }

  static async invalidateUserCache(userId: string): Promise<void> {
    const patterns = [
      `${this.USER_PREFIX}${userId}*`,
      `${this.ACCOUNT_PREFIX}*${userId}*`,
      `${this.COMPLIANCE_PREFIX}${userId}*`
    ];
    
    for (const pattern of patterns) {
      await this.invalidateCache(pattern);
    }
  }

  static async invalidateBalanceCache(walletId: string): Promise<void> {
    await this.invalidateCache(`${this.BALANCE_PREFIX}${walletId}`);
  }
}

// Redis health check function
export async function checkRedisHealth(): Promise<boolean> {
  try {
    await redis.get('health_check');
    return true;
  } catch (error) {
    logger.error('Redis health check failed', {
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    return false;
  }
}
