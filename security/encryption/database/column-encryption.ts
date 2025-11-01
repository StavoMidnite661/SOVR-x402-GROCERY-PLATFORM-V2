import { 
  Column, 
  Entity, 
  PrimaryGeneratedColumn, 
  CreateDateColumn, 
  UpdateDateColumn,
  ValueTransformer
} from 'typeorm';
import { FieldEncryptionTransformer } from '../crypto/field-encryption.transformer';
import { EncryptedFieldValue } from '../crypto/field-encryption';
import { getFieldEncryptionService } from '../crypto/field-encryption';

/**
 * Database encryption utilities for column-level encryption
 * Provides secure storage of sensitive data in databases
 */

// Entity with encrypted columns
@Entity('encrypted_users')
export class EncryptedUser {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  @EncryptedColumn({
    dataType: 'string',
    encryptionType: 'email',
    searchable: false,
    index: false
  })
  email: string;

  @Column({ nullable: true })
  @EncryptedColumn({
    dataType: 'string',
    encryptionType: 'phone',
    searchable: true,
    index: true,
    transformer: 'phone'
  })
  phone: string;

  @Column({ nullable: true })
  @EncryptedColumn({
    dataType: 'string',
    encryptionType: 'ssn',
    searchable: false,
    index: false
  })
  ssn: string;

  @Column('decimal', { precision: 10, scale: 2 })
  @EncryptedColumn({
    dataType: 'number',
    encryptionType: 'financial',
    searchable: false,
    index: false
  })
  salary: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

/**
 * Encrypted column configuration
 */
export interface EncryptedColumnOptions {
  dataType?: 'string' | 'number' | 'boolean' | 'date' | 'object' | 'array';
  encryptionType?: 'email' | 'phone' | 'ssn' | 'credit_card' | 'financial' | 'general';
  searchable?: boolean;
  index?: boolean;
  transformer?: string;
  customTransformer?: ValueTransformer;
  retentionPeriod?: number;
  allowPartialDecryption?: boolean;
  encryptionContext?: string;
  additionalAAD?: Record<string, any>;
}

// Decorator for encrypted columns
export function EncryptedColumn(options?: EncryptedColumnOptions): PropertyDecorator {
  return function (target: any, propertyKey: string | symbol) {
    const className = target.constructor.name;
    
    if (!target.constructor.__encryptedColumns) {
      target.constructor.__encryptedColumns = new Map();
    }
    
    target.constructor.__encryptedColumns.set(propertyKey, {
      fieldName: propertyKey,
      className,
      ...options
    });

    // Apply transformation if specified
    if (options?.transformer) {
      applyTransformer(target, propertyKey, options.transformer);
    } else if (options?.customTransformer) {
      applyCustomTransformer(target, propertyKey, options.customTransformer);
    }
  };
}

/**
 * Database encryption manager
 */
export class DatabaseEncryptionManager {
  private fieldEncryptionService: any;
  private schemaManager: SchemaEncryptionManager;
  private migrationManager: EncryptionMigrationManager;

  constructor(masterKey: string, dataSource?: any) {
    this.fieldEncryptionService = getFieldEncryptionService(masterKey);
    this.schemaManager = new SchemaEncryptionManager(dataSource);
    this.migrationManager = new EncryptionMigrationManager(this.fieldEncryptionService);
  }

  /**
   * Encrypts existing database data
   */
  async encryptExistingData(
    tableName: string, 
    columns: string[], 
    entity: any,
    context?: string
  ): Promise<EncryptionResult> {
    const results = {
      totalProcessed: 0,
      successful: 0,
      failed: 0,
      errors: [] as string[]
    };

    try {
      // Get all records
      const records = await this.schemaManager.getAllRecords(tableName, entity);
      results.totalProcessed = records.length;

      for (const record of records) {
        try {
          const encryptedRecord = await this.encryptRecord(record, columns, entity, context);
          await this.schemaManager.updateRecord(tableName, record.id, encryptedRecord);
          results.successful++;
        } catch (error) {
          results.failed++;
          results.errors.push(`Record ${record.id}: ${error.message}`);
        }
      }

      return results;
    } catch (error) {
      throw new Error(`Bulk encryption failed: ${error}`);
    }
  }

  /**
   * Decrypts database data for specific columns
   */
  async decryptRecord(record: any, columns: string[], entity: any): Promise<any> {
    const decrypted = { ...record };

    for (const column of columns) {
      const columnConfig = this.getColumnEncryptionConfig(entity, column);
      if (columnConfig && record[column]) {
        try {
          const decryptedValue = await this.fieldEncryptionService.decryptSensitiveData(
            record[column],
            columnConfig.encryptionType || 'general',
            columnConfig.encryptionContext
          );
          decrypted[column] = decryptedValue;
        } catch (error) {
          console.warn(`Failed to decrypt column ${column}:`, error);
        }
      }
    }

    return decrypted;
  }

