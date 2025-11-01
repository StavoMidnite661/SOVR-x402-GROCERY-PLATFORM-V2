import Database from '../database/config';
import winston from 'winston';
import fs from 'fs';
import path from 'path';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.colorize(),
    winston.format.simple()
  ),
  transports: [
    new winston.transports.Console()
  ]
});

export class DatabaseMigrator {
  private migrationsPath: string;
  
  constructor() {
    this.migrationsPath = path.join(__dirname, '../database/migrations');
  }
  
  async runMigrations(): Promise<void> {
    try {
      logger.info('Starting database migrations...');
      
      // Create migrations table if it doesn't exist
      await this.createMigrationsTable();
      
      // Get list of applied migrations
      const appliedMigrations = await this.getAppliedMigrations();
      
      // Get all migration files
      const migrationFiles = this.getMigrationFiles();
      
      // Filter out already applied migrations
      const pendingMigrations = migrationFiles.filter(
        file => !appliedMigrations.includes(file.name)
      );
      
      if (pendingMigrations.length === 0) {
        logger.info('No pending migrations found');
        return;
      }
      
      logger.info(`Found ${pendingMigrations.length} pending migrations`);
      
      // Apply pending migrations
      for (const migration of pendingMigrations) {
        await this.applyMigration(migration);
      }
      
      logger.info('All migrations completed successfully');
      
    } catch (error) {
      logger.error('Migration failed', {
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  private async createMigrationsTable(): Promise<void> {
    const query = `
      CREATE TABLE IF NOT EXISTS migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL,
        applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `;
    
    await Database.query(query);
    logger.info('Migrations table created/verified');
  }
  
  private async getAppliedMigrations(): Promise<string[]> {
    const result = await Database.query('SELECT name FROM migrations ORDER BY name');
    return result.rows.map(row => row.name);
  }
  
  private getMigrationFiles(): Array<{ name: string; path: string }> {
    const files = fs.readdirSync(this.migrationsPath)
      .filter(file => file.endsWith('.sql'))
      .sort();
    
    return files.map(file => ({
      name: file,
      path: path.join(this.migrationsPath, file)
    }));
  }
  
  private async applyMigration(migration: { name: string; path: string }): Promise<void> {
    try {
      logger.info(`Applying migration: ${migration.name}`);
      
      // Read migration SQL
      const sql = fs.readFileSync(migration.path, 'utf8');
      
      // Execute migration in transaction
      await Database.transaction(async (client) => {
        // Execute the migration SQL
        await client.query(sql);
        
        // Record the migration as applied
        await client.query(
          'INSERT INTO migrations (name) VALUES ($1)',
          [migration.name]
        );
      });
      
      logger.info(`Migration applied successfully: ${migration.name}`);
      
    } catch (error) {
      logger.error(`Failed to apply migration: ${migration.name}`, {
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async rollbackMigration(migrationName: string): Promise<void> {
    try {
      logger.info(`Rolling back migration: ${migrationName}`);
      
      // Check if migration was applied
      const result = await Database.query(
        'SELECT id FROM migrations WHERE name = $1',
        [migrationName]
      );
      
      if (result.rows.length === 0) {
        throw new Error(`Migration not found: ${migrationName}`);
      }
      
      // Check for rollback SQL file
      const rollbackPath = path.join(
        this.migrationsPath,
        `rollback_${migrationName}`
      );
      
      if (!fs.existsSync(rollbackPath)) {
        throw new Error(`No rollback script found for migration: ${migrationName}`);
      }
      
      // Execute rollback
      const sql = fs.readFileSync(rollbackPath, 'utf8');
      
      await Database.transaction(async (client) => {
        await client.query(sql);
        await client.query('DELETE FROM migrations WHERE name = $1', [migrationName]);
      });
      
      logger.info(`Migration rolled back successfully: ${migrationName}`);
      
    } catch (error) {
      logger.error(`Failed to rollback migration: ${migrationName}`, {
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async getMigrationStatus(): Promise<any> {
    const applied = await this.getAppliedMigrations();
    const all = this.getMigrationFiles();
    const pending = all.filter(file => !applied.includes(file.name));
    
    return {
      total: all.length,
      applied: applied.length,
      pending: pending.length,
      applied_migrations: applied,
      pending_migrations: pending.map(m => m.name)
    };
  }
}

// CLI usage
if (require.main === module) {
  const migrator = new DatabaseMigrator();
  const command = process.argv[2];
  
  switch (command) {
    case 'up':
      migrator.runMigrations()
        .then(() => process.exit(0))
        .catch((error) => {
          console.error('Migration failed:', error);
          process.exit(1);
        });
      break;
      
    case 'status':
      migrator.getMigrationStatus()
        .then(status => {
          console.log(JSON.stringify(status, null, 2));
          process.exit(0);
        })
        .catch((error) => {
          console.error('Failed to get migration status:', error);
          process.exit(1);
        });
      break;
      
    case 'down':
      const migrationName = process.argv[3];
      if (!migrationName) {
        console.error('Migration name required for rollback');
        process.exit(1);
      }
      
      migrator.rollbackMigration(migrationName)
        .then(() => process.exit(0))
        .catch((error) => {
          console.error('Rollback failed:', error);
          process.exit(1);
        });
      break;
      
    default:
      console.log(`
Usage: npm run migrate [command]

Commands:
  up                 Run all pending migrations
  down <name>        Rollback specific migration
  status             Show migration status
      `);
      process.exit(1);
  }
}

export default DatabaseMigrator;
