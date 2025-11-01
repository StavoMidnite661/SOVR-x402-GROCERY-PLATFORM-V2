import { PoolConfig } from 'pg';

export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ssl?: boolean;
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
}

export const databaseConfig: DatabaseConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'compliance_db',
  user: process.env.DB_USER || 'compliance_user',
  password: process.env.DB_PASSWORD || 'compliance_password',
  ssl: process.env.DB_SSL === 'true',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 60000,
};

export const auditDbConfig: DatabaseConfig = {
  ...databaseConfig,
  database: process.env.AUDIT_DB_NAME || 'compliance_audit_db',
};

export const reportingDbConfig: DatabaseConfig = {
  ...databaseConfig,
  database: process.env.REPORTING_DB_NAME || 'compliance_reporting_db',
};

export const getPoolConfig = (config: DatabaseConfig): PoolConfig => ({
  host: config.host,
  port: config.port,
  database: config.database,
  user: config.user,
  password: config.password,
  ssl: config.ssl,
  max: config.max,
  idleTimeoutMillis: config.idleTimeoutMillis,
  connectionTimeoutMillis: config.connectionTimeoutMillis,
});