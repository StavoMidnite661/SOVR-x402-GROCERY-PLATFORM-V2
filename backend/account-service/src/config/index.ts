import dotenv from 'dotenv';
import Joi from 'joi';

dotenv.config();

// Validation schema for environment variables
const envSchema = Joi.object({
  // Server
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().default(3000),
  API_VERSION: Joi.string().default('v1'),
  
  // Database
  DB_HOST: Joi.string().required(),
  DB_PORT: Joi.number().default(5432),
  DB_NAME: Joi.string().required(),
  DB_USER: Joi.string().required(),
  DB_PASSWORD: Joi.string().required(),
  DB_SSL: Joi.boolean().default(false),
  DB_POOL_MIN: Joi.number().default(5),
  DB_POOL_MAX: Joi.number().default(20),
  DB_POOL_ACQUIRE_TIMEOUT: Joi.number().default(30000),
  DB_POOL_IDLE_TIMEOUT: Joi.number().default(300000),
  
  // Redis
  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().default(6379),
  REDIS_PASSWORD: Joi.string().allow(''),
  REDIS_DB: Joi.number().default(0),
  REDIS_KEY_PREFIX: Joi.string().default('account_service:'),
  REDIS_TTL_SECONDS: Joi.number().default(3600),
  
  // JWT
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().default('24h'),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),
  
  // Blockchain
  ETH_RPC_URL: Joi.string().uri().required(),
  ETH_WS_URL: Joi.string().uri().required(),
  POLYGON_RPC_URL: Joi.string().uri().required(),
  POLYGON_WS_URL: Joi.string().uri().required(),
  BSC_RPC_URL: Joi.string().uri().required(),
  BSC_WS_URL: Joi.string().uri().required(),
  CHAIN_CONFIRMATIONS: Joi.number().default(12),
  BLOCK_FINALITY_DELAY: Joi.number().default(5),
  
  // Service URLs
  COMPLIANCE_SERVICE_URL: Joi.string().uri().required(),
  NOTIFICATION_SERVICE_URL: Joi.string().uri().required(),
  AUDIT_SERVICE_URL: Joi.string().uri().required(),
  
  // WebSocket
  WS_MAX_CONNECTIONS: Joi.number().default(10000),
  WS_HEARTBEAT_INTERVAL: Joi.number().default(30000),
  WS_HEARTBEAT_TIMEOUT: Joi.number().default(10000),
  WS_MAX_PAYLOAD_SIZE: Joi.number().default(1048576),
  
  // Security
  BCRYPT_ROUNDS: Joi.number().default(12),
  RATE_LIMIT_WINDOW_MS: Joi.number().default(900000),
  RATE_LIMIT_MAX_REQUESTS: Joi.number().default(100),
  MAX_LOGIN_ATTEMPTS: Joi.number().default(5),
  LOCKOUT_TIME_MINUTES: Joi.number().default(30),
  
  // Logging
  LOG_LEVEL: Joi.string().valid('error', 'warn', 'info', 'debug').default('info'),
  LOG_MAX_SIZE: Joi.string().default('10m'),
  LOG_MAX_FILES: Joi.number().default(14),
  LOG_DATE_PATTERN: Joi.string().default('YYYY-MM-DD'),
  LOG_LOGGER_SERVICE_NAME: Joi.string().default('account-service'),
  
  // Monitoring
  METRICS_PORT: Joi.number().default(9090),
  HEALTH_CHECK_INTERVAL: Joi.number().default(30000),
  METRICS_ENABLED: Joi.boolean().default(true),
  
  // Event Sourcing
  EVENT_STORE_REDIS_URL: Joi.string().uri().required(),
  EVENT_STORE_DB: Joi.number().default(1),
  AGGREGATE_SNAPSHOT_FREQUENCY: Joi.number().default(100),
  EVENT_RETENTION_DAYS: Joi.number().default(2555), // 7 years
  
  // Multi-wallet
  MAX_WALLETS_PER_USER: Joi.number().default(10),
  WALLET_NAMING_PATTERN: Joi.string().default('user-{userId}-{index}'),
  DEFAULT_CHAIN: Joi.string().default('ethereum'),
  
  // Compliance
  AML_CHECK_ENABLED: Joi.boolean().default(true),
  KYC_REQUIRED: Joi.boolean().default(true),
  SANCTIONS_SCREENING_ENABLED: Joi.boolean().default(true),
  TRAVEL_RULE_THRESHOLD: Joi.number().default(10000),
  COMPLIANCE_CACHE_TTL: Joi.number().default(86400),
  
  // BigNumber
  PRECISION_DECIMALS: Joi.number().default(18),
  ROUNDING_MODE: Joi.string().valid('ROUND_HALF_UP', 'ROUND_HALF_DOWN', 'ROUND_HALF_EVEN').default('ROUND_HALF_UP'),
  MAX_AMOUNT: Joi.string().default('999999999999999999999999999999')
}).unknown(true);

