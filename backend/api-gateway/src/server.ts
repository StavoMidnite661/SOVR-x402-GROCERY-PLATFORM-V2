import express, { Express, Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import hpp from 'hpp';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import { createProxyMiddleware } from 'http-proxy-middleware';
import fs from 'fs';
import https from 'https';
import http from 'http';
import { Server as SocketServer } from 'http';
import Joi from 'joi';

import { config } from '@/config';
import { Logger } from '@/utils/logger';
import { WebSocketManager } from '@/services/websocket.service';
import { LoadBalancerService } from '@/services/load-balancer.service';
import { CircuitBreakerService } from '@/services/circuit-breaker.service';
import { HealthCheckService } from '@/services/health-check.service';
import { MetricsService, metricsMiddleware } from '@/services/metrics.service';

// Middlewares
import { authenticate } from '@/middleware/auth.middleware';
import { authorize } from '@/middleware/authorization.middleware';
import { defaultRateLimit } from '@/middleware/rate-limit.middleware';
import { validate } from '@/middleware/validation.middleware';
import { schemas } from '@/middleware/validation.middleware';
import { requestLogger, securityLogger, performanceLogger, auditLogger } from '@/middleware/logging.middleware';
import { apiVersioning } from '@/middleware/versioning.middleware';

// Controllers
import AuthController from '@/controllers/auth.controller';

export class ApiGatewayServer {
  private app: Express;
  private server: http.Server | https.Server;
  private wsManager: WebSocketManager;
  private loadBalancer: LoadBalancerService;
  private circuitBreaker: CircuitBreakerService;
  private healthCheckService: HealthCheckService;
  private metricsService: MetricsService;
  private io: SocketServer | null = null;

  constructor() {
    this.app = express();
    this.server = this.createServer();
    this.wsManager = new WebSocketManager(this.server);
    this.loadBalancer = new LoadBalancerService();
    this.circuitBreaker = new CircuitBreakerService();
    this.healthCheckService = new HealthCheckService();
    this.metricsService = new MetricsService();

    this.setupMiddleware();
    this.setupRoutes();
    this.setupServiceRegistry();
  }

  /**
   * Create HTTP/HTTPS server
   */
  private createServer(): http.Server | https.Server {
    if (config.ssl.enabled && config.ssl.keyPath && config.ssl.certPath) {
      try {
        const privateKey = fs.readFileSync(config.ssl.keyPath, 'utf8');
        const certificate = fs.readFileSync(config.ssl.certPath, 'utf8');
        const credentials = { key: privateKey, cert: certificate };

        const httpsServer = https.createServer(credentials, this.app);
        Logger.info('HTTPS server created with SSL');
        return httpsServer;
      } catch (error) {
        Logger.error('Failed to load SSL certificates', error as Error);
        Logger.warn('Falling back to HTTP server');
      }
    }

    const httpServer = http.createServer(this.app);
    Logger.info('HTTP server created');
    return httpServer;
  }

  /**
   * Setup Express middleware
   */
  private setupMiddleware(): void {
    // Security middleware
    this.app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'", "wss:", "ws:"],
        },
      },
      hsts: config.ssl.enabled ? {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      } : false,
    }));

    // CORS configuration
    this.app.use(cors({
      origin: config.cors.origins,
      credentials: config.cors.credentials,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Request-ID',
        'X-API-Key',
        'X-Version',
        'X-Signature',
        'X-Timestamp',
      ],
      exposedHeaders: [
        'X-Request-ID',
        'X-RateLimit-Limit',
        'X-RateLimit-Remaining',
        'X-RateLimit-Reset',
        'X-API-Version',
      ],
    }));

    // Request parsing
    this.app.use(compression());
    this.app.use(hpp()); // HTTP Parameter Pollution protection
    this.app.use(cookieParser(config.security.cookieSecret));
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Session management
    this.app.use(session({
      secret: config.security.sessionSecret,
      resave: false,
      saveUninitialized: false,
      cookie: {
        secure: config.ssl.enabled,
        httpOnly: true,
        maxAge: 24 * 60 * 60 * 1000, // 24 hours
      },
    }));

    // Logging middleware
    this.app.use(requestLogger);
    this.app.use(securityLogger);
    this.app.use(performanceLogger);
    this.app.use(auditLogger);

    // Request ID middleware
    this.app.use((req, res, next) => {
      const requestId = req.headers['x-request-id'] as string;
      if (requestId) {
        res.set('X-Request-ID', requestId);
      }
      next();
    });

    // API versioning middleware
    this.app.use(apiVersioning);

    // Metrics middleware
    this.app.use(metricsMiddleware(this.metricsService));

    // Global error handler
    this.app.use(this.errorHandler.bind(this));

    // Request timeout
    this.app.use((req, res, next) => {
      res.setTimeout(config.circuitBreaker.timeout, () => {
        res.status(408).json({
          status: {
            code: 408,
            message: 'Request timeout',
            success: false,
          },
          error: {
            code: 'REQUEST_TIMEOUT',
            message: 'Request processing timeout',
          },
          metadata: {
            requestId: req.headers['x-request-id'],
            timestamp: new Date().toISOString(),
            version: config.api.defaultVersion,
          },
        });
      });
      next();
    });
  }

  /**
   * Setup API routes
   */
  private setupRoutes(): void {
    const router = express.Router();

    // Public routes (no authentication required)
    router.post('/auth/login', 
      defaultRateLimit,
      validate({ body: schemas.email.keys({ password: Joi.string().required() }) }),
      AuthController.login
    );

    router.post('/auth/refresh', 
      defaultRateLimit,
      AuthController.refreshToken
    );

    router.post('/auth/forgot-password', 
      defaultRateLimit,
      AuthController.forgotPassword
    );

    router.post('/auth/reset-password', 
      defaultRateLimit,
      AuthController.resetPassword
    );

    // Health check routes
    router.get('/health', (req, res) => {
      const healthStatus = this.healthCheckService.getHealthStatus();
      const statusCode = healthStatus.status === 'healthy' ? 200 : 503;
      res.status(statusCode).json(healthStatus);
    });

    router.get('/health/ready', (req, res) => {
      const healthStatus = this.healthCheckService.getHealthStatus();
      const criticalServices = ['database', 'redis'];
      const isReady = criticalServices.every(service => 
        healthStatus.checks.find(c => c.name === service)?.status === 'healthy'
      );
      res.status(isReady ? 200 : 503).json({
        status: isReady ? 'ready' : 'not ready',
        timestamp: new Date().toISOString(),
      });
    });

    router.get('/health/live', (req, res) => {
      res.status(200).json({
        status: 'alive',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      });
    });

    // Metrics endpoint
    if (config.monitoring.metricsEnabled) {
      router.get('/metrics', async (req, res) => {
        try {
          const metrics = await this.metricsService.generateMetrics();
          res.set('Content-Type', 'text/plain');
          res.send(metrics);
        } catch (error) {
          res.status(500).send('# Failed to generate metrics\n');
        }
      });
    }

    // API version info
    router.get('/version', (req, res) => {
      res.json({
        version: config.api.defaultVersion,
        supportedVersions: config.api.supportedVersions,
        environment: config.server.env,
        timestamp: new Date().toISOString(),
      });
    });

    // Protected routes (authentication required)
    router.post('/auth/logout', 
      authenticate(),
      defaultRateLimit,
      AuthController.logout
    );

    router.get('/profile', 
      authenticate(),
      authorize({ roles: ['user', 'admin'] }),
      (req, res) => {
        const user = (req as any).user;
        res.json({
          status: {
            code: 200,
            message: 'Profile retrieved',
            success: true,
          },
          data: {
            id: user.sub,
            email: user.email,
            roles: user.roles,
            kyc_level: user.kyc_level,
            risk_score: user.risk_score,
          },
          metadata: {
            requestId: req.headers['x-request-id'],
            timestamp: new Date().toISOString(),
            version: req.headers['x-version'] as string || config.api.defaultVersion,
          },
        });
      }
    );

    // Proxy routes for microservices
    router.use('/api/v1/account/*', this.createProxyRoute('account-service'));
    router.use('/api/v1/transaction/*', this.createProxyRoute('transaction-service'));
    router.use('/api/v1/wallet/*', this.createProxyRoute('wallet-service'));
    router.use('/api/v1/blockchain/*', this.createProxyRoute('blockchain-service'));

    // Mount router
    this.app.use('/api', router);

    // 404 handler
    this.app.use('*', (req, res) => {
      res.status(404).json({
        status: {
          code: 404,
          message: 'Endpoint not found',
          success: false,
        },
        error: {
          code: 'ENDPOINT_NOT_FOUND',
          message: `The endpoint ${req.method} ${req.originalUrl} does not exist`,
        },
        metadata: {
          requestId: req.headers['x-request-id'],
          timestamp: new Date().toISOString(),
          version: config.api.defaultVersion,
        },
      });
    });
  }

  /**
   * Create proxy route for microservices
   */
  private createProxyRoute(serviceName: string) {
    return createProxyMiddleware({
      target: 'http://localhost:3001', // Default fallback
      changeOrigin: true,
      pathRewrite: {
        [`^/api/v1/${serviceName.split('-')[0]}`]: '/', // Remove service prefix
      },
      onProxyReq: (proxyReq, req) => {
        // Add tracing headers
        proxyReq.setHeader('X-Request-ID', req.headers['x-request-id']);
        proxyReq.setHeader('X-User-ID', (req as any).user?.sub);
        proxyReq.setHeader('X-User-Roles', (req as any).user?.roles?.join(','));
        
        // Add timeout
        proxyReq.setTimeout(config.circuitBreaker.timeout);
      },
      onError: (err, req, res) => {
        Logger.error('Proxy error', err, { service: serviceName, url: req.url });
        
        if (!res.headersSent) {
          res.status(502).json({
            status: {
              code: 502,
              message: 'Bad Gateway',
              success: false,
            },
            error: {
              code: 'SERVICE_UNAVAILABLE',
              message: `Service ${serviceName} is temporarily unavailable`,
            },
            metadata: {
              requestId: req.headers['x-request-id'],
              timestamp: new Date().toISOString(),
              version: config.api.defaultVersion,
            },
          });
        }
      },
    });
  }

  /**
   * Setup service registry with sample services
   */
  private setupServiceRegistry(): void {
    // Register sample services for load balancing
    this.loadBalancer.registerService('account-service', [
      {
        id: 'account-1',
        name: 'Account Service',
        host: 'localhost',
        port: 3001,
        weight: 1,
        metadata: { version: '1.0.0' },
      },
      {
        id: 'account-2',
        name: 'Account Service',
        host: 'localhost',
        port: 3002,
        weight: 1,
        metadata: { version: '1.0.0' },
      },
    ]);

    this.loadBalancer.registerService('transaction-service', [
      {
        id: 'tx-1',
        name: 'Transaction Service',
        host: 'localhost',
        port: 3011,
        weight: 1,
        metadata: { version: '1.0.0' },
      },
    ]);
  }

  /**
   * Global error handler
   */
  private errorHandler(error: Error, req: Request, res: Response, next: NextFunction): void {
    Logger.error('Unhandled error', error, {
      url: req.originalUrl,
      method: req.method,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    // Don't leak error details in production
    const isDevelopment = config.server.env === 'development';

    res.status(500).json({
      status: {
        code: 500,
        message: 'Internal server error',
        success: false,
      },
      error: {
        code: 'INTERNAL_ERROR',
        message: isDevelopment ? error.message : 'An unexpected error occurred',
        details: isDevelopment ? { stack: error.stack } : undefined,
      },
      metadata: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
        version: config.api.defaultVersion,
      },
    });
  }

  /**
   * Start the server
   */
  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server.listen(config.server.port, config.server.host, () => {
        Logger.info(`API Gateway server started`, {
          host: config.server.host,
          port: config.server.port,
          ssl: config.ssl.enabled,
          environment: config.server.env,
        });
        resolve();
      });

      this.server.on('error', (error) => {
        Logger.error('Server error', error);
        reject(error);
      });
    });
  }

  /**
   * Stop the server
   */
  async stop(): Promise<void> {
    return new Promise((resolve) => {
      this.server.close(() => {
        Logger.info('API Gateway server stopped');
        
        // Cleanup services
        this.wsManager.close();
        this.loadBalancer.close();
        this.healthCheckService.close();
        
        resolve();
      });
    });
  }

  /**
   * Get Express app instance
   */
  getApp(): Express {
    return this.app;
  }
}

export default ApiGatewayServer;
