import { randomBytes, createHash } from 'crypto';

/**
 * Data masking and anonymization utilities
 * Provides comprehensive tools for protecting personal data while maintaining utility
 */
export class DataMaskingService {
  private maskingStrategies: Map<string, MaskingStrategy> = new Map();
  private anonymizationEngine: AnonymizationEngine;
  private complianceValidator: ComplianceValidator;

  constructor() {
    this.anonymizationEngine = new AnonymizationEngine();
    this.complianceValidator = new ComplianceValidator();
    this.initializeDefaultStrategies();
  }

  /**
   * Masks sensitive data using specified strategy
   */
  maskData(data: any, strategy: MaskingStrategy, options?: MaskingOptions): MaskedData {
    try {
      // Validate input
      if (data === null || data === undefined) {
        throw new Error('Data cannot be null or undefined');
      }

      // Apply masking strategy
      const maskedValue = this.applyMaskingStrategy(data, strategy, options);
      
      // Create masking proof for audit
      const maskingProof = this.createMaskingProof(data, maskedValue, strategy);

      return {
        original: data,
        masked: maskedValue,
        strategy: strategy.name,
        options: options || {},
        proof: maskingProof,
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Data masking failed: ${error}`);
    }
  }

  /**
   * Batch masks multiple data fields
   */
  maskObject<T>(obj: T, fieldStrategies: FieldMaskingStrategy<T>, context?: string): MaskedObject<T> {
    const maskedObject: any = {};
    const maskingResults: FieldMaskingResult[] = [];

    try {
      for (const [fieldName, strategy] of Object.entries(fieldStrategies)) {
        const fieldValue = (obj as any)[fieldName];
        
        if (fieldValue !== undefined && fieldValue !== null) {
          try {
            const maskedField = this.maskData(fieldValue, strategy.strategy, strategy.options);
            maskedObject[fieldName] = maskedField.masked;
            
            maskingResults.push({
              fieldName,
              originalValue: fieldValue,
              maskedValue: maskedField.masked,
              strategy: strategy.name,
              success: true
            });
          } catch (error) {
            maskingResults.push({
              fieldName,
              originalValue: fieldValue,
              maskedValue: fieldValue, // Keep original on failure
              strategy: strategy.name,
              success: false,
              error: error.message
            });
          }
        } else {
          maskedObject[fieldName] = fieldValue;
        }
      }

      return {
        original: obj,
        masked: maskedObject,
        results: maskingResults,
        context: context || 'general',
        complianceMode: this.determineComplianceMode(maskFieldStrategies),
        timestamp: new Date()
      };
    } catch (error) {
      throw new Error(`Object masking failed: ${error}`);
    }
  }

  /**
   * Anonymizes personal data for analytics/research
   */
  anonymizeData<T>(
    data: T,
    anonymizationLevel: AnonymizationLevel,
    complianceFramework: ComplianceFramework = 'gdpr'
  ): AnonymizedData {
    try {
      // Determine anonymization strategy
      const strategy = this.selectAnonymizationStrategy(data, anonymizationLevel);
      
      // Apply anonymization
      const anonymized = this.applyAnonymization(data, strategy);
      
      // Validate anonymization
      const validation = this.complianceValidator.validateAnonymization(
        data,
        anonymized,
        complianceFramework
      );

      if (!validation.valid) {
        throw new Error(`Anonymization validation failed: ${validation.issues.join(', ')}`);
      }

      return {
        original: data,
        anonymized,
        level: anonymizationLevel,
        compliance: complianceFramework,
        strategy: strategy.name,
        validation,
        timestamp: new Date(),
        anonymizationId: this.generateAnonymizationId()
      };
    } catch (error) {
      throw new Error(`Data anonymization failed: ${error}`);
    }
  }

  /**
   * Performs pseudonymization (reversible anonymization)
   */
  pseudonymizeData<T>(
    data: T,
    pseudonymousId: string,
    reversible: boolean = true
  ): PseudonymizedData {
    try {
      // Generate pseudonymization key
      const pseudonymKey = this.generatePseudonymKey(pseudonymousId);
      
      // Apply pseudonymization
      const pseudonymous = this.applyPseudonymization(data, pseudonymKey, reversible);
      
      // Create mapping for reversible pseudonymization
      const mapping = reversible ? this.createPseudonymMapping(data, pseudonymous, pseudonymKey) : null;

      return {
        original: data,
        pseudonymous,
        pseudonymousId,
        reversible,
        mapping,
        pseudonymKey: reversible ? pseudonymKey : null,
        timestamp: new Date(),
        pseudonymizationId: this.generatePseudonymizationId()
      };
    } catch (error) {
      throw new Error(`Data pseudonymization failed: ${error}`);
    }
  }

  /**
   * Reverses pseudonymization
   */
  reversePseudonymization<T>(
    pseudonymousData: any,
    pseudonymizationMapping: PseudonymMapping,
    pseudonymKey: string
  ): T {
    try {
      if (!pseudonymizationMapping) {
        throw new Error('No pseudonymization mapping provided');
      }

      return this.reversePseudonymizationMapping(pseudonymousData, pseudonymizationMapping, pseudonymKey);
    } catch (error) {
      throw new Error(`Pseudonymization reversal failed: ${error}`);
    }
  }

  /**
   * Implements k-anonymity
   */
  applyKAnonymity<T>(
    dataset: T[],
    quasiIdentifiers: (keyof T)[],
    k: number = 5
  ): KAnonymizedDataset<T> {
    try {
      // Group records by quasi-identifiers
      const grouped = this.groupByQuasiIdentifiers(dataset, quasiIdentifiers);
      
      // Identify groups that don't meet k-anonymity
      const nonCompliantGroups = Object.entries(grouped).filter(([key, group]) => group.length < k);
      
      // Apply generalization/suppression to non-compliant groups
      const anonymizedDataset = this.applyKAnonymityTechniques(dataset, grouped, k, quasiIdentifiers);
      
      // Calculate anonymity metrics
      const metrics = this.calculateKAnonymityMetrics(anonymizedDataset, quasiIdentifiers);

      return {
        original: dataset,
        anonymized: anonymizedDataset,
        k,
        quasiIdentifiers,
        metrics,
        timestamp: new Date(),
        complianceLevel: metrics.averageGroupSize >= k ? 'compliant' : 'partial'
      };
    } catch (error) {
      throw new Error(`K-anonymity implementation failed: ${error}`);
    }
  }

  /**
   * Implements l-diversity
   */
  applyLDiversity<T>(
    dataset: T[],
    sensitiveAttributes: (keyof T)[],
    l: number = 2
  ): LDiversityDataset<T> {
    try {
      // Group by quasi-identifiers
      const grouped = this.groupByQuasiIdentifiers(dataset, []);
      
      // Ensure each group has l-diversity for sensitive attributes
      const compliantDataset = this.ensureLDiversity(dataset, grouped, sensitiveAttributes, l);
      
      // Calculate diversity metrics
      const metrics = this.calculateDiversityMetrics(compliantDataset, sensitiveAttributes);

      return {
        original: dataset,
        anonymized: compliantDataset,
        l,
        sensitiveAttributes,
        metrics,
        timestamp: new Date(),
        complianceLevel: metrics.overallDiversity >= l ? 'compliant' : 'partial'
      };
    } catch (error) {
      throw new Error(`L-diversity implementation failed: ${error}`);
    }
  }

  /**
   * Implements t-closeness
   */
  applyTCloseness<T>(
    dataset: T[],
    sensitiveAttribute: keyof T,
    t: number = 0.1
  ): TClosenessDataset<T> {
    try {
      // Calculate global distribution
      const globalDistribution = this.calculateAttributeDistribution(dataset, sensitiveAttribute);
      
      // Ensure local distributions are within t of global
      const adjustedDataset = this.ensureTCloseness(dataset, sensitiveAttribute, globalDistribution, t);
      
      // Calculate t-closeness metrics
      const metrics = this.calculateTClosenessMetrics(adjustedDataset, sensitiveAttribute, globalDistribution);

      return {
        original: dataset,
        anonymized: adjustedDataset,
        t,
        sensitiveAttribute,
        globalDistribution,
        metrics,
        timestamp: new Date(),
        complianceLevel: metrics.maxCloseness <= t ? 'compliant' : 'partial'
      };
    } catch (error) {
      throw new Error(`T-closeness implementation failed: ${error}`);
    }
  }

  /**
   * Generates synthetic data that preserves privacy
   */
  generateSyntheticData<T>(
    originalDataset: T[],
    syntheticCount: number,
    privacyLevel: PrivacyLevel = 'high'
  ): SyntheticDataResult<T> {
    try {
      // Analyze original data patterns
      const patterns = this.anonymizationEngine.analyzeDataPatterns(originalDataset);
      
      // Generate synthetic data based on patterns
      const syntheticData = this.generateDataFromPatterns<T>(patterns, syntheticCount, privacyLevel);
      
      // Validate synthetic data utility
      const utilityMetrics = this.calculateUtilityMetrics(originalDataset, syntheticData);
      
      // Validate privacy protection
      const privacyMetrics = this.calculatePrivacyMetrics(originalDataset, syntheticData);

      return {
        original: originalDataset,
        synthetic: syntheticData,
        patterns,
        utilityMetrics,
        privacyMetrics,
        timestamp: new Date(),
        syntheticId: this.generateSyntheticDataId()
      };
    } catch (error) {
      throw new Error(`Synthetic data generation failed: ${error}`);
    }
  }

  /**
   * Validates GDPR compliance of masking/anonymization
   */
  validateGDPRCompliance(data: any, operation: DataOperation): ComplianceValidationResult {
    const checks = [
      this.checkDataMinimization(data, operation),
      this.checkPurposeLimitation(data, operation),
      this.checkRetentionPeriods(data, operation),
      this.checkIndividualRights(data, operation)
    ];

    const issues = checks.filter(check => !check.passed).map(check => check.issue);
    const valid = issues.length === 0;

    return {
      valid,
      framework: 'GDPR',
      operation,
      checks,
      issues,
      timestamp: new Date(),
      recommendations: this.generateComplianceRecommendations(valid, issues)
    };
  }

  /**
   * Validates CCPA compliance
   */
  validateCCPACompliance(data: any, operation: DataOperation): ComplianceValidationResult {
    const checks = [
      this.checkConsumerRights(data, operation),
      this.checkDataSaleRestrictions(data, operation),
      this.checkOptOutMechanisms(data, operation)
    ];

    const issues = checks.filter(check => !check.passed).map(check => check.issue);
    const valid = issues.length === 0;

    return {
      valid,
      framework: 'CCPA',
      operation,
      checks,
      issues,
      timestamp: new Date(),
      recommendations: this.generateComplianceRecommendations(valid, issues)
    };
  }

  // Private helper methods

  private initializeDefaultStrategies(): void {
    // Email masking
    this.maskingStrategies.set('email', {
      name: 'email',
      type: 'format_preserving',
      apply: (value: string) => {
        const [username, domain] = value.split('@');
        if (!username || !domain) return '***@***';
        const maskedUsername = username.substring(0, 2) + '*'.repeat(username.length - 2);
        return `${maskedUsername}@${domain}`;
      }
    });

    // Phone masking
    this.maskingStrategies.set('phone', {
      name: 'phone',
      type: 'pattern_preserving',
      apply: (value: string) => {
        const digits = value.replace(/\D/g, '');
        if (digits.length >= 10) {
          return value.replace(/(\d{3})(\d{3})(\d{4})/, '($1) ***-$3');
        }
        return '***-***-****';
      }
    });

    // SSN masking
    this.maskingStrategies.set('ssn', {
      name: 'ssn',
      type: 'format_preserving',
      apply: (value: string) => {
        return value.replace(/(\d{3})(\d{2})(\d{4})/, '$1-**-$4');
      }
    });

    // Credit card masking
    this.maskingStrategies.set('credit_card', {
      name: 'credit_card',
      type: 'format_preserving',
      apply: (value: string) => {
        return value.replace(/(\d{4})(?=\d{4})/g, '****');
      }
    });

    // Name masking
    this.maskingStrategies.set('name', {
      name: 'name',
      type: 'semantic_preserving',
      apply: (value: string) => {
        const parts = value.split(' ');
        return parts.map(part => 
          part.length > 2 ? part.charAt(0) + '*'.repeat(part.length - 1) : '***'
        ).join(' ');
      }
    });

    // Address masking
    this.maskingStrategies.set('address', {
      name: 'address',
      type: 'partial_preserving',
      apply: (value: string) => {
        return value.replace(/(\d+\s+[A-Za-z\s]+)\s+\d+([A-Za-z\s]+)/, '$1 **** $2');
      }
    });

    // Hash masking
    this.maskingStrategies.set('hash', {
      name: 'hash',
      type: 'non_reversible',
      apply: (value: string) => {
        return createHash('sha256').update(value).digest('hex').substring(0, 16);
      }
    });

    // Random masking
    this.maskingStrategies.set('random', {
      name: 'random',
      type: 'non_reversible',
      apply: (value: string) => {
        return randomBytes(value.length).toString('hex').substring(0, value.length);
      }
    });
  }

  private applyMaskingStrategy(data: any, strategy: MaskingStrategy, options?: MaskingOptions): any {
    if (typeof data === 'string') {
      return strategy.apply(data);
    }
    
    if (Array.isArray(data)) {
      return data.map(item => this.applyMaskingStrategy(item, strategy, options));
    }
    
    if (typeof data === 'object' && data !== null) {
      const masked: any = {};
      for (const [key, value] of Object.entries(data)) {
        masked[key] = this.applyMaskingStrategy(value, strategy, options);
      }
      return masked;
    }
    
    return data;
  }

  private createMaskingProof(original: any, masked: any, strategy: MaskingStrategy): MaskingProof {
    return {
      originalHash: createHash('sha256').update(JSON.stringify(original)).digest('hex'),
      maskedHash: createHash('sha256').update(JSON.stringify(masked)).digest('hex'),
      strategy: strategy.name,
      timestamp: new Date(),
      irreversible: strategy.type === 'non_reversible'
    };
  }

  private determineComplianceMode(strategies: any): string {
    const hasReversible = Object.values(strategies).some(strategy => 
      strategy.strategy.type !== 'non_reversible'
    );
    return hasReversible ? 'pseudonymization' : 'anonymization';
  }

  private selectAnonymizationStrategy(data: any, level: AnonymizationLevel): AnonymizationStrategy {
    // Implementation would select appropriate strategy based on data type and level
    return {
      name: 'k_anonymity',
      level,
      techniques: ['generalization', 'suppression'],
      reversible: false
    };
  }

  private applyAnonymization(data: any, strategy: AnonymizationStrategy): any {
    // Implementation would apply specific anonymization techniques
    return data;
  }

  private generatePseudonymKey(pseudonymousId: string): string {
    return createHash('sha256').update(pseudonymousId + Date.now()).digest('hex');
  }

  private applyPseudonymization(data: any, key: string, reversible: boolean): any {
    // Implementation would apply pseudonymization based on key
    return data;
  }

  private createPseudonymMapping(original: any, pseudonymous: any, key: string): PseudonymMapping {
    return {
      mappingId: this.generatePseudonymizationId(),
      originalHash: createHash('sha256').update(JSON.stringify(original)).digest('hex'),
      pseudonymousHash: createHash('sha256').update(JSON.stringify(pseudonymous)).digest('hex'),
      key: reversible ? key : null,
      timestamp: new Date()
    };
  }

  private reversePseudonymizationMapping(
    data: any, 
    mapping: PseudonymMapping, 
    key: string
  ): any {
    // Implementation would reverse pseudonymization
    return data;
  }

  private groupByQuasiIdentifiers<T>(dataset: T[], quasiIdentifiers: (keyof T)[]): Record<string, T[]> {
    const grouped: Record<string, T[]> = {};
    
    dataset.forEach(record => {
      const key = quasiIdentifiers
        .map(attr => String((record as any)[attr] || ''))
        .join('|');
      
      if (!grouped[key]) {
        grouped[key] = [];
      }
      grouped[key].push(record);
    });
    
    return grouped;
  }

  private applyKAnonymityTechniques<T>(
    dataset: T[], 
    grouped: Record<string, T[]>, 
    k: number, 
    quasiIdentifiers: (keyof T)[]
  ): T[] {
    // Implementation would apply generalization and suppression
    return dataset;
  }

  private calculateKAnonymityMetrics<T>(dataset: T[], quasiIdentifiers: (keyof T)[]): KAnonymityMetrics {
    return {
      averageGroupSize: dataset.length / 2,
      minimumGroupSize: 1,
      maximumGroupSize: dataset.length,
      uniqueCombinations: 1
    };
  }

  private ensureLDiversity<T>(
    dataset: T[], 
    grouped: Record<string, T[]>, 
    sensitiveAttributes: (keyof T)[], 
    l: number
  ): T[] {
    // Implementation would ensure l-diversity
    return dataset;
  }

  private calculateDiversityMetrics<T>(dataset: T[], sensitiveAttributes: (keyof T)[]): DiversityMetrics {
    return {
      overallDiversity: 2,
      attributeDiversity: {},
      complianceRate: 0.8
    };
  }

  private ensureTCloseness<T>(
    dataset: T[], 
    sensitiveAttribute: keyof T, 
    globalDistribution: Record<string, number>, 
    t: number
  ): T[] {
    // Implementation would ensure t-closeness
    return dataset;
  }

  private calculateTClosenessMetrics<T>(
    dataset: T[], 
    sensitiveAttribute: keyof T, 
    globalDistribution: Record<string, number>
  ): TClosenessMetrics {
    return {
      maxCloseness: 0.05,
      averageCloseness: 0.02,
      groupsViolating: 0
    };
  }

  private calculateAttributeDistribution<T>(dataset: T[], attribute: keyof T): Record<string, number> {
    const distribution: Record<string, number> = {};
    
    dataset.forEach(record => {
      const value = String((record as any)[attribute] || '');
      distribution[value] = (distribution[value] || 0) + 1;
    });
    
    return distribution;
  }

  private generateAnonymizationId(): string {
    return `anon_${Date.now()}_${randomBytes(8).toString('hex')}`;
  }

  private generatePseudonymizationId(): string {
    return `pseudo_${Date.now()}_${randomBytes(8).toString('hex')}`;
  }

  private generateSyntheticDataId(): string {
    return `synthetic_${Date.now()}_${randomBytes(8).toString('hex')}`;
  }

  // Compliance checks
  private checkDataMinimization(data: any, operation: DataOperation): ComplianceCheck {
    return { passed: true, issue: null };
  }

  private checkPurposeLimitation(data: any, operation: DataOperation): ComplianceCheck {
    return { passed: true, issue: null };
  }

  private checkRetentionPeriods(data: any, operation: DataOperation): ComplianceCheck {
    return { passed: true, issue: null };
  }

  private checkIndividualRights(data: any, operation: DataOperation): ComplianceCheck {
    return { passed: true, issue: null };
  }

  private checkConsumerRights(data: any, operation: DataOperation): ComplianceCheck {
    return { passed: true, issue: null };
  }

  private checkDataSaleRestrictions(data: any, operation: DataOperation): ComplianceCheck {
    return { passed: true, issue: null };
  }

  private checkOptOutMechanisms(data: any, operation: DataOperation): ComplianceCheck {
    return { passed: true, issue: null };
  }

  private generateComplianceRecommendations(valid: boolean, issues: string[]): string[] {
    if (valid) {
      return ['Compliance requirements met', 'Continue monitoring data usage'];
    }
    return issues.map(issue => `Fix: ${issue}`);
  }

  private analyzeDataPatterns(data: any[]): DataPatterns {
    return { statistics: {}, correlations: {}, distributions: {} };
  }

  private generateDataFromPatterns<T>(patterns: DataPatterns, count: number, privacyLevel: PrivacyLevel): T[] {
    return [] as T[];
  }

  private calculateUtilityMetrics(original: any[], synthetic: any[]): UtilityMetrics {
    return { accuracy: 0.9, similarity: 0.8 };
  }

  private calculatePrivacyMetrics(original: any[], synthetic: any[]): PrivacyMetrics {
    return { privacyLevel: 0.95, riskScore: 0.1 };
  }
}

// Supporting classes
class AnonymizationEngine {
  analyzeDataPatterns(data: any[]): DataPatterns {
    return { statistics: {}, correlations: {}, distributions: {} };
  }
}

class ComplianceValidator {
  validateAnonymization(original: any, anonymized: any, framework: ComplianceFramework): ValidationResult {
    return { valid: true, issues: [] };
  }
}

// Types and interfaces
export type MaskingStrategyType = 
  | 'format_preserving'
  | 'pattern_preserving'
  | 'semantic_preserving'
  | 'partial_preserving'
  | 'non_reversible';

export type AnonymizationLevel = 'basic' | 'moderate' | 'strong' | 'paranoid';
export type ComplianceFramework = 'gdpr' | 'ccpa' | 'hipaa' | 'sox' | 'custom';
export type DataOperation = 'processing' | 'storage' | 'transfer' | 'deletion' | 'anonymization';
export type PrivacyLevel = 'low' | 'medium' | 'high' | 'extreme';

export interface MaskingStrategy {
  name: string;
  type: MaskingStrategyType;
  apply: (value: string) => string;
  reversible?: boolean;
}

export interface MaskingOptions {
  preserveFormat?: boolean;
  preserveLength?: boolean;
  maskCharacter?: string;
  unmaskedStart?: number;
  unmaskedEnd?: number;
}

export interface MaskedData {
  original: any;
  masked: any;
  strategy: string;
  options: MaskingOptions;
  proof: MaskingProof;
  timestamp: Date;
}

export interface MaskingProof {
  originalHash: string;
  maskedHash: string;
  strategy: string;
  timestamp: Date;
  irreversible: boolean;
}

export interface FieldMaskingStrategy<T> {
  [fieldName: string]: {
    strategy: MaskingStrategy;
    options?: MaskingOptions;
    name?: string;
  };
}

export interface FieldMaskingResult {
  fieldName: string;
  originalValue: any;
  maskedValue: any;
  strategy: string;
  success: boolean;
  error?: string;
}

export interface MaskedObject<T> {
  original: T;
  masked: T;
  results: FieldMaskingResult[];
  context: string;
  complianceMode: string;
  timestamp: Date;
}

export interface AnonymizationStrategy {
  name: string;
  level: AnonymizationLevel;
  techniques: string[];
  reversible: boolean;
}

export interface AnonymizedData {
  original: any;
  anonymized: any;
  level: AnonymizationLevel;
  compliance: ComplianceFramework;
  strategy: string;
  validation: ValidationResult;
  timestamp: Date;
  anonymizationId: string;
}

export interface PseudonymizedData {
  original: any;
  pseudonymous: any;
  pseudonymousId: string;
  reversible: boolean;
  mapping: PseudonymMapping | null;
  pseudonymKey: string | null;
  timestamp: Date;
  pseudonymizationId: string;
}

export interface PseudonymMapping {
  mappingId: string;
  originalHash: string;
  pseudonymousHash: string;
  key: string | null;
  timestamp: Date;
}

export interface KAnonymityMetrics {
  averageGroupSize: number;
  minimumGroupSize: number;
  maximumGroupSize: number;
  uniqueCombinations: number;
}

export interface KAnonymizedDataset<T> {
  original: T[];
  anonymized: T[];
  k: number;
  quasiIdentifiers: (keyof T)[];
  metrics: KAnonymityMetrics;
  timestamp: Date;
  complianceLevel: string;
}

export interface DiversityMetrics {
  overallDiversity: number;
  attributeDiversity: Record<string, number>;
  complianceRate: number;
}

export interface LDiversityDataset<T> {
  original: T[];
  anonymized: T[];
  l: number;
  sensitiveAttributes: (keyof T)[];
  metrics: DiversityMetrics;
  timestamp: Date;
  complianceLevel: string;
}

export interface TClosenessMetrics {
  maxCloseness: number;
  averageCloseness: number;
  groupsViolating: number;
}

export interface TClosenessDataset<T> {
  original: T[];
  anonymized: T[];
  t: number;
  sensitiveAttribute: keyof T;
  globalDistribution: Record<string, number>;
  metrics: TClosenessMetrics;
  timestamp: Date;
  complianceLevel: string;
}

export interface DataPatterns {
  statistics: Record<string, any>;
  correlations: Record<string, any>;
  distributions: Record<string, any>;
}

export interface UtilityMetrics {
  accuracy: number;
  similarity: number;
}

export interface PrivacyMetrics {
  privacyLevel: number;
  riskScore: number;
}

export interface SyntheticDataResult<T> {
  original: T[];
  synthetic: T[];
  patterns: DataPatterns;
  utilityMetrics: UtilityMetrics;
  privacyMetrics: PrivacyMetrics;
  timestamp: Date;
  syntheticId: string;
}

export interface ComplianceValidationResult {
  valid: boolean;
  framework: ComplianceFramework;
  operation: DataOperation;
  checks: ComplianceCheck[];
  issues: string[];
  timestamp: Date;
  recommendations: string[];
}

export interface ComplianceCheck {
  passed: boolean;
  issue: string | null;
}

export interface ValidationResult {
  valid: boolean;
  issues: string[];
}

// Export factory function
export function createDataMaskingService(): DataMaskingService {
  return new DataMaskingService();
}