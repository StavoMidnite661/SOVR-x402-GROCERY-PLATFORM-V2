import Joi from 'joi';
import { Transaction, User, KYCDocument, CompanyInfo } from '@/types';

/**
 * Comprehensive validation schemas for compliance service
 */

// Common validation schemas
export const commonSchemas = {
  uuid: Joi.string().uuid().required(),
  email: Joi.string().email().required(),
  date: Joi.date().iso().required(),
  positiveNumber: Joi.number().positive().required(),
  nonNegativeNumber: Joi.number().min(0).required(),
  currency: Joi.string().length(3).uppercase().required(),
  country: Joi.string().length(2).uppercase().required(),
  phoneNumber: Joi.string().pattern(/^[\+]?[1-9][\d]{0,15}$/).optional(),
  postalCode: Joi.string().alphanum().min(3).max(10).optional(),
  address: Joi.object({
    street: Joi.string().min(1).max(200).required(),
    city: Joi.string().min(1).max(100).required(),
    state: Joi.string().min(1).max(100).required(),
    postalCode: Joi.string().alphanum().min(3).max(10).required(),
    country: Joi.string().length(2).uppercase().required()
  }).required(),
  metadata: Joi.object().pattern(Joi.string(), Joi.any()).default({})
};

// User validation schemas
export const userValidationSchema = Joi.object({
  id: commonSchemas.uuid,
  email: commonSchemas.email,
  firstName: Joi.string().min(1).max(100).required(),
  lastName: Joi.string().min(1).max(100).required(),
  dateOfBirth: Joi.date().max('now').iso().optional(),
  nationality: commonSchemas.country,
  phoneNumber: commonSchemas.phoneNumber,
  address: commonSchemas.address.optional(),
  occupation: Joi.string().max(200).optional(),
  employer: Joi.string().max(200).optional(),
  status: Joi.string().valid('active', 'suspended', 'closed', 'pending_verification').required(),
  kycStatus: Joi.string().valid('not_started', 'in_progress', 'pending_review', 'verified', 'rejected', 'expired').required(),
  createdAt: commonSchemas.date,
  updatedAt: commonSchemas.date,
  lastLoginAt: Joi.date().iso().optional()
});

export const companyValidationSchema = Joi.object({
  name: Joi.string().min(1).max(200).required(),
  registrationNumber: Joi.string().alphanum().min(5).max(50).required(),
  countryOfIncorporation: commonSchemas.country,
  businessType: Joi.string().min(1).max(100).required(),
  directors: Joi.array().items(Joi.object({
    firstName: Joi.string().min(1).max(100).required(),
    lastName: Joi.string().min(1).max(100).required(),
    dateOfBirth: Joi.date().max('now').required(),
    nationality: commonSchemas.country,
    position: Joi.string().min(1).max(100).required(),
    ownershipPercentage: Joi.number().min(0).max(100).required()
  })).min(1).required(),
  beneficialOwners: Joi.array().items(Joi.object({
    firstName: Joi.string().min(1).max(100).required(),
    lastName: Joi.string().min(1).max(100).required(),
    dateOfBirth: Joi.date().max('now').required(),
    nationality: commonSchemas.country,
    ownershipPercentage: Joi.number().min(0).max(100).required(),
    controlPercentage: Joi.number().min(0).max(100).required()
  })).min(1).required(),
  status: Joi.string().valid('active', 'suspended', 'closed').required()
});

// Transaction validation schemas
export const transactionValidationSchema = Joi.object({
  id: commonSchemas.uuid,
  userId: commonSchemas.uuid,
  amount: commonSchemas.positiveNumber.required(),
  currency: commonSchemas.currency,
  type: Joi.string().valid('deposit', 'withdrawal', 'transfer', 'payment', 'exchange').required(),
  status: Joi.string().valid('pending', 'processing', 'completed', 'failed', 'cancelled', 'blocked').required(),
  timestamp: commonSchemas.date,
  description: Joi.string().max(500).optional(),
  merchantId: Joi.string().max(100).optional(),
  merchantCategoryCode: Joi.string().pattern(/^[0-9]{4}$/).optional(),
  location: Joi.object({
    latitude: Joi.number().min(-90).max(90).optional(),
    longitude: Joi.number().min(-180).max(180).optional(),
    city: Joi.string().max(100).optional(),
    country: commonSchemas.country.optional()
  }).optional(),
  ipAddress: Joi.string().ip().optional(),
  deviceId: Joi.string().max(100).optional(),
  metadata: commonSchemas.metadata,
  riskScore: Joi.number().min(0).max(100).required(),
  flags: Joi.array().items(Joi.object({
    type: Joi.string().required(),
    description: Joi.string().required(),
    severity: Joi.string().valid('low', 'medium', 'high', 'critical').required(),
    timestamp: commonSchemas.date
  })).default([]),
  isCrossBorder: Joi.boolean().required(),
  beneficiaryCountry: commonSchemas.country.optional(),
  beneficiaryDetails: Joi.object({
    name: Joi.string().min(1).max(200).required(),
    accountNumber: Joi.string().min(1).max(50).required(),
    bankName: Joi.string().min(1).max(200).required(),
    bankCode: Joi.string().max(20).optional(),
    swiftCode: Joi.string().length(8).optional(),
    country: commonSchemas.country.required(),
    purpose: Joi.string().min(1).max(200).required()
  }).optional()
});

