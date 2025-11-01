import { Request, Response, NextFunction } from 'express';
import { HealthCheck, HealthStatus } from '@/types';
import { Logger } from '@/utils/logger';
import { config } from '@/config';
import Redis from 'redis';
import axios from 'axios';

export class HealthCheckService {
  private checks: Map<string, HealthCheck> = new Map();
  private redisClient: Redis.RedisClientType | null = null;
  private checkInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.initializeRedis();
    this.registerDefaultChecks();
    this.startPeriodicChecks();
  }

  /**
   * Initialize Redis connection for health checks
   */
  private async initializeRedis(): Promise<void> {
    try {
      if (config.redis.url) {
        this.redisClient = Redis.createClient({
          url: config.redis.url,
          password: config.redis.password || undefined,
        });

        await this.redisClient.connect();
        Logger.info('Redis connection established for health checks');
      }
    } catch (error) {
      Logger.error('Failed to initialize Redis for health checks', error as Error);
    }
  }

  /**
   * Register default health checks
   */
  private registerDefaultChecks(): void {
    // Database health check
    this.registerCheck({
      name: 'database',
      check: async () => {
        try {
          // In a real implementation, you'd ping the database
          // For now, we'll just check if we can connect
          const startTime = Date.now();
          
          // Simulate database check
          await new Promise(resolve => setTimeout(resolve, 10));
          
          const responseTime = Date.now() - startTime;
          return {
            status: 'healthy',
            message: 'Database connection healthy',
            data: { responseTime },
          };
        } catch (error) {
          return {
            status: 'unhealthy',
            message: error instanceof Error ? error.message : 'Database connection failed',
          };
        }
      },
      interval: 30000,
    });

    // Redis health check
    this.registerCheck({
      name: 'redis',
      check: async () => {
        try {
          if (!this.redisClient) {
            throw new Error('Redis client not initialized');
          }

          const startTime = Date.now();
          await this.redisClient.ping();
          const responseTime = Date.now() - startTime;

          return {
            status: 'healthy',
            message: 'Redis connection healthy',
            data: { responseTime },
          };
        } catch (error) {
          return {
            status: 'unhealthy',
            message: error instanceof Error ? error.message : 'Redis connection failed',
          };
        }
      },
      interval: 15000,
    });

    // Memory health check
    this.registerCheck({
      name: 'memory',
      check: async () => {
        const memUsage = process.memoryUsage();
        const totalMem = memUsage.heapTotal;
        const usedMem = memUsage.heapUsed;
        const memUsagePercent = (usedMem / totalMem) * 100;

        let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
        let message = 'Memory usage normal';

        if (memUsagePercent > 90) {
          status = 'unhealthy';
          message = 'Critical memory usage';
        } else if (memUsagePercent > 75) {
          status = 'degraded';
          message = 'High memory usage';
        }

        return {
          status,
          message,
          data: {
            heapUsed: Math.round(usedMem / 1024 / 1024),
            heapTotal: Math.round(totalMem / 1024 / 1024),
            usagePercent: Math.round(memUsagePercent),
          },
        };
      },
      interval: 30000,
    });

    // Disk health check
    this.registerCheck({
      name: 'disk',
      check: async () => {
        try {
          // In a real implementation, you'd check actual disk usage
          // For now, we'll simulate a disk check
          return {
            status: 'healthy',
            message: 'Disk space adequate',
            data: {
              available: '500GB',
              used: '200GB',
              usagePercent: 40,
            },
          };
        } catch (error) {
          return {
            status: 'unhealthy',
            message: error instanceof Error ? error.message : 'Disk check failed',
          };
        }
      },
      interval: 60000,
    });

    // External service health checks (e.g., blockchain nodes)
    this.registerCheck({
      name: 'blockchain_nodes',
      check: async () => {
        try {
          const checks = await Promise.allSettled([
            this.checkHttpEndpoint('https://eth-mainnet.alchemyapi.io/v2', '/'),
            this.checkHttpEndpoint('https://polygon-mainnet.alchemyapi.io/v2', '/'),
          ]);

          const results = checks.map((result, index) => ({
            node: ['Ethereum', 'Polygon'][index],
            status: result.status === 'fulfilled' ? 'healthy' : 'unhealthy',
            error: result.status === 'rejected' ? result.reason.message : undefined,
          }));

          const healthyCount = results.filter(r => r.status === 'healthy').length;
          const totalCount = results.length;

          let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
          if (healthyCount === 0) {
            status = 'unhealthy';
          } else if (healthyCount < totalCount) {
            status = 'degraded';
          }

          return {
            status,
            message: `${healthyCount}/${totalCount} blockchain nodes healthy`,
            data: { nodes: results },
          };
        } catch (error) {
          return {
            status: 'unhealthy',
            message: error instanceof Error ? error.message : 'Blockchain node check failed',
          };
        }
      },
      interval: 60000,
    });
  }

  /**
   * Register a custom health check
   */
  registerCheck(check: {
    name: string;
    check: () => Promise<{
      status: 'healthy' | 'degraded' | 'unhealthy';
      message?: string;
      data?: any;
    }>;
    interval?: number;
  }): void {
    this.checks.set(check.name, {
      name: check.name,
      status: 'unknown',
      message: 'Not checked yet',
      lastCheck: new Date(),
    });

    Logger.info('Health check registered', {
      name: check.name,
      interval: check.interval || 30000,
    });
  }

  /**
   * Run a specific health check
   */
  async runCheck(name: string): Promise<HealthCheck | null> {
    const check = this.checks.get(name);
    if (!check) {
      return null;
    }

    try {
      const result = await check.check();
      
      check.status = result.status;
      check.message = result.message;
      check.data = result.data;
      check.lastCheck = new Date();

      Logger.debug('Health check completed', {
        name,
        status: result.status,
        message: result.message,
      });

      return check;
    } catch (error) {
      check.status = 'unhealthy';
      check.message = error instanceof Error ? error.message : 'Check failed';
      check.lastCheck = new Date();

      Logger.error('Health check failed', error as Error, { name });

      return check;
    }
  }

  /**
   * Run all health checks
   */
  async runAllChecks(): Promise<Map<string, HealthCheck>> {
    const promises = Array.from(this.checks.keys()).map(name => 
      this.runCheck(name).then(() => name)
    );

    await Promise.allSettled(promises);
    return new Map(this.checks);
  }

  /**
   * Get overall health status
   */
  getHealthStatus(): HealthStatus {
    const checks = Array.from(this.checks.values());
    
    let overallStatus: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
    let unhealthyCount = 0;
    let degradedCount = 0;

    checks.forEach(check => {
      switch (check.status) {
        case 'unhealthy':
          overallStatus = 'unhealthy';
          unhealthyCount++;
          break;
        case 'degraded':
          if (overallStatus === 'healthy') {
            overallStatus = 'degraded';
          }
          degradedCount++;
          break;
      }
    });

    return {
      status: overallStatus,
      checks: [...checks],
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Get health check by name
   */
  getCheck(name: string): HealthCheck | null {
    return this.checks.get(name) || null;
  }

  /**
   * Start periodic health checks
   */
  private startPeriodicChecks(): void {
    this.checkInterval = setInterval(async () => {
      await this.runAllChecks();
    }, 30000); // Run every 30 seconds

    Logger.info('Periodic health checks started');
  }

  /**
   * Stop periodic health checks
   */
  stopPeriodicChecks(): void {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
      Logger.info('Periodic health checks stopped');
    }
  }

  /**
   * Check HTTP endpoint health
   */
  private async checkHttpEndpoint(baseUrl: string, path: string): Promise<void> {
    const response = await axios.get(`${baseUrl}${path}`, {
      timeout: 5000,
      validateStatus: (status) => status < 500, // Accept 2xx, 3xx, 4xx
    });

    if (response.status >= 400) {
      throw new Error(`HTTP ${response.status}`);
    }
  }

  /**
   * Close health check service
   */
  async close(): Promise<void> {
    this.stopPeriodicChecks();
    
    if (this.redisClient) {
      await this.redisClient.quit();
      Logger.info('Redis connection closed for health checks');
    }

    Logger.info('Health check service closed');
  }
}

// Health check middleware
export const healthCheckMiddleware = (healthService: HealthCheckService) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/health') {
      const healthStatus = healthService.getHealthStatus();
      
      const statusCode = healthStatus.status === 'healthy' ? 200 : 
                        healthStatus.status === 'degraded' ? 200 : 503;

      res.status(statusCode).json(healthStatus);
      return;
    }

    if (req.path === '/health/ready') {
      // Readiness check - only include critical checks
      const criticalChecks = ['database', 'redis'];
      const checks = criticalChecks.map(name => healthService.getCheck(name)).filter(Boolean);
      
      const allHealthy = checks.every(check => check?.status === 'healthy');
      
      res.status(allHealthy ? 200 : 503).json({
        status: allHealthy ? 'ready' : 'not ready',
        checks: checks,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (req.path === '/health/live') {
      // Liveness check - simple ping
      res.status(200).json({
        status: 'alive',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      });
      return;
    }

    next();
  };
};

export default HealthCheckService;
