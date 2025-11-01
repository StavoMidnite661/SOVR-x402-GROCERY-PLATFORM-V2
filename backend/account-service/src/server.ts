import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { json, urlencoded } from 'express';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yamljs';

import { config } from './config';
import { logger } from './database/logger';
import { checkDatabaseHealth } from './database/connection';
import { checkRedisHealth } from './database/redis';

import { accountRoutes } from './routes/account.routes';
import { walletRoutes } from './routes/wallet.routes';
import { transactionRoutes } from './routes/transaction.routes';
import { userRoutes } from './routes/user.routes';
import { healthRoutes } from './routes/health.routes';
import { complianceRoutes } from './routes/compliance.routes';

import { errorHandler } from './middleware/error-handler';
import { requestLogger } from './middleware/request-logger';
import { authMiddleware } from './middleware/auth';
import { validationMiddleware } from './middleware/validation';

import { webSocketService } from './services/websocket.service';
import { blockchainService } from './blockchain/blockchain.service';

const app = express();
const PORT = config.server.port;

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
}));

// CORS configuration
app.use(cors({
  origin: process.env.NODE_ENV === 'production' 
    ? ['https://yourdomain.com'] 
    : ['http://localhost:3000', 'http://localhost:3001'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID']
}));

// Compression
app.use(compression());

// Body parsing
app.use(json({ 
  limit: '10mb',
  verify: (req: any, res, buf) => {
    // Store raw body for signature verification if needed
    req.rawBody = buf;
  }
}));
app.use(urlencoded({ extended: true, limit: '10mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: config.security.rateLimit.windowMs,
  max: config.security.rateLimit.maxRequests,
  message: {
    error: 'Too many requests',
    message: 'Rate limit exceeded. Please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    logger.warn('Rate limit exceeded', {
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      path: req.path
    });
    res.status(429).json({
      error: 'RATE_LIMIT_EXCEEDED',
      message: 'Rate limit exceeded. Please try again later.'
    });
  }
});

app.use('/api/', limiter);

// Request logging
app.use(requestLogger);

// Health check routes (before auth)
app.use('/api/health', healthRoutes);

// Swagger documentation
if (config.server.env === 'development') {
  const swaggerDocument = YAML.load('./swagger.yaml');
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}

// API routes
app.use('/api/users', authMiddleware, userRoutes);
app.use('/api/accounts', authMiddleware, accountRoutes);
app.use('/api/wallets', authMiddleware, walletRoutes);
app.use('/api/transactions', authMiddleware, transactionRoutes);
app.use('/api/compliance', authMiddleware, complianceRoutes);

// Error handling
app.use(errorHandler);

// Health check endpoint for load balancers
app.get('/health', async (req, res) => {
  try {
    const [dbHealthy, redisHealthy] = await Promise.all([
      checkDatabaseHealth(),
      checkRedisHealth()
    ]);

    res.status(dbHealthy && redisHealthy ? 200 : 503).json({
      status: dbHealthy && redisHealthy ? 'healthy' : 'unhealthy',
      timestamp: new Date().toISOString(),
      services: {
        database: dbHealthy ? 'healthy' : 'unhealthy',
        redis: redisHealthy ? 'healthy' : 'unhealthy',
        blockchain: await blockchainService.healthCheck().catch(() => false) ? 'healthy' : 'unhealthy'
      },
      uptime: process.uptime()
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      error: error instanceof Error ? error.message : 'Unknown error',
      timestamp: new Date().toISOString()
    });
  }
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: `Route ${req.originalUrl} not found`
  });
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, starting graceful shutdown');
  await gracefulShutdown();
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, starting graceful shutdown');
  await gracefulShutdown();
});

async function gracefulShutdown() {
  try {
    // Close WebSocket server
    await webSocketService.close();
    
    // Close blockchain connections
    await blockchainService.close();
    
    // Wait for existing requests to complete
    setTimeout(() => {
      logger.info('Forcing shutdown after timeout');
      process.exit(0);
    }, 10000);
    
    process.exit(0);
  } catch (error) {
    logger.error('Error during shutdown', {
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    process.exit(1);
  }
}

// Start server
const server = app.listen(PORT, () => {
  logger.info(`Account Management Service started`, {
    port: PORT,
    environment: config.server.env,
    apiVersion: config.server.apiVersion
  });
  logger.info(`Swagger documentation available at http://localhost:${PORT}/api/docs`);
});

// Export for testing
export default app;
