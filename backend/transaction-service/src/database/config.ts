import { Pool, PoolConfig } from 'pg';
import winston from 'winston';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'transaction-db' },
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/db.log' })
  ]
});

const dbConfig: PoolConfig = {
  connectionString: process.env.DATABASE_URL,
  min: parseInt(process.env.DB_POOL_MIN || '5'),
  max: parseInt(process.env.DB_POOL_MAX || '20'),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
};

export class Database {
  private static instance: Pool;
  
  public static getInstance(): Pool {
    if (!Database.instance) {
      Database.instance = new Pool(dbConfig);
      
      Database.instance.on('connect', (client) => {
        logger.info('New database client connected');
      });
      
      Database.instance.on('error', (err) => {
        logger.error('Unexpected database error', err);
      });
    }
    
    return Database.instance;
  }
  
  public static async query(text: string, params?: any[]): Promise<any> {
    const pool = Database.getInstance();
    const start = Date.now();
    
    try {
      const result = await pool.query(text, params);
      const duration = Date.now() - start;
      
      logger.debug('Executed query', {
        text,
        duration,
        rows: result.rowCount
      });
      
      return result;
    } catch (error) {
      logger.error('Database query error', {
        text,
        params,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  public static async transaction<T>(callback: (client: any) => Promise<T>): Promise<T> {
    const pool = Database.getInstance();
    const client = await pool.connect();
    
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  
  public static async healthCheck(): Promise<boolean> {
    try {
      const result = await this.query('SELECT NOW()');
      return result.rows.length > 0;
    } catch (error) {
      logger.error('Database health check failed', error);
      return false;
    }
  }
}

export default Database;