// KYC Document validation schemas
export const kycDocumentValidationSchema = Joi.object({
  id: commonSchemas.uuid,
  userId: commonSchemas.uuid,
  documentType: Joi.string().valid('passport', 'drivers_license', 'national_id', 'proof_of_address', 'bank_statement', 'company_registration').required(),
  documentNumber: Joi.string().min(1).max(100).required(),
  issueDate: Joi.date().iso().optional(),
  expiryDate: Joi.date().iso().min('now').optional(),
  issuingCountry: commonSchemas.country,
  filePath: Joi.string().min(1).max(500).required(),
  status: Joi.string().valid('uploaded', 'processing', 'verified', 'rejected', 'expired').required(),
  verifiedAt: Joi.date().iso().optional(),
  verifiedBy: commonSchemas.uuid.optional(),
  rejectionReason: Joi.string().max(500).optional()
});

// Compliance check validation schemas
export const complianceCheckValidationSchema = Joi.object({
  id: commonSchemas.uuid,
  transactionId: commonSchemas.uuid,
  checkType: Joi.string().valid('pci_dss', 'aml', 'kyc', 'sanctions', 'transaction_monitoring', 'cross_border', 'travel_rule', 'fca').required(),
  status: Joi.string().valid('passed', 'failed', 'pending', 'requires_review', 'blocked').required(),
  performedAt: commonSchemas.date,
  result: Joi.object({
    passed: Joi.boolean().required(),
    riskLevel: Joi.string().valid('low', 'medium', 'high', 'critical').required(),
    score: Joi.number().min(0).max(100).required(),
    details: Joi.array().items(Joi.string()).default([]),
    violations: Joi.array().items(Joi.object({
      type: Joi.string().valid('pci_violation', 'aml_violation', 'kyc_violation', 'sanctions_violation', 'regulatory_breach').required(),
      severity: Joi.string().valid('low', 'medium', 'high', 'critical').required(),
      description: Joi.string().required(),
      regulation: Joi.string().required(),
      requiredAction: Joi.string().required(),
      deadline: Joi.date().iso().optional(),
      resolved: Joi.boolean().default(false),
      resolvedAt: Joi.date().iso().optional()
    })).default([]),
    recommendations: Joi.array().items(Joi.string()).default([]),
    nextReviewDate: Joi.date().iso().optional()
  }).required(),
  nextAction: Joi.string().max(500).optional()
});

// Sanctions screening validation schemas
export const sanctionsScreeningValidationSchema = Joi.object({
  id: commonSchemas.uuid,
  subjectType: Joi.string().valid('individual', 'company', 'account', 'transaction').required(),
  subjectId: commonSchemas.uuid,
  status: Joi.string().valid('clean', 'match', 'potential_match', 'review_required').required(),
  screenedAt: commonSchemas.date,
  results: Joi.array().items(Joi.object({
    listType: Joi.string().valid('ofac', 'un', 'eu', 'uk', 'other').required(),
    listName: Joi.string().required(),
    matchType: Joi.string().valid('exact', 'high_similarity', 'medium_similarity', 'low_similarity').required(),
    matchScore: Joi.number().min(0).max(100).required(),
    details: Joi.object().pattern(Joi.string(), Joi.any()).required(),
    active: Joi.boolean().required()
  })).required(),
  riskLevel: Joi.string().valid('low', 'medium', 'high', 'critical').required(),
  nextScreeningDate: Joi.date().iso().required()
});

