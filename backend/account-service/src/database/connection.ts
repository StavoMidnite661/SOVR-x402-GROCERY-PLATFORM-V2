import { Pool, PoolConfig } from 'pg';
import { config } from '../config';
import { logger } from './logger';

// Database connection class with connection pooling and monitoring
export class DatabaseConnection {
  private pool: Pool;
  private isHealthy: boolean = false;

  constructor() {
    const poolConfig: PoolConfig = {
      host: config.database.host,
      port: config.database.port,
      database: config.database.name,
      user: config.database.user,
      password: config.database.password,
      ssl: config.database.ssl ? { rejectUnauthorized: false } : false,
      min: config.database.pool.min,
      max: config.database.pool.max,
      idleTimeoutMillis: config.database.pool.idleTimeoutMillis,
      connectionTimeoutMillis: config.database.pool.acquireTimeoutMillis,
      statement_timeout: 30000,
      query_timeout: 30000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    };

    this.pool = new Pool(poolConfig);

    // Handle pool errors
    this.pool.on('error', (err) => {
      logger.error('Unexpected error on idle client', {
        error: err.message,
        stack: err.stack
      });
      this.isHealthy = false;
    });

    // Handle pool connection
    this.pool.on('connect', () => {
      logger.debug('New database client connected');
    });

    // Handle pool removal
    this.pool.on('remove', () => {
      logger.debug('Database client removed from pool');
    });

    // Test initial connection
    this.testConnection();
  }

  private async testConnection(): Promise<void> {
    try {
      const client = await this.pool.connect();
      await client.query('SELECT NOW()');
      client.release();
      this.isHealthy = true;
      logger.info('Database connection established successfully');
    } catch (error) {
      this.isHealthy = false;
      logger.error('Failed to establish database connection', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async query<T = any>(text: string, params?: any[]): Promise<{ rows: T[]; rowCount: number }> {
    const start = Date.now();
    try {
      const result = await this.pool.query(text, params);
      const duration = Date.now() - start;
      
      logger.debug('Executed query', {
        query: text,
        params,
        duration: `${duration}ms`,
        rows: result.rowCount
      });

      return {
        rows: result.rows,
        rowCount: result.rowCount || 0
      };
    } catch (error) {
      logger.error('Query execution failed', {
        query: text,
        params,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  async transaction<T>(callback: (client: Pool) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Transaction rolled back', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    } finally {
      client.release();
    }
  }

  async getClient(): Promise<PoolClient> {
    return new PoolClient(await this.pool.connect());
  }

  getHealthStatus(): boolean {
    return this.isHealthy;
  }

  async close(): Promise<void> {
    try {
      await this.pool.end();
      logger.info('Database pool closed successfully');
    } catch (error) {
      logger.error('Error closing database pool', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  getStats() {
    return {
      totalCount: this.pool.totalCount,
      idleCount: this.pool.idleCount,
      waitingCount: this.pool.waitingCount,
      isHealthy: this.isHealthy
    };
  }
}

// Extended Pool client wrapper
export class PoolClient {
  private client: any;

  constructor(client: any) {
    this.client = client;
  }

  async query<T = any>(text: string, params?: any[]): Promise<{ rows: T[]; rowCount: number }> {
    return this.client.query(text, params);
  }

  async release(error?: Error): Promise<void> {
    if (error) {
      logger.error('Releasing client with error', {
        error: error.message
      });
    }
    this.client.release(error);
  }
}

// Singleton instance
export const db = new DatabaseConnection();

// Database health check function
export async function checkDatabaseHealth(): Promise<boolean> {
  try {
    const result = await db.query('SELECT 1 as health_check');
    return result.rowCount > 0;
  } catch (error) {
    logger.error('Database health check failed', {
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    return false;
  }
}
