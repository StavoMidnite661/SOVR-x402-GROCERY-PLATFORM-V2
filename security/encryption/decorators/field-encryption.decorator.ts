/**
 * Decorators for automatic field-level encryption
 * Provides seamless integration with TypeScript classes and TypeORM
 */

// Field Encryption Decorator
export function EncryptedField(config?: FieldEncryptionOptions): PropertyDecorator {
  return function (target: any, propertyKey: string | symbol) {
    const className = target.constructor.name;
    
    // Store encryption metadata on the prototype
    if (!target.constructor.__encryptionMeta) {
      target.constructor.__encryptionMeta = new Map();
    }
    
    target.constructor.__encryptionMeta.set(propertyKey, {
      fieldName: propertyKey,
      encryptedFieldName: config?.encryptedFieldName || `${propertyKey}Encrypted`,
      className,
      ...config
    });
  };
}

// Encrypted Entity Decorator for TypeORM entities
export function EncryptedEntity(config?: EntityEncryptionConfig): ClassDecorator {
  return function (target: any) {
    // Add encryption metadata to the entity
    if (!target.prototype.__encryptionConfig) {
      target.prototype.__encryptionConfig = {};
    }
    
    target.prototype.__encryptionConfig = {
      ...target.prototype.__encryptionConfig,
      ...config
    };
    
    // Add transformation for TypeORM columns
    if (config?.applyTransformations) {
      applyTypeORMTransformations(target);
    }
  };
}

// Privacy Level Decorator
export function PrivacyLevel(level: PrivacyLevelType): PropertyDecorator {
  return function (target: any, propertyKey: string | symbol) {
    if (!target.constructor.__privacyMeta) {
      target.constructor.__privacyMeta = new Map();
    }
    
    target.constructor.__privacyMeta.set(propertyKey, level);
  };
}

// Masked Field Decorator
export function MaskedField(type: MaskType, config?: MaskingConfig): PropertyDecorator {
  return EncryptedField({
    applyMasking: true,
    maskType: type,
    dataType: 'string',
    removeOriginal: config?.removeOriginal || false,
    ...config
  });
}

// PII Field Decorators
export function PII(config?: PIIFieldOptions): PropertyDecorator {
  return EncryptedField({
    dataType: config?.dataType || 'string',
    applyMasking: true,
    maskType: config?.maskType || 'custom',
    removeOriginal: config?.removeOriginal || true,
    version: '1.0',
    allowCrossContext: false,
    ...config
  });
}

export function PersonalInfo(config?: PIIFieldOptions): PropertyDecorator {
  return PII({ 
    ...config,
    maskType: config?.maskType || 'custom'
  });
}

export function FinancialData(config?: PIIFieldOptions): PropertyDecorator {
  return PII({
    ...config,
    maskType: config?.maskType || 'credit_card'
  });
}

export function HealthData(config?: PIIFieldOptions): PropertyDecorator {
  return PII({
    ...config,
    maskType: config?.maskType || 'custom',
    allowCrossContext: false
  });
}

export function AuthenticationData(config?: PIIFieldOptions): PropertyDecorator {
  return PII({
    ...config,
    maskType: config?.maskType === 'email' ? 'email' : 'custom',
    allowCrossContext: false,
    removeOriginal: true
  });
}

// Audit Decorator
export function Auditable(): ClassDecorator {
  return function (target: any) {
    if (!target.prototype.__auditMeta) {
      target.prototype.__auditMeta = {
        trackCreated: true,
        trackModified: true,
        trackAccessed: false,
        encryptionTrack: true
      };
    }
  };
}

// TypeORM Transformation helpers
export function applyTypeORMTransformations(target: any): void {
  const prototype = target.prototype;
  
  // Get encryption metadata
  const encryptionMeta = prototype.constructor.__encryptionMeta;
  if (!encryptionMeta) return;
  
  // Apply transformations for each encrypted field
  for (const [propertyKey, config] of encryptionMeta.entries()) {
    if (prototype[propertyKey]) {
      // Mark field for transformation
      if (!prototype.__transformedFields) {
        prototype.__transformedFields = new Set();
      }
      prototype.__transformedFields.add(propertyKey);
    }
  }
}

// Metadata retrieval helpers
export function getFieldEncryptionConfig(target: any, propertyKey: string | symbol): FieldEncryptionOptions | undefined {
  return target.constructor.__encryptionMeta?.get(propertyKey);
}

export function getPrivacyLevel(target: any, propertyKey: string | symbol): PrivacyLevelType | undefined {
  return target.constructor.__privacyMeta?.get(propertyKey);
}

export function getEntityEncryptionConfig(target: any): EntityEncryptionConfig | undefined {
  return target.prototype?.__encryptionConfig;
}

export function hasEncryptionMetadata(target: any, propertyKey?: string | symbol): boolean {
  if (propertyKey) {
    return target.constructor.__encryptionMeta?.has(propertyKey) || false;
  }
  return target.constructor.__encryptionMeta?.size > 0;
}

export function getAllEncryptedFields(target: any): string[] {
  const fields = target.constructor.__encryptionMeta;
  if (!fields) return [];
  return Array.from(fields.keys());
}

// Configuration types
export interface FieldEncryptionOptions {
  encryptedFieldName?: string;
  dataType?: 'string' | 'number' | 'boolean' | 'date' | 'object' | 'array';
  applyMasking?: boolean;
  maskType?: MaskType;
  removeOriginal?: boolean;
  version?: string;
  allowCrossContext?: boolean;
  fallbackContext?: string;
  additionalData?: Record<string, any>;
}

export interface EntityEncryptionConfig {
  context: string;
  version?: string;
  applyTransformations?: boolean;
  trackAudit?: boolean;
}

export interface MaskingConfig {
  removeOriginal?: boolean;
  maskFormat?: string;
}

export interface PIIFieldOptions extends FieldEncryptionOptions {
  complianceFlags?: {
    gdpr?: boolean;
    ccpa?: boolean;
    hipaa?: boolean;
    pci?: boolean;
  };
  retentionPeriod?: number;
}

export type PrivacyLevelType = 
  | 'public'
  | 'internal'
  | 'confidential'
  | 'restricted'
  | 'top_secret';

export type MaskType = 
  | 'email'
  | 'phone'
  | 'ssn'
  | 'credit_card'
  | 'name'
  | 'address'
  | 'custom';

// Utility decorators for common use cases
export const UserData = () => EncryptedEntity({
  context: 'user_data',
  applyTransformations: true,
  trackAudit: true
});

export const FinancialEntity = () => EncryptedEntity({
  context: 'financial_data',
  applyTransformations: true,
  trackAudit: true
});

export const HealthEntity = () => EncryptedEntity({
  context: 'health_data',
  applyTransformations: true,
  trackAudit: true
});

// Quick field decorators for common data types
export const EmailField = () => MaskedField('email', { removeOriginal: true });
export const PhoneField = () => MaskedField('phone', { removeOriginal: true });
export const SSNField = () => MaskedField('ssn', { removeOriginal: true });
export const CreditCardField = () => MaskedField('credit_card', { removeOriginal: true });
export const AddressField = () => MaskedField('address');

// Example usage:
// class User {
//   @EmailField()
//   email: string;
//
//   @PhoneField({ removeOriginal: true })
//   phone: string;
//
//   @PersonalInfo({ maskType: 'ssn', removeOriginal: true })
//   ssn: string;
//
//   @PrivacyLevel('confidential')
//   secretData: string;
// }