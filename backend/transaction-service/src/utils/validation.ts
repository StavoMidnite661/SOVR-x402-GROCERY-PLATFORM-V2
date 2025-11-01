import Joi from 'joi';

// Transaction validation schemas
export const createTransactionSchema = Joi.object({
  user_id: Joi.string().uuid().required(),
  payment_method_id: Joi.string().uuid().required(),
  amount: Joi.string().pattern(/^\d+(\.\d{1,8})?$/).required(),
  currency: Joi.string().length(3).uppercase().required(),
  description: Joi.string().max(500).optional(),
  metadata: Joi.object().optional(),
  idempotency_key: Joi.string().max(255).optional()
});

export const processPaymentSchema = Joi.object({
  payment_source: Joi.string().valid('card', 'bank', 'crypto', 'balance').required(),
  payment_details: Joi.object({
    payment_method_id: Joi.string().optional(),
    card_token: Joi.string().optional(),
    bank_account_id: Joi.string().optional(),
    wallet_address: Joi.string().optional(),
    extra_data: Joi.object().optional()
  }).required()
});

export const refundRequestSchema = Joi.object({
  transaction_id: Joi.string().uuid().required(),
  amount: Joi.string().pattern(/^\d+(\.\d{1,8})?$/).required(),
  reason: Joi.string().min(10).max(500).required(),
  metadata: Joi.object().optional()
});

export const complianceCheckSchema = Joi.object({
  transaction_id: Joi.string().uuid().required(),
  check_type: Joi.string().valid('kyc', 'aml', 'fraud', 'sanctions').required(),
  data: Joi.object({
    amount: Joi.string().pattern(/^\d+(\.\d{1,8})?$/).required(),
    currency: Joi.string().length(3).uppercase().required(),
    user_id: Joi.string().uuid().required(),
    payment_method_id: Joi.string().uuid().optional(),
    metadata: Joi.object().optional(),
    // Additional fields based on check type
    document_type: Joi.string().valid('passport', 'drivers_license', 'national_id').when('check_type', {
      is: 'kyc',
      then: Joi.required()
    }),
    risk_factors: Joi.array().items(Joi.string()).optional()
  }).required()
});

export const cancelTransactionSchema = Joi.object({
  reason: Joi.string().min(5).max(500).required()
});

export const webhookEventSchema = Joi.object({
  provider: Joi.string().required(),
  event_type: Joi.string().required(),
  data: Joi.object().required(),
  timestamp: Joi.date().optional()
});

// Response schemas
export const transactionResponseSchema = Joi.object({
  success: Joi.boolean().required(),
  data: Joi.object({
    transaction_id: Joi.string().uuid().required(),
    external_id: Joi.string().optional(),
    status: Joi.string().valid('pending', 'processing', 'completed', 'failed', 'cancelled').required(),
    amount: Joi.string().required(),
    currency: Joi.string().length(3).required(),
    created_at: Joi.date().required()
  }).required()
});

export const errorResponseSchema = Joi.object({
  success: Joi.boolean().valid(false).required(),
  error: Joi.string().required(),
  message: Joi.string().optional(),
  details: Joi.array().items(Joi.string()).optional()
});

// Validation middleware factory
export function validateSchema(schema: Joi.ObjectSchema, property: 'body' | 'query' | 'params' = 'body') {
  return (req: any, res: any, next: any) => {
    const { error, value } = schema.validate(req[property], {
      abortEarly: false,
      stripUnknown: true
    });
    
    if (error) {
      return res.status(400).json({
        success: false,
        error: 'Validation error',
        details: error.details.map(detail => detail.message)
      });
    }
    
    req[property] = value;
    next();
  };
}

// Custom validation functions
export const Validators = {
  // Currency validation
  isValidCurrency: (currency: string): boolean => {
    const validCurrencies = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'CNY', 'INR'];
    return validCurrencies.includes(currency.toUpperCase());
  },
  
  // Amount validation
  isValidAmount: (amount: string): boolean => {
    const regex = /^\d+(\.\d{1,8})?$/;
    if (!regex.test(amount)) return false;
    
    const numAmount = parseFloat(amount);
    return numAmount > 0 && numAmount <= 999999999.99;
  },
  
  // Email validation
  isValidEmail: (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  },
  
  // UUID validation
  isValidUUID: (uuid: string): boolean => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  },
  
  // Blockchain address validation
  isValidBlockchainAddress: (address: string, blockchain: string): boolean => {
    switch (blockchain.toLowerCase()) {
      case 'ethereum':
        return /^0x[a-fA-F0-9]{40}$/.test(address);
      case 'bitcoin':
        return /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$|^bc1[a-z0-9]{39,59}$/.test(address);
      case 'polygon':
        return /^0x[a-fA-F0-9]{40}$/.test(address);
      case 'bsc':
        return /^0x[a-fA-F0-9]{40}$/.test(address);
      default:
        return false;
    }
  },
  
  // Transaction ID generation
  generateTransactionId: (): string => {
    return `TXN_${Date.now()}_${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
  },
  
  // Idempotency key validation
  isValidIdempotencyKey: (key: string): boolean => {
    return key.length >= 10 && key.length <= 255 && /^[a-zA-Z0-9-_]+$/.test(key);
  },
  
  // Compliance score validation
  isValidComplianceScore: (score: number): boolean => {
    return score >= 0 && score <= 1;
  },
  
  // Risk level validation
  isValidRiskLevel: (level: string): boolean => {
    const validLevels = ['low', 'medium', 'high', 'critical'];
    return validLevels.includes(level.toLowerCase());
  }
};

// Sanitization functions
export const Sanitizers = {
  // String sanitization
  sanitizeString: (str: string): string => {
    return str.trim().replace(/[<>]/g, '');
  },
  
  // Amount sanitization
  sanitizeAmount: (amount: string): string => {
    return amount.replace(/[^0-9.]/g, '');
  },
  
  // Metadata sanitization
  sanitizeMetadata: (metadata: any): any => {
    if (typeof metadata === 'object' && metadata !== null) {
      const sanitized: any = {};
      for (const [key, value] of Object.entries(metadata)) {
        if (typeof value === 'string') {
          sanitized[key] = this.sanitizeString(value);
        } else {
          sanitized[key] = value;
        }
      }
      return sanitized;
    }
    return metadata;
  },
  
  // Phone number sanitization
  sanitizePhoneNumber: (phone: string): string => {
    return phone.replace(/[^\d+]/g, '');
  },
  
  // Email sanitization
  sanitizeEmail: (email: string): string => {
    return email.toLowerCase().trim();
  }
};

export default {
  createTransactionSchema,
  processPaymentSchema,
  refundRequestSchema,
  complianceCheckSchema,
  cancelTransactionSchema,
  webhookEventSchema,
  validateSchema,
  Validators,
  Sanitizers
};
