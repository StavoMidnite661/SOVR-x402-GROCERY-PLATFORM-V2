import { Property } from '../decorators/field-encryption.decorator';
import { AES256GCM } from './aes-encryption';
import { FieldEncryptionTransformer } from './field-encryption.transformer';

/**
 * Field-level encryption service for sensitive data
 * Automatically encrypts/decrypts specific fields in objects
 */
export class FieldEncryptionService {
  private aes256: AES256GCM;
  private transformer: FieldEncryptionTransformer;
  private schemaRegistry: Map<string, EncryptionSchema> = new Map();

  constructor(masterKey: string) {
    this.aes256 = new AES256GCM(masterKey);
    this.transformer = new FieldEncryptionTransformer(this.aes256);
    this.initializeDefaultSchemas();
  }

  /**
   * Registers an encryption schema for a specific data type
   */
  registerSchema<T>(schema: EncryptionSchema<T>): void {
    this.schemaRegistry.set(schema.className, schema);
    this.validateSchema(schema);
  }

  /**
   * Encrypts specific fields in an object based on schema
   */
  async encryptObject<T>(obj: T, className: string, context?: string): Promise<T> {
    const schema = this.schemaRegistry.get(className);
    if (!schema) {
      throw new Error(`No encryption schema found for class: ${className}`);
    }

    const encryptedObj = { ...obj };
    
    for (const fieldConfig of schema.fields) {
      const fieldValue = (encryptedObj as any)[fieldConfig.fieldName];
      
      if (fieldValue !== undefined && fieldValue !== null) {
        try {
          const encryptedValue = await this.encryptField(
            fieldValue,
            fieldConfig,
            context || schema.defaultContext
          );
          (encryptedObj as any)[fieldConfig.encryptedFieldName || fieldConfig.fieldName] = encryptedValue;
          
          // Remove original field if configured
          if (fieldConfig.removeOriginal) {
            delete (encryptedObj as any)[fieldConfig.fieldName];
          }
        } catch (error) {
          throw new Error(`Failed to encrypt field ${fieldConfig.fieldName}: ${error}`);
        }
      }
    }

    return encryptedObj;
  }

  /**
   * Decrypts specific fields in an object based on schema
   */
  async decryptObject<T>(encryptedObj: T, className: string, context?: string): Promise<T> {
    const schema = this.schemaRegistry.get(className);
    if (!schema) {
      throw new Error(`No encryption schema found for class: ${className}`);
    }

    const decryptedObj = { ...encryptedObj };
    
    for (const fieldConfig of schema.fields) {
      const encryptedFieldName = fieldConfig.encryptedFieldName || fieldConfig.fieldName;
      const encryptedValue = (encryptedObj as any)[encryptedFieldName];
      
      if (encryptedValue !== undefined && encryptedValue !== null) {
        try {
          const decryptedValue = await this.decryptField(
            encryptedValue,
            fieldConfig,
            context || schema.defaultContext
          );
          (decryptedObj as any)[fieldConfig.fieldName] = decryptedValue;
          
          // Keep encrypted field or remove based on configuration
          if (fieldConfig.removeOriginal) {
            delete (decryptedObj as any)[encryptedFieldName];
          }
        } catch (error) {
          throw new Error(`Failed to decrypt field ${fieldConfig.fieldName}: ${error}`);
        }
      }
    }

    return decryptedObj;
  }

  /**
   * Encrypts a single field with proper context and validation
   */
  private async encryptField(
    value: any,
    fieldConfig: FieldEncryptionConfig,
    context: string
  ): Promise<EncryptedFieldValue> {
    // Apply data masking if configured
    const valueToEncrypt = fieldConfig.applyMasking 
      ? this.applyFieldMasking(value, fieldConfig.maskType)
      : value;

    // Encrypt with field-specific AAD
    const aad = this.generateFieldAAD(fieldConfig.fieldName, context, fieldConfig.additionalData);
    
    const encrypted = this.aes256.encrypt(
      typeof valueToEncrypt === 'string' ? valueToEncrypt : JSON.stringify(valueToEncrypt),
      aad
    );

    return {
      encryptedData: encrypted,
      fieldName: fieldConfig.fieldName,
      encryptionContext: context,
      maskingApplied: fieldConfig.applyMasking,
      maskType: fieldConfig.maskType,
      version: fieldConfig.version || '1.0'
    };
  }

