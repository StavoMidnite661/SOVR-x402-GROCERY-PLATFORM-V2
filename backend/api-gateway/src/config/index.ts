import dotenv from 'dotenv';
import Joi from 'joi';

// Load environment variables
dotenv.config();

// Configuration schema validation
const configSchema = Joi.object({
  // Server Configuration
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().default(8080),
  HOST: Joi.string().default('localhost'),

  // JWT Configuration
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().default('24h'),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),
  JWT_ISSUER: Joi.string().default('sovr-auth'),
  JWT_AUDIENCE: Joi.string().default('sovr-api'),

  // OAuth Configuration
  GOOGLE_CLIENT_ID: Joi.string().optional(),
  GOOGLE_CLIENT_SECRET: Joi.string().optional(),
  GOOGLE_CALLBACK_URL: Joi.string().optional(),

  // Rate Limiting Configuration
  RATE_LIMIT_WINDOW_MS: Joi.number().default(900000), // 15 minutes
  RATE_LIMIT_MAX_REQUESTS: Joi.number().default(100),
  RATE_LIMIT_BURST_LIMIT: Joi.number().default(10),
  RATE_LIMIT_REDIS_URL: Joi.string().default('redis://localhost:6379'),

  // Redis Configuration
  REDIS_URL: Joi.string().default('redis://localhost:6379'),
  REDIS_PASSWORD: Joi.string().allow('').optional(),

  // Database Configuration
  DATABASE_URL: Joi.string().required(),

  // TLS/SSL Configuration
  SSL_ENABLED: Joi.boolean().default(true),
  SSL_KEY_PATH: Joi.string().optional(),
  SSL_CERT_PATH: Joi.string().optional(),
  SSL_CA_PATH: Joi.string().optional(),

  // Circuit Breaker Configuration
  CIRCUIT_BREAKER_TIMEOUT: Joi.number().default(30000),
  CIRCUIT_BREAKER_ERROR_THRESHOLD: Joi.number().default(10),
  CIRCUIT_BREAKER_RESET_TIMEOUT: Joi.number().default(60000),

  // Logging Configuration
  LOG_LEVEL: Joi.string().valid('error', 'warn', 'info', 'debug').default('info'),
  LOG_DIR: Joi.string().default('./logs'),

  // API Versioning
  DEFAULT_API_VERSION: Joi.string().default('v1'),
  SUPPORTED_API_VERSIONS: Joi.string().default('v1'),

  // Service Discovery
  SERVICE_DISCOVERY_ENABLED: Joi.boolean().default(false),
  SERVICE_REGISTRY_URL: Joi.string().optional(),

  // Load Balancer Configuration
  LOAD_BALANCER_STRATEGY: Joi.string().valid('round-robin', 'least-connections', 'ip-hash').default('round-robin'),
  HEALTH_CHECK_INTERVAL: Joi.number().default(30000),

  // WebSocket Configuration
  WS_MAX_CONNECTIONS: Joi.number().default(1000),
  WS_HEARTBEAT_INTERVAL: Joi.number().default(30000),
  WS_MAX_PAYLOAD_SIZE: Joi.number().default(1048576), // 1MB

  // CORS Configuration
  CORS_ORIGINS: Joi.string().default('http://localhost:3000'),
  CORS_CREDENTIALS: Joi.boolean().default(true),

  // Security Configuration
  BCRYPT_ROUNDS: Joi.number().default(12),
  SESSION_SECRET: Joi.string().min(32).required(),
  COOKIE_SECRET: Joi.string().min(32).required(),

  // Monitoring Configuration
  PROMETHEUS_PORT: Joi.number().default(9090),
  HEALTH_CHECK_TIMEOUT: Joi.number().default(5000),
  METRICS_ENABLED: Joi.boolean().default(true),

  // Compliance Configuration
  PCI_DSS_MODE: Joi.boolean().default(true),
  AUDIT_LOG_RETENTION_DAYS: Joi.number().default(2555), // 7 years
  ENCRYPTION_KEY: Joi.string().length(32).required(),

  // Blockchain Configuration
  WEB3_PROVIDER_URL: Joi.string().optional(),
  BLOCKCHAIN_SYNC_INTERVAL: Joi.number().default(30000),

  // Notification Configuration
  EMAIL_SERVICE_URL: Joi.string().optional(),
  NOTIFICATION_RETRY_ATTEMPTS: Joi.number().default(3),
}).unknown(true);

