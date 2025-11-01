import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { db } from '../database/connection';
import { logger } from '../database/logger';

/**
 * Database Migration Runner
 * Executes SQL migration files to set up the database schema
 */
export class MigrationRunner {
  private migrationsPath: string;

  constructor(migrationsPath: string = __dirname + '/../database/migrations') {
    this.migrationsPath = migrationsPath;
  }

  /**
   * Run all pending migrations
   */
  async runMigrations(): Promise<void> {
    try {
      logger.info('Starting database migrations');

      // Get all migration files
      const migrationFiles = this.getMigrationFiles();
      
      if (migrationFiles.length === 0) {
        logger.info('No migration files found');
        return;
      }

      logger.info(`Found ${migrationFiles.length} migration files`);

      // Create migrations table if it doesn't exist
      await this.createMigrationsTable();

      // Get already executed migrations
      const executedMigrations = await this.getExecutedMigrations();
      const pendingMigrations = migrationFiles.filter(
        file => !executedMigrations.includes(file)
      );

      if (pendingMigrations.length === 0) {
        logger.info('All migrations are up to date');
        return;
      }

      logger.info(`Running ${pendingMigrations.length} pending migrations`);

      // Execute pending migrations in order
      for (const migrationFile of pendingMigrations) {
        await this.executeMigration(migrationFile);
      }

      logger.info('All migrations completed successfully');
    } catch (error) {
      logger.error('Migration failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get all migration files in chronological order
   */
  private getMigrationFiles(): string[] {
    try {
      const files = readdirSync(this.migrationsPath)
        .filter(file => file.endsWith('.sql'))
        .sort(); // Files are already in YYYYMMDD_HHMMSS_name.sql format

      return files;
    } catch (error) {
      logger.error('Failed to read migration files', {
        migrationsPath: this.migrationsPath,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return [];
    }
  }

  /**
   * Create migrations tracking table
   */
  private async createMigrationsTable(): Promise<void> {
    const query = `
      CREATE TABLE IF NOT EXISTS migrations (
        id SERIAL PRIMARY KEY,
        filename VARCHAR(255) NOT NULL UNIQUE,
        executed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `;

    await db.query(query);
    logger.debug('Migrations table created/verified');
  }

  /**
   * Get list of already executed migrations
   */
  private async getExecutedMigrations(): Promise<string[]> {
    try {
      const query = 'SELECT filename FROM migrations ORDER BY executed_at';
      const result = await db.query(query);
      return result.rows.map(row => row.filename);
    } catch (error) {
      logger.warn('Failed to get executed migrations', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return [];
    }
  }

  /**
   * Execute a single migration file
   */
  private async executeMigration(filename: string): Promise<void> {
    try {
      const filePath = join(this.migrationsPath, filename);
      const sql = readFileSync(filePath, 'utf-8');

      logger.info(`Executing migration: ${filename}`);

      // Split SQL into individual statements and execute
      const statements = this.splitSqlStatements(sql);

      await db.transaction(async (client) => {
        for (const statement of statements) {
          if (statement.trim()) {
            await client.query(statement);
          }
        }
      });

      // Record the migration as executed
      await db.query(
        'INSERT INTO migrations (filename) VALUES ($1)',
        [filename]
      );

      logger.info(`Migration completed: ${filename}`);
    } catch (error) {
      logger.error(`Migration failed: ${filename}`, {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Split SQL file into individual statements
   * Handles comments, string literals, and dollar-quoted strings
   */
  private splitSqlStatements(sql: string): string[] {
    const statements: string[] = [];
    let current = '';
    let inString = false;
    let stringDelimiter = '';
    let inLineComment = false;
    let inBlockComment = false;
    let inDollarQuote = false;
    let dollarQuoteTag = '';

    for (let i = 0; i < sql.length; i++) {
      const char = sql[i];
      const nextChar = sql[i + 1];

      // Handle line comments (--)
      if (!inString && !inBlockComment && !inDollarQuote && char === '-' && nextChar === '-') {
        inLineComment = true;
        current += char;
        i++; // Skip next character
        continue;
      }

      if (inLineComment) {
        if (char === '\n') {
          inLineComment = false;
        }
        current += char;
        continue;
      }

      // Handle block comments (/* */)
      if (!inString && !inDollarQuote && char === '/' && nextChar === '*') {
        inBlockComment = true;
        current += char;
        i++; // Skip next character
        continue;
      }

      if (inBlockComment) {
        if (char === '*' && nextChar === '/') {
          inBlockComment = false;
          current += char;
          i++; // Skip next character
        } else {
          current += char;
        }
        continue;
      }

      // Handle dollar-quoted strings ($$...$$)
      if (!inString && char === '$') {
        const match = sql.substring(i).match(/^\$([a-zA-Z0-9_]*)\$/);
        if (match) {
          if (!inDollarQuote) {
            inDollarQuote = true;
            dollarQuoteTag = match[1];
          } else if (match[1] === dollarQuoteTag) {
            inDollarQuote = false;
            dollarQuoteTag = '';
          }
        }
      }

      if (inDollarQuote) {
        current += char;
        continue;
      }

      // Handle string literals
      if (!inDollarQuote && (char === '\'' || char === '"')) {
        if (!inString) {
          inString = true;
          stringDelimiter = char;
        } else if (char === stringDelimiter) {
          // Check if it's escaped
          let backslashCount = 0;
          let j = i - 1;
          while (sql[j] === '\\' && j >= 0) {
            backslashCount++;
            j--;
          }
          
          // If even number of backslashes (including 0), quote is not escaped
          if (backslashCount % 2 === 0) {
            inString = false;
            stringDelimiter = '';
          }
        }
      }

      if (inString) {
        current += char;
        continue;
      }

      // Handle statement separators
      if (char === ';') {
        if (current.trim()) {
          statements.push(current.trim());
          current = '';
        }
        continue;
      }

      current += char;
    }

    // Add the last statement if it exists
    if (current.trim()) {
      statements.push(current.trim());
    }

    return statements;
  }

  /**
   * Get migration status
   */
  async getStatus(): Promise<{
    total: number;
    executed: number;
    pending: string[];
  }> {
    const files = this.getMigrationFiles();
    const executed = await this.getExecutedMigrations();
    
    return {
      total: files.length,
      executed: executed.length,
      pending: files.filter(file => !executed.includes(file))
    };
  }

  /**
   * Rollback a specific migration
   */
  async rollbackMigration(filename: string): Promise<void> {
    try {
      // Check if migration exists and was executed
      const executed = await this.getExecutedMigrations();
      if (!executed.includes(filename)) {
        throw new Error(`Migration ${filename} was not executed`);
      }

      // For simplicity, we'll just mark as rolled back
      // In production, you'd want to implement proper rollback scripts
      await db.query('DELETE FROM migrations WHERE filename = $1', [filename]);
      
      logger.info(`Migration rolled back: ${filename}`);
    } catch (error) {
      logger.error(`Rollback failed: ${filename}`, {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }
}

// CLI interface
if (require.main === module) {
  const args = process.argv.slice(2);
  const command = args[0];
  const migrationsPath = args[1];

  const runner = new MigrationRunner(migrationsPath);

  switch (command) {
    case 'up':
      runner.runMigrations()
        .then(() => {
          console.log('Migrations completed successfully');
          process.exit(0);
        })
        .catch((error) => {
          console.error('Migration failed:', error.message);
          process.exit(1);
        });
      break;

    case 'status':
      runner.getStatus()
        .then((status) => {
          console.log(`Total migrations: ${status.total}`);
          console.log(`Executed: ${status.executed}`);
          console.log(`Pending: ${status.pending.length}`);
          if (status.pending.length > 0) {
            console.log('\nPending migrations:');
            status.pending.forEach(migration => console.log(`  - ${migration}`));
          }
          process.exit(0);
        })
        .catch((error) => {
          console.error('Failed to get migration status:', error.message);
          process.exit(1);
        });
      break;

    case 'rollback':
      const filename = args[2];
      if (!filename) {
        console.error('Rollback requires migration filename');
        process.exit(1);
      }
      
      runner.rollbackMigration(filename)
        .then(() => {
          console.log(`Migration ${filename} rolled back successfully`);
          process.exit(0);
        })
        .catch((error) => {
          console.error('Rollback failed:', error.message);
          process.exit(1);
        });
      break;

    default:
      console.log('Usage: npm run migrate [up|status|rollback] [migration_file]');
      process.exit(1);
  }
}

export default MigrationRunner;