// AML check validation schemas
export const amlCheckValidationSchema = Joi.object({
  id: commonSchemas.uuid,
  userId: commonSchemas.uuid,
  checkType: Joi.string().valid('pep', 'sanctions', 'adverse_media', 'watchlist', 'negative_news').required(),
  status: Joi.string().valid('completed', 'in_progress', 'failed', 'requires_review').required(),
  performedAt: commonSchemas.date,
  source: Joi.string().required(),
  findings: Joi.array().items(Joi.object({
    type: Joi.string().valid('match', 'potential_match', 'false_positive', 'review_required').required(),
    description: Joi.string().required(),
    source: Joi.string().required(),
    confidence: Joi.number().min(0).max(1).required(),
    verified: Joi.boolean().required()
  })).default([]),
  riskRating: Joi.string().valid('low', 'medium', 'high', 'critical').required(),
  nextReviewDate: Joi.date().iso().required()
});

// FinCEN report validation schemas
export const fincenReportValidationSchema = Joi.object({
  id: commonSchemas.uuid,
  type: Joi.string().valid('ctr', 'sar', 'doep', 'fbar').required(),
  status: Joi.string().valid('draft', 'submitted', 'under_review', 'accepted', 'rejected', 'amended').required(),
  filedAt: Joi.date().iso().optional(),
  submittedBy: commonSchemas.uuid,
  reviewedBy: commonSchemas.uuid.optional(),
  reviewCompletedAt: Joi.date().iso().optional(),
  data: Joi.object({
    subjectInformation: Joi.object({
      firstName: Joi.string().required(),
      lastName: Joi.string().required(),
      dateOfBirth: Joi.date().max('now').required(),
      ssn: Joi.string().pattern(/^[0-9]{9}$/).optional(),
      address: commonSchemas.address.required(),
      identification: Joi.object({
        type: Joi.string().required(),
        number: Joi.string().required(),
        issuingCountry: commonSchemas.country.required()
      }).required()
    }).required(),
    activityInformation: Joi.object({
      amount: commonSchemas.positiveNumber.required(),
      date: commonSchemas.date.required(),
      description: Joi.string().max(500).required()
    }).required(),
    filingInstitution: Joi.object({
      name: Joi.string().required(),
      ein: Joi.string().pattern(/^[0-9]{9}$/).optional(),
      address: commonSchemas.address.required()
    }).required()
  }).required(),
  xmlContent: Joi.string().required(),
  confirmationNumber: Joi.string().max(50).optional()
});

// FCA report validation schemas
export const fcaReportValidationSchema = Joi.object({
  id: commonSchemas.uuid,
  type: Joi.string().valid('confirmation', 'audit', 'monitoring', 'threat_intelligence').required(),
  reportingPeriod: Joi.object({
    startDate: commonSchemas.date.required(),
    endDate: commonSchemas.date.required()
  }).required(),
  status: Joi.string().valid('draft', 'submitted', 'under_review', 'accepted', 'rejected', 'amended').required(),
  data: Joi.object().pattern(Joi.string(), Joi.any()).required(),
  submittedAt: Joi.date().iso().optional(),
  confirmationNumber: Joi.string().max(50).optional(),
  amendments: Joi.array().items(Joi.object({
    field: Joi.string().required(),
    originalValue: Joi.string().required(),
    newValue: Joi.string().required(),
    reason: Joi.string().required(),
    changedAt: commonSchemas.date
  })).default([])
});

// Audit log validation schemas
export const auditLogValidationSchema = Joi.object({
  id: commonSchemas.uuid,
  timestamp: commonSchemas.date,
  userId: commonSchemas.uuid.optional(),
  action: Joi.string().valid('create', 'read', 'update', 'delete', 'login', 'logout', 'transfer', 'block', 'unblock', 'export', 'import').required(),
  resource: Joi.string().min(1).max(100).required(),
  resourceId: commonSchemas.uuid.optional(),
  details: Joi.object().pattern(Joi.string(), Joi.any()).required(),
  ipAddress: Joi.string().ip().optional(),
  userAgent: Joi.string().max(500).optional(),
  result: Joi.string().valid('success', 'failure', 'partial', 'blocked').required(),
  complianceImpact: Joi.object({
    frameworks: Joi.array().items(Joi.string().valid('pci_dss', 'aml', 'kyc', 'fincen', 'fca', 'sox', 'gdpr', 'psd2')).required(),
    severity: Joi.string().valid('low', 'medium', 'high', 'critical').required(),
    remediation: Joi.array().items(Joi.string()).default([]),
    relatedViolations: Joi.array().items(commonSchemas.uuid).default([])
  }).required()
});

