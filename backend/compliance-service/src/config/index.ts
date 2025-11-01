import dotenv from 'dotenv';
import * as path from 'path';

dotenv.config();

export interface ComplianceConfig {
  server: ServerConfig;
  database: DatabaseConfig;
  redis: RedisConfig;
  jwt: JWTConfig;
  apis: APIConfig;
  compliance: ComplianceRulesConfig;
  audit: AuditConfig;
  security: SecurityConfig;
  monitoring: MonitoringConfig;
}

export interface ServerConfig {
  port: number;
  environment: 'development' | 'production' | 'test';
  apiVersion: string;
  requestTimeout: number;
  maxRequestSize: string;
}

export interface DatabaseConfig {
  host: string;
  port: number;
  name: string;
  user: string;
  password: string;
  ssl: boolean;
  pool: {
    min: number;
    max: number;
    idle: number;
    acquire: number;
  };
}

export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
  db: number;
  keyPrefix: string;
}

export interface JWTConfig {
  secret: string;
  expiresIn: string;
  algorithm: string;
  issuer: string;
  audience: string;
}

export interface APIConfig {
  external: ExternalAPIConfig;
  internal: InternalAPIConfig;
}

export interface ExternalAPIConfig {
  sanctions: {
    endpoint: string;
    apiKey: string;
    timeout: number;
    retryAttempts: number;
  };
  aml: {
    endpoint: string;
    apiKey: string;
    timeout: number;
    retryAttempts: number;
  };
  kyc: {
    endpoint: string;
    apiKey: string;
    timeout: number;
    retryAttempts: number;
  };
  fincen: {
    endpoint: string;
    apiKey: string;
    timeout: number;
    retryAttempts: number;
  };
  fca: {
    endpoint: string;
    apiKey: string;
    timeout: number;
    retryAttempts: number;
  };
  ml: {
    endpoint: string;
    apiKey: string;
    timeout: number;
    retryAttempts: number;
  };
}

export interface InternalAPIConfig {
  baseUrl: string;
  timeout: number;
  retryAttempts: number;
  rateLimit: {
    requests: number;
    windowMs: number;
  };
}

export interface ComplianceRulesConfig {
  pci: PCIConfig;
  aml: AMLConfig;
  fincen: FinCENConfig;
  fca: FCAConfig;
  sanctions: SanctionsConfig;
  monitoring: MonitoringRulesConfig;
}

export interface PCIConfig {
  enabled: boolean;
  encryption: {
    algorithm: string;
    keyLength: number;
  };
  requirements: {
    encryption: boolean;
    accessControl: boolean;
    networkSecurity: boolean;
    vulnerabilityManagement: boolean;
  };
}

export interface AMLConfig {
  enabled: boolean;
  thresholds: {
    ctr: number;
    sar: number;
    highRisk: number;
    mediumRisk: number;
  };
  monitoring: {
    frequency: {
      high: number;
      medium: number;
      low: number;
    };
    patterns: {
      structuring: boolean;
      layering: boolean;
      smurfing: boolean;
    };
  };
}

export interface FinCENConfig {
  enabled: boolean;
  thresholds: {
    ctr: number;
    sar: number;
    travelRule: number;
  };
  reporting: {
    ctrDays: number;
    sarDays: number;
  };
}

export interface FCAConfig {
  enabled: boolean;
  firmReferenceNumber: string;
  submissionFrequency: string;
  requirements: string[];
}

export interface SanctionsConfig {
  enabled: boolean;
  lists: {
    ofac: boolean;
    un: boolean;
    eu: boolean;
    uk: boolean;
  };
  thresholds: {
    exactMatch: number;
    highSimilarity: number;
    mediumSimilarity: number;
    lowSimilarity: number;
  };
  updateFrequency: {
    daily: string[];
    weekly: string[];
    monthly: string[];
  };
}

export interface MonitoringRulesConfig {
  enabled: boolean;
  patterns: {
    velocity: boolean;
    geographic: boolean;
    behavioral: boolean;
    timeBased: boolean;
  };
  mlScoring: {
    enabled: boolean;
    modelEndpoint: string;
    fallbackToRules: boolean;
  };
}

export interface AuditConfig {
  enabled: boolean;
  level: 'error' | 'warn' | 'info' | 'debug';
  retention: {
    days: number;
    maxSize: string;
    compression: boolean;
  };
  encryption: {
    enabled: boolean;
    algorithm: string;
    keyRotation: number; // days
  };
  storage: {
    type: 'file' | 'database' | 'cloud';
    config: Record<string, any>;
  };
}

export interface SecurityConfig {
  cors: {
    origin: string[];
    credentials: boolean;
  };
  helmet: {
    contentSecurityPolicy: boolean;
    hsts: boolean;
    xssFilter: boolean;
  };
  rateLimit: {
    windowMs: number;
    max: number;
    skipSuccessfulRequests: boolean;
  };
  encryption: {
    algorithm: string;
    keyDerivation: string;
  };
}