const { error, value } = configSchema.validate(process.env);

if (error) {
  throw new Error(`Configuration validation error: ${error.message}`);
}

export const config = {
  server: {
    env: value.NODE_ENV,
    port: value.PORT,
    host: value.HOST,
  },
  jwt: {
    secret: value.JWT_SECRET,
    expiresIn: value.JWT_EXPIRES_IN,
    refreshExpiresIn: value.JWT_REFRESH_EXPIRES_IN,
    issuer: value.JWT_ISSUER,
    audience: value.JWT_AUDIENCE,
  },
  oauth: {
    google: {
      clientId: value.GOOGLE_CLIENT_ID,
      clientSecret: value.GOOGLE_CLIENT_SECRET,
      callbackURL: value.GOOGLE_CALLBACK_URL,
    },
  },
  rateLimit: {
    windowMs: value.RATE_LIMIT_WINDOW_MS,
    maxRequests: value.RATE_LIMIT_MAX_REQUESTS,
    burstLimit: value.RATE_LIMIT_BURST_LIMIT,
    redisUrl: value.RATE_LIMIT_REDIS_URL,
  },
  redis: {
    url: value.REDIS_URL,
    password: value.REDIS_PASSWORD,
  },
  database: {
    url: value.DATABASE_URL,
  },
  ssl: {
    enabled: value.SSL_ENABLED,
    keyPath: value.SSL_KEY_PATH,
    certPath: value.SSL_CERT_PATH,
    caPath: value.SSL_CA_PATH,
  },
  circuitBreaker: {
    timeout: value.CIRCUIT_BREAKER_TIMEOUT,
    errorThreshold: value.CIRCUIT_BREAKER_ERROR_THRESHOLD,
    resetTimeout: value.CIRCUIT_BREAKER_RESET_TIMEOUT,
  },
  logging: {
    level: value.LOG_LEVEL,
    dir: value.LOG_DIR,
  },
  api: {
    defaultVersion: value.DEFAULT_API_VERSION,
    supportedVersions: value.SUPPORTED_API_VERSIONS.split(','),
  },
  serviceDiscovery: {
    enabled: value.SERVICE_DISCOVERY_ENABLED,
    registryUrl: value.SERVICE_REGISTRY_URL,
  },
  loadBalancer: {
    strategy: value.LOAD_BALANCER_STRATEGY,
    healthCheckInterval: value.HEALTH_CHECK_INTERVAL,
  },
  websocket: {
    maxConnections: value.WS_MAX_CONNECTIONS,
    heartbeatInterval: value.WS_HEARTBEAT_INTERVAL,
    maxPayloadSize: value.WS_MAX_PAYLOAD_SIZE,
  },
  cors: {
    origins: value.CORS_ORIGINS.split(','),
    credentials: value.CORS_CREDENTIALS,
  },
  security: {
    bcryptRounds: value.BCRYPT_ROUNDS,
    sessionSecret: value.SESSION_SECRET,
    cookieSecret: value.COOKIE_SECRET,
  },
  monitoring: {
    prometheusPort: value.PROMETHEUS_PORT,
    healthCheckTimeout: value.HEALTH_CHECK_TIMEOUT,
    metricsEnabled: value.METRICS_ENABLED,
  },
  compliance: {
    pciDssMode: value.PCI_DSS_MODE,
    auditLogRetentionDays: value.AUDIT_LOG_RETENTION_DAYS,
    encryptionKey: value.ENCRYPTION_KEY,
  },
  blockchain: {
    providerUrl: value.WEB3_PROVIDER_URL,
    syncInterval: value.BLOCKCHAIN_SYNC_INTERVAL,
  },
  notification: {
    emailServiceUrl: value.EMAIL_SERVICE_URL,
    retryAttempts: value.NOTIFICATION_RETRY_ATTEMPTS,
  },
} as const;

export default config;