  /**
   * Decrypts a single field with validation
   */
  private async decryptField(
    encryptedFieldValue: EncryptedFieldValue,
    fieldConfig: FieldEncryptionConfig,
    context: string
  ): Promise<any> {
    // Validate encryption context
    if (encryptedFieldValue.encryptionContext !== context && fieldConfig.allowCrossContext) {
      // Try to decrypt with different context
      const altContext = fieldConfig.fallbackContext;
      if (altContext) {
        const aad = this.generateFieldAAD(fieldConfig.fieldName, altContext, fieldConfig.additionalData);
        try {
          const decrypted = this.aes256.decrypt({
            ...encryptedFieldValue.encryptedData,
            aad: aad.toString('base64')
          });
          return this.postProcessDecryptedValue(decrypted, fieldConfig);
        } catch {
          // Fall back to original context
        }
      }
    }

    // Decrypt with expected context
    const aad = this.generateFieldAAD(fieldConfig.fieldName, context, fieldConfig.additionalData);
    const decryptedBuffer = this.aes256.decrypt({
      ...encryptedFieldValue.encryptedData,
      aad: aad.toString('base64')
    });

    return this.postProcessDecryptedValue(decryptedBuffer, fieldConfig);
  }

  /**
   * Generates additional authenticated data for field encryption
   */
  private generateFieldAAD(fieldName: string, context: string, additionalData?: any): string {
    const aadData = {
      field: fieldName,
      context: context,
      version: '1.0',
      timestamp: Date.now(),
      ...(additionalData || {})
    };
    return JSON.stringify(aadData);
  }

  /**
   * Applies data masking to field values
   */
  private applyFieldMasking(value: any, maskType: MaskType): string {
    if (value === null || value === undefined) return '';

    switch (maskType) {
      case 'email':
        return this.maskEmail(value.toString());
      case 'phone':
        return this.maskPhone(value.toString());
      case 'ssn':
        return this.maskSSN(value.toString());
      case 'credit_card':
        return this.maskCreditCard(value.toString());
      case 'name':
        return this.maskName(value.toString());
      case 'address':
        return this.maskAddress(value.toString());
      case 'custom':
        return value.toString();
      default:
        return value.toString();
    }
  }

  /**
   * Post-processes decrypted values
   */
  private postProcessDecryptedValue(decryptedBuffer: Buffer, fieldConfig: FieldEncryptionConfig): any {
    const decryptedValue = decryptedBuffer.toString('utf8');
    
    // Parse JSON if field expects object
    if (fieldConfig.dataType === 'object' || fieldConfig.dataType === 'array') {
      try {
        return JSON.parse(decryptedValue);
      } catch {
        return decryptedValue;
      }
    }
    
    // Convert to appropriate type
    switch (fieldConfig.dataType) {
      case 'number':
        return parseFloat(decryptedValue);
      case 'boolean':
        return decryptedValue === 'true';
      case 'date':
        return new Date(decryptedValue);
      default:
        return decryptedValue;
    }
  }

  /**
   * Masks sensitive data types
   */
  private maskEmail(email: string): string {
    const [username, domain] = email.split('@');
    if (!username || !domain) return '***@***';
    const maskedUsername = username.substring(0, 2) + '***';
    return `${maskedUsername}@${domain}`;
  }