// Risk score validation schemas
export const riskScoreValidationSchema = Joi.object({
  entityId: commonSchemas.uuid,
  entityType: Joi.string().valid('user', 'company', 'transaction', 'account').required(),
  score: Joi.number().min(0).max(100).required(),
  level: Joi.string().valid('low', 'medium', 'high', 'critical').required(),
  factors: Joi.array().items(Joi.object({
    type: Joi.string().valid('behavioral', 'geographic', 'transactional', 'historical', 'external').required(),
    weight: Joi.number().min(0).max(1).required(),
    score: Joi.number().min(0).max(100).required(),
    details: Joi.string().required(),
    trend: Joi.string().valid('increasing', 'decreasing', 'stable', 'volatile').required()
  })).required(),
  calculatedAt: commonSchemas.date,
  confidence: Joi.number().min(0).max(1).required(),
  historicalTrend: Joi.array().items(Joi.object({
    date: commonSchemas.date.required(),
    score: Joi.number().min(0).max(100).required(),
    events: Joi.array().items(Joi.string()).default([])
  })).default([]),
  nextAssessmentDate: Joi.date().iso().required()
);

// Utility functions for validation
export function validateUser(user: User): { isValid: boolean; errors?: string[] } {
  const { error } = userValidationSchema.validate(user);
  return {
    isValid: !error,
    errors: error ? error.details.map(detail => detail.message) : undefined
  };
}

export function validateTransaction(transaction: Transaction): { isValid: boolean; errors?: string[] } {
  const { error } = transactionValidationSchema.validate(transaction);
  return {
    isValid: !error,
    errors: error ? error.details.map(detail => detail.message) : undefined
  };
}

export function validateKycDocument(doc: KYCDocument): { isValid: boolean; errors?: string[] } {
  const { error } = kycDocumentValidationSchema.validate(doc);
  return {
    isValid: !error,
    errors: error ? error.details.map(detail => detail.message) : undefined
  };
}

export function validateCompany(company: CompanyInfo): { isValid: boolean; errors?: string[] } {
  const { error } = companyValidationSchema.validate(company);
  return {
    isValid: !error,
    errors: error ? error.details.map(detail => detail.message) : undefined
  };
}

// Sanitization functions
export function sanitizeInput(input: string): string {
  return input.trim().replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
}

export function sanitizeUserInput(input: any): any {
  if (typeof input === 'string') {
    return sanitizeInput(input);
  }
  
  if (Array.isArray(input)) {
    return input.map(sanitizeUserInput);
  }
  
  if (input && typeof input === 'object') {
    const sanitized: any = {};
    for (const [key, value] of Object.entries(input)) {
      sanitized[key] = sanitizeUserInput(value);
    }
    return sanitized;
  }
  
  return input;
}

// PCI DSS validation helpers
export function validateCardData(cardNumber: string, cvv: string, expiryMonth: number, expiryYear: number): { isValid: boolean; errors?: string[] } {
  const errors: string[] = [];
  
  // Basic format validation
  if (!/^[0-9]{13,19}$/.test(cardNumber.replace(/\s/g, ''))) {
    errors.push('Invalid card number format');
  }
  
  if (!/^[0-9]{3,4}$/.test(cvv)) {
    errors.push('Invalid CVV format');
  }
  
  if (expiryMonth < 1 || expiryMonth > 12) {
    errors.push('Invalid expiry month');
  }
  
  const currentYear = new Date().getFullYear();
  if (expiryYear < currentYear || expiryYear > currentYear + 20) {
    errors.push('Invalid expiry year');
  }
  
  return {
    isValid: errors.length === 0,
    errors: errors.length > 0 ? errors : undefined
  };
}

export function validatePciRequirement(data: any, requirement: string): { isValid: boolean; errors?: string[] } {
  const errors: string[] = [];
  
  switch (requirement) {
    case 'encryption':
      if (!data.encrypted || !data.encryptionMethod) {
        errors.push('Payment data must be encrypted');
      }
      break;
    case 'access_control':
      if (!data.userId || !data.permissions) {
        errors.push('Access controls not properly configured');
      }
      break;
    case 'network_security':
      if (!data.firewall || !data.ids) {
        errors.push('Network security controls missing');
      }
      break;
    default:
      errors.push(`Unknown PCI requirement: ${requirement}`);
  }
  
  return {
    isValid: errors.length === 0,
    errors: errors.length > 0 ? errors : undefined
  };
}
