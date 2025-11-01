import ApiGatewayServer from './server';
import { Logger } from './utils/logger';
import { config } from './config';

class ApiGateway {
  private server: ApiGatewayServer;
  private isShuttingDown = false;

  constructor() {
    this.server = new ApiGatewayServer();
    this.setupGracefulShutdown();
  }

  /**
   * Initialize and start the API Gateway
   */
  async start(): Promise<void> {
    try {
      Logger.info('Initializing SOVR API Gateway...', {
        version: '1.0.0',
        environment: config.server.env,
        port: config.server.port,
        ssl: config.ssl.enabled,
      });

      // Validate configuration
      this.validateConfiguration();

      // Start the server
      await this.server.start();

      // Log successful startup
      Logger.info('SOVR API Gateway started successfully', {
        environment: config.server.env,
        port: config.server.port,
        ssl: config.ssl.enabled,
        features: {
          jwt_auth: true,
          oauth: !!config.oauth.google.clientId,
          rate_limiting: true,
          circuit_breaker: true,
          websocket: true,
          load_balancer: true,
          health_checks: true,
          metrics: config.monitoring.metricsEnabled,
          compliance_mode: config.compliance.pciDssMode,
        },
      });

    } catch (error) {
      Logger.error('Failed to start API Gateway', error as Error);
      process.exit(1);
    }
  }

  /**
   * Validate configuration
   */
  private validateConfiguration(): void {
    const requiredEnvVars = [
      'JWT_SECRET',
      'SESSION_SECRET',
      'COOKIE_SECRET',
      'ENCRYPTION_KEY',
    ];

    const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
    
    if (missingVars.length > 0) {
      Logger.error('Missing required environment variables', { missingVars });
      throw new Error(`Missing required environment variables: ${missingVars.join(', ')}`);
    }

    // Validate JWT secret length
    if (config.jwt.secret.length < 32) {
      throw new Error('JWT_SECRET must be at least 32 characters long');
    }

    // Validate encryption key
    if (config.compliance.encryptionKey.length !== 32) {
      throw new Error('ENCRYPTION_KEY must be exactly 32 characters long');
    }

    // Validate SSL configuration
    if (config.ssl.enabled) {
      if (!config.ssl.keyPath || !config.ssl.certPath) {
        throw new Error('SSL_KEY_PATH and SSL_CERT_PATH must be provided when SSL is enabled');
      }
    }

    Logger.info('Configuration validated successfully');
  }

  /**
   * Setup graceful shutdown handling
   */
  private setupGracefulShutdown(): void {
    const gracefulShutdown = async (signal: string) => {
      if (this.isShuttingDown) {
        Logger.warn('Shutdown already in progress');
        return;
      }

      this.isShuttingDown = true;
      Logger.info(`Received ${signal}, starting graceful shutdown...`);

      try {
        // Stop accepting new connections
        Logger.info('Stopping API Gateway server...');
        await this.server.stop();

        // Log shutdown completion
        Logger.info('SOVR API Gateway shut down successfully');
        process.exit(0);
      } catch (error) {
        Logger.error('Error during shutdown', error as Error);
        process.exit(1);
      }
    };

    // Handle various shutdown signals
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    
    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      Logger.error('Uncaught exception', error);
      gracefulShutdown('UNCAUGHT_EXCEPTION');
    });

    // Handle unhandled promise rejections
    process.on('unhandledRejection', (reason, promise) => {
      Logger.error('Unhandled promise rejection', new Error(reason as string), { promise });
      gracefulShutdown('UNHANDLED_REJECTION');
    });

    // Handle process warnings
    process.on('warning', (warning) => {
      Logger.warn('Process warning', { warning: warning.message, name: warning.name });
    });
  }

  /**
   * Get server instance
   */
  getServer(): ApiGatewayServer {
    return this.server;
  }
}

// Create and start the API Gateway
const apiGateway = new ApiGateway();

// Handle startup errors
process.on('warning', (warning) => {
  Logger.warn('Startup warning', { warning: warning.message });
});

process.on('error', (error) => {
  Logger.error('Process error', error);
});

// Start the gateway
apiGateway.start().catch((error) => {
  Logger.error('Failed to initialize API Gateway', error);
  process.exit(1);
});

// Export for testing and programmatic usage
export default apiGateway;
export { ApiGateway };
