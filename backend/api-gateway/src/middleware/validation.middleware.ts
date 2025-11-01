import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import { Logger } from '@/utils/logger';
import { config } from '@/config';
import { AuthenticatedRequest } from '@/types';

export interface ValidationOptions {
  body?: Joi.Schema;
  query?: Joi.Schema;
  params?: Joi.Schema;
  headers?: Joi.Schema;
  sanitize?: boolean;
  stripUnknown?: boolean;
  abortEarly?: boolean;
  allowUnknown?: boolean;
  skipMissingProperties?: boolean;
}

/**
 * Create validation middleware
 */
export const validate = (options: ValidationOptions) => {
  const {
    body,
    query,
    params,
    headers,
    sanitize = true,
    stripUnknown = true,
    abortEarly = true,
    allowUnknown = false,
    skipMissingProperties = false,
  } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const requestId = (req as AuthenticatedRequest).requestId;
      const errors: string[] = [];

      // Validate body
      if (body) {
        const { error, value } = body.validate(req.body, {
          abortEarly,
          allowUnknown,
          stripUnknown,
          skipMissingProperties,
        });

        if (error) {
          errors.push(`Body: ${error.details.map(d => d.message).join(', ')}`);
        } else {
          req.body = sanitize ? sanitizeData(value) : value;
        }
      }

      // Validate query parameters
      if (query) {
        const { error, value } = query.validate(req.query, {
          abortEarly,
          allowUnknown,
          stripUnknown,
          skipMissingProperties,
        });

        if (error) {
          errors.push(`Query: ${error.details.map(d => d.message).join(', ')}`);
        } else {
          req.query = sanitize ? sanitizeData(value) : value;
        }
      }

      // Validate path parameters
      if (params) {
        const { error, value } = params.validate(req.params, {
          abortEarly,
          allowUnknown,
          stripUnknown,
          skipMissingProperties,
        });

        if (error) {
          errors.push(`Params: ${error.details.map(d => d.message).join(', ')}`);
        } else {
          req.params = sanitize ? sanitizeData(value) : value;
        }
      }

      // Validate headers
      if (headers) {
        const { error, value } = headers.validate(req.headers, {
          abortEarly,
          allowUnknown: true, // Allow unknown headers
          stripUnknown,
          skipMissingProperties,
        });

        if (error) {
          errors.push(`Headers: ${error.details.map(d => d.message).join(', ')}`);
        } else {
          // Don't modify req.headers, just validate
        }
      }

      if (errors.length > 0) {
        Logger.logSecurityEvent('Input Validation Failed', 'medium', {
          requestId,
          endpoint: req.path,
          method: req.method,
          errors,
          body: req.body,
          query: req.query,
          params: req.params,
        });

        return res.status(400).json({
          status: {
            code: 400,
            message: 'Validation failed',
            success: false,
          },
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed',
            details: {
              requestId,
              errors,
            },
          },
          metadata: {
            requestId,
            timestamp: new Date().toISOString(),
            version: config.api.defaultVersion,
          },
        });
      }

      next();
    } catch (error) {
      Logger.error('Validation middleware error', error as Error, {
        endpoint: req.path,
        method: req.method,
      });

      return res.status(500).json({
        status: {
          code: 500,
          message: 'Validation service error',
          success: false,
        },
        error: {
          code: 'VALIDATION_SERVICE_ERROR',
          message: 'An error occurred during input validation',
          details: {
            requestId: (req as AuthenticatedRequest).requestId,
          },
        },
        metadata: {
          requestId: (req as AuthenticatedRequest).requestId || 'unknown',
          timestamp: new Date().toISOString(),
          version: config.api.defaultVersion,
        },
      });
    }
  };
};

/**
 * Sanitize data by removing potentially harmful content
 */
function sanitizeData(data: any): any {
  if (data === null || data === undefined) {
    return data;
  }

  if (typeof data === 'string') {
    // Remove script tags and other potentially harmful content
    return data
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<[^>]*>/g, '') // Remove all HTML tags
      .trim();
  }

  if (Array.isArray(data)) {
    return data.map(sanitizeData);
  }

  if (typeof data === 'object') {
    const sanitized: any = {};
    for (const [key, value] of Object.entries(data)) {
      // Sanitize key to prevent prototype pollution
      const sanitizedKey = sanitizeKey(key);
      if (sanitizedKey) {
        sanitized[sanitizedKey] = sanitizeData(value);
      }
    }
    return sanitized;
  }

  return data;
}

/**
 * Sanitize object keys to prevent prototype pollution
 */
