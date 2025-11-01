export * from './database.config';
export * from './compliance.config';
export * from './websocket.config';

export interface ComplianceSystemConfig {
  environment: 'development' | 'staging' | 'production';
  port: number;
  apiVersion: string;
  rateLimit: {
    windowMs: number;
    maxRequests: number;
  };
  audit: {
    retentionDays: number;
    hashAlgorithm: string;
    enableRealTime: boolean;
  };
  monitoring: {
    checkIntervalMs: number;
    alertThresholds: {
      critical: number;
      high: number;
      medium: number;
    };
  };
  reporting: {
    defaultFormat: 'xml' | 'json' | 'pdf' | 'csv';
    scheduledReports: string[];
  };
  risk: {
    calculationMethods: string[];
    assessmentFrequency: 'daily' | 'weekly' | 'monthly';
  };
}

export const complianceSystemConfig: ComplianceSystemConfig = {
  environment: (process.env.NODE_ENV as any) || 'development',
  port: parseInt(process.env.PORT || '3000'),
  apiVersion: 'v1',
  rateLimit: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 100,
  },
  audit: {
    retentionDays: parseInt(process.env.AUDIT_RETENTION_DAYS || '2555'), // 7 years default
    hashAlgorithm: 'sha256',
    enableRealTime: true,
  },
  monitoring: {
    checkIntervalMs: 5 * 60 * 1000, // 5 minutes
    alertThresholds: {
      critical: 100,
      high: 80,
      medium: 60,
    },
  },
  reporting: {
    defaultFormat: 'json',
    scheduledReports: ['daily', 'weekly', 'monthly', 'quarterly', 'annually'],
  },
  risk: {
    calculationMethods: ['quantitative', 'qualitative', 'monte_carlo', 'var'],
    assessmentFrequency: 'daily',
  },
};