  /**
   * Creates encrypted indexes
   */
  async createEncryptedIndexes(
    tableName: string, 
    columns: EncryptedIndexDefinition[]
  ): Promise<void> {
    for (const indexDef of columns) {
      await this.schemaManager.createEncryptedIndex(
        tableName,
        indexDef.column,
        indexDef.searchStrategy
      );
    }
  }

  /**
   * Generates search tokens for encrypted columns
   */
  async generateSearchTokens(
    tableName: string, 
    column: string, 
    values: any[]
  ): Promise<Map<string, string>> {
    const tokens = new Map<string, string>();
    const fieldConfig = this.getColumnEncryptionConfig(
      this.getEntityClass(tableName), 
      column
    );

    for (const value of values) {
      if (fieldConfig?.searchable) {
        const token = await this.generateSearchToken(value, fieldConfig);
        tokens.set(value.toString(), token);
      }
    }

    return tokens;
  }

  /**
   * Executes secure queries on encrypted data
   */
  async executeSecureQuery(
    query: SecureQuery,
    entity: any
  ): Promise<any[]> {
    // Transform query for encrypted columns
    const transformedQuery = await this.transformQueryForEncryption(query, entity);
    
    // Execute query
    const results = await this.schemaManager.executeQuery(transformedQuery, entity);
    
    // Decrypt results
    const decryptedResults = [];
    for (const result of results) {
      const decrypted = await this.decryptRecord(result, query.encryptedColumns, entity);
      decryptedResults.push(decrypted);
    }

    return decryptedResults;
  }

  /**
   * Validates encryption integrity
   */
  async validateEncryptionIntegrity(
    tableName: string, 
    sampleSize: number = 100
  ): Promise<EncryptionIntegrityReport> {
    const records = await this.schemaManager.getSampleRecords(tableName, sampleSize);
    let validCount = 0;
    let invalidCount = 0;
    const errors: string[] = [];

    for (const record of records) {
      try {
        const isValid = await this.validateRecordIntegrity(record);
        if (isValid) {
          validCount++;
        } else {
          invalidCount++;
          errors.push(`Record ${record.id}: Encryption integrity check failed`);
        }
      } catch (error) {
        invalidCount++;
        errors.push(`Record ${record.id}: ${error.message}`);
      }
    }

    return {
      totalRecords: records.length,
      validRecords: validCount,
      invalidRecords: invalidCount,
      integrityScore: validCount / records.length,
      errors
    };
  }

  /**
   * Creates encryption migration
   */
  async createEncryptionMigration(
    tableName: string,
    columns: string[],
    entity: any
  ): Promise<string> {
    return this.migrationManager.createMigration(tableName, columns, entity);
  }

  /**
   * Rolls back encryption migration
   */
  async rollbackEncryptionMigration(
    migrationId: string
  ): Promise<void> {
    await this.migrationManager.rollbackMigration(migrationId);
  }

  private async encryptRecord(
    record: any, 
    columns: string[], 
    entity: any, 
    context?: string
  ): Promise<any> {
    const encrypted = { ...record };

    for (const column of columns) {
      const columnConfig = this.getColumnEncryptionConfig(entity, column);
      if (columnConfig && record[column] !== null && record[column] !== undefined) {
        try {
          const encryptedValue = await this.fieldEncryptionService.encryptSensitiveData(
            record[column],
            columnConfig.encryptionType || 'general',
            context || columnConfig.encryptionContext
          );
          encrypted[column] = encryptedValue;
        } catch (error) {
          throw new Error(`Failed to encrypt column ${column}: ${error}`);
        }
      }
    }

    return encrypted;
  }

  private async generateSearchToken(value: any, fieldConfig: any): Promise<string> {
    // Generate hash-based search token
    const crypto = require('crypto');
    const token = crypto
      .createHash('sha256')
      .update(JSON.stringify(value) + fieldConfig.encryptionContext)
      .digest('hex');
    
    return token.substring(0, 16); // Truncate for performance
  }

  private getColumnEncryptionConfig(entity: any, column: string): EncryptedColumnOptions | null {
    return entity.prototype?.constructor.__encryptedColumns?.get(column) || null;
  }

  private getEntityClass(tableName: string): any {
    // This would be enhanced to use entity metadata
    return EncryptedUser; // Placeholder
  }