export interface MonitoringConfig {
  healthCheck: {
    enabled: boolean;
    interval: number;
    endpoints: string[];
  };
  metrics: {
    enabled: boolean;
    endpoint: string;
    collectionInterval: number;
  };
  alerts: {
    enabled: boolean;
    thresholds: {
      errorRate: number;
      responseTime: number;
      memoryUsage: number;
      cpuUsage: number;
    };
    channels: string[];
  };
}

const config: ComplianceConfig = {
  server: {
    port: parseInt(process.env.PORT || '3005'),
    environment: (process.env.NODE_ENV as any) || 'development',
    apiVersion: process.env.API_VERSION || 'v1',
    requestTimeout: parseInt(process.env.REQUEST_TIMEOUT || '30000'),
    maxRequestSize: process.env.MAX_REQUEST_SIZE || '10mb'
  },
  
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    name: process.env.DB_NAME || 'compliance_db',
    user: process.env.DB_USER || 'compliance_user',
    password: process.env.DB_PASSWORD || 'secure_password',
    ssl: process.env.DB_SSL === 'true',
    pool: {
      min: parseInt(process.env.DB_POOL_MIN || '2'),
      max: parseInt(process.env.DB_POOL_MAX || '10'),
      idle: parseInt(process.env.DB_POOL_IDLE || '30000'),
      acquire: parseInt(process.env.DB_POOL_ACQUIRE || '60000')
    }
  },
  
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    password: process.env.REDIS_PASSWORD,
    db: parseInt(process.env.REDIS_DB || '0'),
    keyPrefix: process.env.REDIS_KEY_PREFIX || 'compliance:'
  },
  
  jwt: {
    secret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-here',
    expiresIn: process.env.JWT_EXPIRES_IN || '24h',
    algorithm: process.env.JWT_ALGORITHM || 'HS256',
    issuer: process.env.JWT_ISSUER || 'compliance-service',
    audience: process.env.JWT_AUDIENCE || 'compliance-client'
  },
  
  apis: {
    external: {
      sanctions: {
        endpoint: process.env.SANCTIONS_API_ENDPOINT || 'https://api.sanctions-service.com',
        apiKey: process.env.SANCTIONS_API_KEY || '',
        timeout: parseInt(process.env.SANCTIONS_API_TIMEOUT || '10000'),
        retryAttempts: parseInt(process.env.SANCTIONS_API_RETRIES || '3')
      },
      aml: {
        endpoint: process.env.AML_API_ENDPOINT || 'https://api.aml-service.com',
        apiKey: process.env.AML_API_KEY || '',
        timeout: parseInt(process.env.AML_API_TIMEOUT || '15000'),
        retryAttempts: parseInt(process.env.AML_API_RETRIES || '3')
      },
      kyc: {
        endpoint: process.env.KYC_API_ENDPOINT || 'https://api.kyc-service.com',
        apiKey: process.env.KYC_API_KEY || '',
        timeout: parseInt(process.env.KYC_API_TIMEOUT || '20000'),
        retryAttempts: parseInt(process.env.KYC_API_RETRIES || '3')
      },
      fincen: {
        endpoint: process.env.FINCEN_API_ENDPOINT || 'https://api.fincen.gov',
        apiKey: process.env.FINCEN_API_KEY || '',
        timeout: parseInt(process.env.FINCEN_API_TIMEOUT || '30000'),
        retryAttempts: parseInt(process.env.FINCEN_API_RETRIES || '3')
      },
      fca: {
        endpoint: process.env.FCA_API_ENDPOINT || 'https://api.fca.gov.uk',
        apiKey: process.env.FCA_API_KEY || '',
        timeout: parseInt(process.env.FCA_API_TIMEOUT || '30000'),
        retryAttempts: parseInt(process.env.FCA_API_RETRIES || '3')
      },
      ml: {
        endpoint: process.env.ML_MODEL_ENDPOINT || 'https://api.ml-model.com/scoring',
        apiKey: process.env.ML_API_KEY || '',
        timeout: parseInt(process.env.ML_API_TIMEOUT || '10000'),
        retryAttempts: parseInt(process.env.ML_API_RETRIES || '2')
      }
    },
    internal: {
      baseUrl: process.env.INTERNAL_API_BASE_URL || 'http://localhost:3005',
      timeout: parseInt(process.env.INTERNAL_API_TIMEOUT || '10000'),
      retryAttempts: parseInt(process.env.INTERNAL_API_RETRIES || '2'),
      rateLimit: {
        requests: parseInt(process.env.INTERNAL_API_RATE_LIMIT || '100'),
        windowMs: parseInt(process.env.INTERNAL_API_WINDOW_MS || '60000')
      }
    }
  },
  
  compliance: {
    pci: {
      enabled: process.env.PCI_ENABLED === 'true',
      encryption: {
        algorithm: process.env.PCI_ENCRYPTION_ALGORITHM || 'aes-256-gcm',
        keyLength: parseInt(process.env.PCI_KEY_LENGTH || '256')
      },
      requirements: {
        encryption: process.env.PCI_REQUIRE_ENCRYPTION === 'true',
        accessControl: process.env.PCI_REQUIRE_ACCESS_CONTROL === 'true',
        networkSecurity: process.env.PCI_REQUIRE_NETWORK_SECURITY === 'true',
        vulnerabilityManagement: process.env.PCI_REQUIRE_VULN_MGMT === 'true'
      }
    },
    aml: {
      enabled: process.env.AML_ENABLED === 'true',
      thresholds: {
        ctr: parseInt(process.env.AML_CTR_THRESHOLD || '10000'),
        sar: parseInt(process.env.AML_SAR_THRESHOLD || '5000'),
        highRisk: parseInt(process.env.AML_HIGH_RISK_THRESHOLD || '75'),
        mediumRisk: parseInt(process.env.AML_MEDIUM_RISK_THRESHOLD || '50')
      },
      monitoring: {
        frequency: {
          high: parseInt(process.env.AML_HIGH_FREQUENCY || '1'),
          medium: parseInt(process.env.AML_MEDIUM_FREQUENCY || '7'),
          low: parseInt(process.env.AML_LOW_FREQUENCY || '30')
        },
        patterns: {
          structuring: process.env.AML_PATTERN_STRUCTURING === 'true',
          layering: process.env.AML_PATTERN_LAYERING === 'true',
          smurfing: process.env.AML_PATTERN_SMURFING === 'true'
        }
      }
    },
    fincen: {
      enabled: process.env.FINCEN_ENABLED === 'true',
      thresholds: {
        ctr: parseInt(process.env.FINCEN_CTR_THRESHOLD || '10000'),
        sar: parseInt(process.env.FINCEN_SAR_THRESHOLD || '5000'),
        travelRule: parseInt(process.env.FINCEN_TRAVEL_RULE_THRESHOLD || '3000')
      },
      reporting: {
        ctrDays: parseInt(process.env.FINCEN_CTR_DAYS || '15'),
        sarDays: parseInt(process.env.FINCEN_SAR_DAYS || '30')
      }
    },
    fca: {
      enabled: process.env.FCA_ENABLED === 'true',
      firmReferenceNumber: process.env.FCA_FIRM_REFERENCE || '123456',
      submissionFrequency: process.env.FCA_SUBMISSION_FREQUENCY || 'monthly',
      requirements: (process.env.FCA_REQUIREMENTS || 'authorisation,conduct_of_business,financial_crime,reporting').split(',')
    },
    sanctions: {
      enabled: process.env.SANCTIONS_ENABLED === 'true',
      lists: {
        ofac: process.env.SANCTIONS_OFAC_ENABLED === 'true',
        un: process.env.SANCTIONS_UN_ENABLED === 'true',
        eu: process.env.SANCTIONS_EU_ENABLED === 'true',
        uk: process.env.SANCTIONS_UK_ENABLED === 'true'
      },
      thresholds: {
        exactMatch: parseInt(process.env.SANCTIONS_EXACT_MATCH || '95'),
        highSimilarity: parseInt(process.env.SANCTIONS_HIGH_SIMILARITY || '85'),
        mediumSimilarity: parseInt(process.env.SANCTIONS_MEDIUM_SIMILARITY || '70'),
        lowSimilarity: parseInt(process.env.SANCTIONS_LOW_SIMILARITY || '50')
      },
      updateFrequency: {
        daily: (process.env.SANCTIONS_DAILY_LISTS || 'ofac,un').split(','),
        weekly: (process.env.SANCTIONS_WEEKLY_LISTS || 'eu,uk').split(','),
        monthly: (process.env.SANCTIONS_MONTHLY_LISTS || 'other').split(',')
      }
    },
    monitoring: {
      enabled: process.env.MONITORING_ENABLED === 'true',
      patterns: {
        velocity: process.env.MONITORING_VELOCITY === 'true',
        geographic: process.env.MONITORING_GEOGRAPHIC === 'true',
        behavioral: process.env.MONITORING_BEHAVIORAL === 'true',
        timeBased: process.env.MONITORING_TIME_BASED === 'true'
      },
      mlScoring: {
        enabled: process.env.ML_SCORING_ENABLED === 'true',
        modelEndpoint: process.env.ML_MODEL_ENDPOINT || '',
        fallbackToRules: process.env.ML_FALLBACK_TO_RULES === 'true'
      }
    }
  },
  
  audit: {
    enabled: process.env.AUDIT_ENABLED !== 'false',
    level: (process.env.AUDIT_LOG_LEVEL as any) || 'info',
    retention: {
      days: parseInt(process.env.AUDIT_RETENTION_DAYS || '2555'), // 7 years
      maxSize: process.env.AUDIT_MAX_SIZE || '50mb',
      compression: process.env.AUDIT_COMPRESSION === 'true'
    },
    encryption: {
      enabled: process.env.AUDIT_ENCRYPTION_ENABLED === 'true',
      algorithm: process.env.AUDIT_ENCRYPTION_ALGORITHM || 'aes-256-gcm',
      keyRotation: parseInt(process.env.AUDIT_KEY_ROTATION_DAYS || '90')
    },
    storage: {
      type: (process.env.AUDIT_STORAGE_TYPE as any) || 'file',
      config: {
        path: process.env.AUDIT_STORAGE_PATH || path.join(process.cwd(), 'logs'),
        connectionString: process.env.AUDIT_DB_CONNECTION
      }
    }
  },
  
  security: {
    cors: {
      origin: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(','),
      credentials: process.env.CORS_CREDENTIALS === 'true'
    },
    helmet: {
      contentSecurityPolicy: process.env.HELMET_CSP_ENABLED !== 'false',
      hsts: process.env.HELMET_HSTS_ENABLED !== 'false',
      xssFilter: process.env.HELMET_XSS_ENABLED !== 'false'
    },
    rateLimit: {
      windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 minutes
      max: parseInt(process.env.RATE_LIMIT_MAX || '1000'),
      skipSuccessfulRequests: process.env.RATE_LIMIT_SKIP_SUCCESS === 'true'
    },
    encryption: {
      algorithm: process.env.SECURITY_ENCRYPTION_ALGORITHM || 'aes-256-gcm',
      keyDerivation: process.env.SECURITY_KEY_DERIVATION || 'pbkdf2'
    }
  },
  
  monitoring: {
    healthCheck: {
      enabled: process.env.HEALTH_CHECK_ENABLED === 'true',
      interval: parseInt(process.env.HEALTH_CHECK_INTERVAL || '30000'),
      endpoints: (process.env.HEALTH_CHECK_ENDPOINTS || '/health').split(',')
    },
    metrics: {
      enabled: process.env.METRICS_ENABLED === 'true',
      endpoint: process.env.METRICS_ENDPOINT || '/metrics',
      collectionInterval: parseInt(process.env.METRICS_INTERVAL || '60000')
    },
    alerts: {
      enabled: process.env.ALERTS_ENABLED === 'true',
      thresholds: {
        errorRate: parseFloat(process.env.ALERT_ERROR_RATE || '0.05'),
        responseTime: parseInt(process.env.ALERT_RESPONSE_TIME || '5000'),
        memoryUsage: parseFloat(process.env.ALERT_MEMORY_USAGE || '0.8'),
        cpuUsage: parseFloat(process.env.ALERT_CPU_USAGE || '0.8')
      },
      channels: (process.env.ALERT_CHANNELS || 'email,slack').split(',')
    }
  }
};