  private maskPhone(phone: string): string {
    return phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) ***-$3');
  }

  private maskSSN(ssn: string): string {
    return ssn.replace(/(\d{3})(\d{2})(\d{4})/, '$1-**-$4');
  }

  private maskCreditCard(cardNumber: string): string {
    return cardNumber.replace(/(\d{4})(?=\d{4})/g, '****');
  }

  private maskName(name: string): string {
    const parts = name.split(' ');
    return parts.map(part => part.charAt(0) + '*'.repeat(part.length - 1)).join(' ');
  }

  private maskAddress(address: string): string {
    return address.replace(/(\d+\s+[A-Za-z\s]+)\s+\d+([A-Za-z\s]+)/, '$1 **** $2');
  }

  /**
   * Validates encryption schema
   */
  private validateSchema(schema: EncryptionSchema<any>): void {
    if (!schema.className || !schema.fields || schema.fields.length === 0) {
      throw new Error('Invalid encryption schema: missing className or fields');
    }

    for (const field of schema.fields) {
      if (!field.fieldName) {
        throw new Error(`Field config missing fieldName in schema ${schema.className}`);
      }
    }
  }

  /**
   * Initializes default encryption schemas
   */
  private initializeDefaultSchemas(): void {
    // User PII schema
    this.registerSchema({
      className: 'User',
      defaultContext: 'user_data',
      fields: [
        {
          fieldName: 'email',
          encryptedFieldName: 'emailEncrypted',
          dataType: 'string',
          applyMasking: false,
          maskType: 'email',
          removeOriginal: false,
          version: '1.0',
          allowCrossContext: false
        },
        {
          fieldName: 'phone',
          encryptedFieldName: 'phoneEncrypted',
          dataType: 'string',
          applyMasking: true,
          maskType: 'phone',
          removeOriginal: true,
          version: '1.0',
          allowCrossContext: false
        },
        {
          fieldName: 'ssn',
          encryptedFieldName: 'ssnEncrypted',
          dataType: 'string',
          applyMasking: false,
          maskType: 'ssn',
          removeOriginal: true,
          version: '1.0',
          allowCrossContext: false
        }
      ]
    });

    // Financial data schema
    this.registerSchema({
      className: 'FinancialAccount',
      defaultContext: 'financial_data',
      fields: [
        {
          fieldName: 'accountNumber',
          encryptedFieldName: 'accountNumberEncrypted',
          dataType: 'string',
          applyMasking: true,
          maskType: 'credit_card',
          removeOriginal: true,
          version: '1.0',
          allowCrossContext: false
        },
        {
          fieldName: 'routingNumber',
          encryptedFieldName: 'routingNumberEncrypted',
          dataType: 'string',
          applyMasking: true,
          maskType: 'credit_card',
          removeOriginal: true,
          version: '1.0',
          allowCrossContext: false
        }
      ]
    });
  }

  /**
   * Gets field transformation for TypeORM
   */
  getFieldTransformer(): FieldEncryptionTransformer {
    return this.transformer;
  }

  /**
   * Batch encrypt multiple objects
   */
  async batchEncrypt<T>(objects: T[], className: string, context?: string): Promise<T[]> {
    const results = [];
    for (const obj of objects) {
      try {
        const encrypted = await this.encryptObject(obj, className, context);
        results.push(encrypted);
      } catch (error) {
        console.error(`Failed to encrypt object: ${error}`);
        results.push(obj); // Keep original on failure
      }
    }
    return results;
  }

  /**
   * Batch decrypt multiple objects
   */
  async batchDecrypt<T>(encryptedObjects: T[], className: string, context?: string): Promise<T[]> {
    const results = [];
    for (const obj of encryptedObjects) {
      try {
        const decrypted = await this.decryptObject(obj, className, context);
        results.push(decrypted);
      } catch (error) {
        console.error(`Failed to decrypt object: ${error}`);
        results.push(obj); // Keep encrypted on failure
      }
    }
    return results;
  }
}

// Types and interfaces
export type DataType = 'string' | 'number' | 'boolean' | 'date' | 'object' | 'array';
export type MaskType = 'email' | 'phone' | 'ssn' | 'credit_card' | 'name' | 'address' | 'custom';

export interface FieldEncryptionConfig {
  fieldName: string;
  encryptedFieldName?: string;
  dataType: DataType;
  applyMasking: boolean;
  maskType: MaskType;
  removeOriginal: boolean;
  version?: string;
  allowCrossContext: boolean;
  fallbackContext?: string;
  additionalData?: Record<string, any>;
}

export interface EncryptionSchema<T> {
  className: string;
  defaultContext: string;
  fields: FieldEncryptionConfig[];
}

export interface EncryptedFieldValue {
  encryptedData: any;
  fieldName: string;
  encryptionContext: string;
  maskingApplied: boolean;
  maskType?: MaskType;
  version: string;
}

// Export singleton instance
let fieldEncryptionService: FieldEncryptionService;

export function getFieldEncryptionService(masterKey: string): FieldEncryptionService {
  if (!fieldEncryptionService) {
    fieldEncryptionService = new FieldEncryptionService(masterKey);
  }
  return fieldEncryptionService;
}