  private async transformQueryForEncryption(
    query: SecureQuery, 
    entity: any
  ): Promise<any> {
    // Transform encrypted column references
    const transformed = { ...query };
    
    for (const column of query.encryptedColumns) {
      const columnConfig = this.getColumnEncryptionConfig(entity, column);
      if (columnConfig?.searchable) {
        // Replace original value with search token
        transformed.conditions = transformed.conditions.map((condition: any) => {
          if (condition.column === column) {
            return {
              ...condition,
              value: condition.value ? this.generateSearchToken(condition.value, columnConfig) : null
            };
          }
          return condition;
        });
      }
    }

    return transformed;
  }

  private async validateRecordIntegrity(record: any): Promise<boolean> {
    // Check if encrypted data has valid structure
    for (const key in record) {
      if (typeof record[key] === 'object' && record[key]?.encryptedData) {
        // Validate encrypted field structure
        const encryptedField = record[key] as EncryptedFieldValue;
        if (!this.isValidEncryptedField(encryptedField)) {
          return false;
        }
      }
    }
    return true;
  }

  private isValidEncryptedField(field: EncryptedFieldValue): boolean {
    return !!(
      field.ciphertext &&
      field.iv &&
      field.authTag &&
      field.algorithm === 'aes-256-gcm'
    );
  }
}

/**
 * Schema encryption manager
 */
class SchemaEncryptionManager {
  constructor(private dataSource?: any) {}

  async getAllRecords(tableName: string, entity: any): Promise<any[]> {
    // Implementation would depend on data source
    return [];
  }

  async getSampleRecords(tableName: string, sampleSize: number): Promise<any[]> {
    // Implementation would depend on data source
    return [];
  }

  async updateRecord(tableName: string, id: string, data: any): Promise<void> {
    // Implementation would depend on data source
  }

  async createEncryptedIndex(
    tableName: string, 
    column: string, 
    searchStrategy: SearchStrategy
  ): Promise<void> {
    // Implementation would create functional indexes or separate token tables
  }

  async executeQuery(query: any, entity: any): Promise<any[]> {
    // Implementation would execute transformed query
    return [];
  }
}

/**
 * Encryption migration manager
 */
class EncryptionMigrationManager {
  constructor(private fieldEncryptionService: any) {}

  async createMigration(
    tableName: string, 
    columns: string[], 
    entity: any
  ): Promise<string> {
    const migrationId = `encryption_${Date.now()}`;
    
    // Generate migration SQL
    const migrationSQL = this.generateMigrationSQL(tableName, columns);
    
    // Store migration metadata
    // Implementation would store in migration table
    
    return migrationId;
  }

  async rollbackMigration(migrationId: string): Promise<void> {
    // Implementation would rollback the migration
  }

  private generateMigrationSQL(tableName: string, columns: string[]): string {
    return `
      -- Add encrypted columns
      ${columns.map(column => `
        ALTER TABLE ${tableName} ADD COLUMN ${column}_encrypted JSONB;
      `).join('')}
      
      -- Create indexes for searchable columns
      ${columns.map(column => `
        CREATE INDEX CONCURRENTLY idx_${tableName}_${column}_token ON ${tableName} ((${column}_encrypted->>'token'));
      `).join('')}
    `;
  }
}

/**
 * Column transformer utility
 */
function applyTransformer(target: any, propertyKey: string | symbol, transformer: string): void {
  // Apply appropriate transformer based on type
  const fieldEncryptionService = getFieldEncryptionService('default');
  const encryptionTransformer = fieldEncryptionService.getFieldTransformer();
  
  // Set transformer metadata
  target.constructor.__columnTransformers.set(propertyKey, {
    transformer,
    instance: encryptionTransformer
  });
}

function applyCustomTransformer(target: any, propertyKey: string | symbol, transformer: ValueTransformer): void {
  target.constructor.__columnTransformers.set(propertyKey, {
    transformer: 'custom',
    instance: transformer
  });
}

// Types and interfaces
export interface EncryptedIndexDefinition {
  column: string;
  searchStrategy: SearchStrategy;
  unique?: boolean;
  partial?: boolean;
}

export type SearchStrategy = 
  | 'hash'
  | 'prefix'
  | 'range'
  | 'full_text'
  | 'homomorphic';

export interface SecureQuery {
  tableName: string;
  conditions: QueryCondition[];
  encryptedColumns: string[];
  limit?: number;
  offset?: number;
}

export interface QueryCondition {
  column: string;
  operator: string;
  value: any;
}

export interface EncryptionResult {
  totalProcessed: number;
  successful: number;
  failed: number;
  errors: string[];
}

export interface EncryptionIntegrityReport {
  totalRecords: number;
  validRecords: number;
  invalidRecords: number;
  integrityScore: number;
  errors: string[];
}

// Export database encryption manager factory
export function createDatabaseEncryptionManager(masterKey: string, dataSource?: any): DatabaseEncryptionManager {
  return new DatabaseEncryptionManager(masterKey, dataSource);
}