// Validate critical configuration
export function validateConfig(): void {
  const errors: string[] = [];
  
  if (!config.server.port || config.server.port < 1 || config.server.port > 65535) {
    errors.push('Invalid server port configuration');
  }
  
  if (!config.jwt.secret || config.jwt.secret.length < 32) {
    errors.push('JWT secret must be at least 32 characters');
  }
  
  if (!config.database.host || !config.database.name || !config.database.user) {
    errors.push('Database configuration incomplete');
  }
  
  if (config.compliance.aml.enabled && (!config.apis.external.aml.apiKey || !config.apis.external.aml.endpoint)) {
    errors.push('AML API configuration required when AML is enabled');
  }
  
  if (config.compliance.fincen.enabled && (!config.apis.external.fincen.apiKey || !config.apis.external.fincen.endpoint)) {
    errors.push('FinCEN API configuration required when FinCEN is enabled');
  }
  
  if (config.compliance.fca.enabled && (!config.apis.external.fca.apiKey || !config.apis.external.fca.endpoint)) {
    errors.push('FCA API configuration required when FCA is enabled');
  }
  
  if (config.compliance.sanctions.enabled && (!config.apis.external.sanctions.apiKey || !config.apis.external.sanctions.endpoint)) {
    errors.push('Sanctions API configuration required when sanctions screening is enabled');
  }
  
  if (config.monitoring.mlScoring.enabled && (!config.apis.external.ml.apiKey || !config.apis.external.ml.endpoint)) {
    errors.push('ML API configuration required when ML scoring is enabled');
  }
  
  if (errors.length > 0) {
    throw new Error(`Configuration validation failed: ${errors.join(', ')}`);
  }
}

export default config;