function sanitizeKey(key: string): string {
  // Block keys that could lead to prototype pollution
  const blockedKeys = ['__proto__', 'constructor', 'prototype'];
  
  if (blockedKeys.includes(key)) {
    return '';
  }

  // Remove potentially harmful characters
  return key.replace(/[^a-zA-Z0-9_]/g, '');
}

// Common validation schemas
export const schemas = {
  // MongoDB ObjectId validation
  objectId: Joi.string().pattern(/^[0-9a-fA-F]{24}$/),

  // Email validation
  email: Joi.string().email().max(255).lowercase().trim(),

  // Password validation
  password: Joi.string().min(8).max(128).pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/),

  // UUID validation
  uuid: Joi.string().uuid({ version: 'uuidv4' }),

  // Currency code validation
  currency: Joi.string().length(3).uppercase(),

  // Amount validation (positive number with optional decimals)
  amount: Joi.number().positive().precision(18).max(999999999999999999.999999999999999999),

  // Wallet address validation (basic)
  walletAddress: Joi.string().min(26).max(42).alphanum(),

  // Transaction ID validation
  transactionId: Joi.string().alphanum().min(10).max(128),

  // API key validation
  apiKey: Joi.string().alphanum().min(16).max(128),

  // Pagination validation
  pagination: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
    offset: Joi.number().integer().min(0).default(0),
  }),

  // Date range validation
  dateRange: Joi.object({
    from: Joi.date().iso(),
    to: Joi.date().iso().greater(Joi.ref('from')),
  }),

  // Sort validation
  sort: Joi.object({
    sortBy: Joi.string().valid('createdAt', 'updatedAt', 'amount', 'balance').default('createdAt'),
    sortOrder: Joi.string().valid('asc', 'desc').default('desc'),
  }),

  // KYC level validation
  kycLevel: Joi.number().integer().min(0).max(3),

  // Risk level validation
  riskLevel: Joi.string().valid('low', 'medium', 'high'),

  // Status validation
  status: Joi.string().valid('active', 'inactive', 'pending', 'suspended', 'closed'),

  // Currency pair validation (e.g., BTC-USD)
  currencyPair: Joi.string().pattern(/^[A-Z]{3}-[A-Z]{3}$/),
};

// Predefined validation middlewares
export const validatePagination = validate({
  query: schemas.pagination,
});

export const validateDateRange = validate({
  query: schemas.dateRange,
});

export const validateObjectId = (paramName: string = 'id') => validate({
  params: Joi.object({
    [paramName]: schemas.objectId.required(),
  }),
});

export const validateEmail = validate({
  body: Joi.object({
    email: schemas.email.required(),
  }),
});

export const validatePassword = validate({
  body: Joi.object({
    password: schemas.password.required(),
  }),
});

export const validateWalletAddress = validate({
  body: Joi.object({
    address: schemas.walletAddress.required(),
  }),
});

export const validateTransaction = validate({
  body: Joi.object({
    amount: schemas.amount.required(),
    currency: schemas.currency.required(),
    toAddress: schemas.walletAddress.when('currency', {
      is: Joi.string().not('USD', 'EUR', 'GBP'), // Only for crypto
      then: schemas.walletAddress.required(),
      otherwise: Joi.optional(),
    }),
    metadata: Joi.object().optional(),
  }),
});

// Custom validation helpers
export const createCustomValidation = (schema: Joi.Schema, location: 'body' | 'query' | 'params' = 'body') => {
  const locationSchema: any = {};
  locationSchema[location] = schema.required();
  return validate(locationSchema);
};

// Regex patterns for common validations
export const patterns = {
  // Strong password pattern
  password: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,128}$/,

  // Wallet address patterns for different cryptocurrencies
  bitcoin: /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/,
  ethereum: /^0x[a-fA-F0-9]{40}$/,
  litecoin: /^[LM3][a-km-zA-HJ-NP-Z1-9]{26,33}$/,
  ripple: /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/,

  // Transaction hash patterns
  txHash: /^[a-fA-F0-9]{64}$/,

  // API key pattern
  apiKey: /^[a-zA-Z0-9]{16,128}$/,

  // Currency codes (ISO 4217)
  currencyCode: /^[A-Z]{3}$/,
};

// Validation error formatter
export const formatValidationError = (error: Joi.ValidationError): string => {
  return error.details.map(detail => {
    const path = detail.path.join('.');
    return `${path}: ${detail.message}`;
  }).join('; ');
};

export default {
  validate,
  schemas,
  validatePagination,
  validateDateRange,
  validateObjectId,
  validateEmail,
  validatePassword,
  validateWalletAddress,
  validateTransaction,
  createCustomValidation,
  patterns,
  formatValidationError,
};