const { error, value: envVars } = envSchema.validate(process.env);

if (error) {
  throw new Error(`Environment validation error: ${error.message}`);
}

export const config = {
  server: {
    env: envVars.NODE_ENV,
    port: envVars.PORT,
    apiVersion: envVars.API_VERSION
  },
  
  database: {
    host: envVars.DB_HOST,
    port: envVars.DB_PORT,
    name: envVars.DB_NAME,
    user: envVars.DB_USER,
    password: envVars.DB_PASSWORD,
    ssl: envVars.DB_SSL,
    pool: {
      min: envVars.DB_POOL_MIN,
      max: envVars.DB_POOL_MAX,
      acquireTimeoutMillis: envVars.DB_POOL_ACQUIRE_TIMEOUT,
      idleTimeoutMillis: envVars.DB_POOL_IDLE_TIMEOUT
    }
  },
  
  redis: {
    host: envVars.REDIS_HOST,
    port: envVars.REDIS_PORT,
    password: envVars.REDIS_PASSWORD,
    db: envVars.REDIS_DB,
    keyPrefix: envVars.REDIS_KEY_PREFIX,
    ttlSeconds: envVars.REDIS_TTL_SECONDS
  },
  
  jwt: {
    secret: envVars.JWT_SECRET,
    expiresIn: envVars.JWT_EXPIRES_IN,
    refreshSecret: envVars.JWT_REFRESH_SECRET,
    refreshExpiresIn: envVars.JWT_REFRESH_EXPIRES_IN
  },
  
  blockchain: {
    networks: {
      ethereum: {
        rpc: envVars.ETH_RPC_URL,
        ws: envVars.ETH_WS_URL
      },
      polygon: {
        rpc: envVars.POLYGON_RPC_URL,
        ws: envVars.POLYGON_WS_URL
      },
      bsc: {
        rpc: envVars.BSC_RPC_URL,
        ws: envVars.BSC_WS_URL
      }
    },
    confirmations: envVars.CHAIN_CONFIRMATIONS,
    finalityDelay: envVars.BLOCK_FINALITY_DELAY
  },
  
  services: {
    compliance: envVars.COMPLIANCE_SERVICE_URL,
    notification: envVars.NOTIFICATION_SERVICE_URL,
    audit: envVars.AUDIT_SERVICE_URL
  },
  
  websocket: {
    maxConnections: envVars.WS_MAX_CONNECTIONS,
    heartbeatInterval: envVars.WS_HEARTBEAT_INTERVAL,
    heartbeatTimeout: envVars.WS_HEARTBEAT_TIMEOUT,
    maxPayloadSize: envVars.WS_MAX_PAYLOAD_SIZE
  },
  
  security: {
    bcryptRounds: envVars.BCRYPT_ROUNDS,
    rateLimit: {
      windowMs: envVars.RATE_LIMIT_WINDOW_MS,
      maxRequests: envVars.RATE_LIMIT_MAX_REQUESTS
    },
    maxLoginAttempts: envVars.MAX_LOGIN_ATTEMPTS,
    lockoutTimeMinutes: envVars.LOCKOUT_TIME_MINUTES
  },
  
  logging: {
    level: envVars.LOG_LEVEL,
    maxSize: envVars.LOG_MAX_SIZE,
    maxFiles: envVars.LOG_MAX_FILES,
    datePattern: envVars.LOG_DATE_PATTERN,
    serviceName: envVars.LOG_LOGGER_SERVICE_NAME
  },
  
  monitoring: {
    metricsPort: envVars.METRICS_PORT,
    healthCheckInterval: envVars.HEALTH_CHECK_INTERVAL,
    metricsEnabled: envVars.METRICS_ENABLED
  },
  
  eventSourcing: {
    redisUrl: envVars.EVENT_STORE_REDIS_URL,
    db: envVars.EVENT_STORE_DB,
    snapshotFrequency: envVars.AGGREGATE_SNAPSHOT_FREQUENCY,
    retentionDays: envVars.EVENT_RETENTION_DAYS
  },
  
  wallet: {
    maxWalletsPerUser: envVars.MAX_WALLETS_PER_USER,
    namingPattern: envVars.WALLET_NAMING_PATTERN,
    defaultChain: envVars.DEFAULT_CHAIN
  },
  
  compliance: {
    amlCheckEnabled: envVars.AML_CHECK_ENABLED,
    kycRequired: envVars.KYC_REQUIRED,
    sanctionsScreeningEnabled: envVars.SANCTIONS_SCREENING_ENABLED,
    travelRuleThreshold: envVars.TRAVEL_RULE_THRESHOLD,
    cacheTtl: envVars.COMPLIANCE_CACHE_TTL
  },
  
  bigNumber: {
    precision: envVars.PRECISION_DECIMALS,
    roundingMode: envVars.ROUNDING_MODE,
    maxAmount: envVars.MAX_AMOUNT
  }
} as const;

export type Config = typeof config;
