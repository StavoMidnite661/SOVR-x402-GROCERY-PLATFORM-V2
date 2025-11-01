import { Request, Response, NextFunction } from 'express';
import { validationResult } from 'express-validator';
import { logger } from '../database/logger';
import { ValidationError } from './error-handler';

/**
 * Validation middleware to check for validation errors
 */
export function validationMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const errors = validationResult(req);
  
  if (!errors.isEmpty()) {
    const errorDetails = errors.array().map(error => ({
      field: error.type === 'field' ? error.path : 'unknown',
      message: error.msg,
      value: error.type === 'field' ? error.value : undefined
    }));

    logger.warn('Validation failed', {
      errors: errorDetails,
      url: req.url,
      method: req.method,
      correlationId: req.correlationId
    });

    throw new ValidationError('Validation failed', {
      errors: errorDetails
    });
  }
  
  next();
}

/**
 * Sanitize request body to prevent injection attacks
 */
export function sanitizeBody(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  
  next();
}

/**
 * Sanitize query parameters
 */
export function sanitizeQuery(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeObject(req.query);
  }
  
  next();
}

/**
 * Sanitize object recursively
 */
function sanitizeObject(obj: any): any {
  if (typeof obj === 'string') {
    return sanitizeString(obj);
  }
  
  if (Array.isArray(obj)) {
    return obj.map(item => sanitizeObject(item));
  }
  
  if (obj !== null && typeof obj === 'object') {
    const sanitized: any = {};
    for (const [key, value] of Object.entries(obj)) {
      // Only allow alphanumeric and underscore in keys
      const sanitizedKey = key.replace(/[^a-zA-Z0-9_]/g, '');
      if (sanitizedKey) {
        sanitized[sanitizedKey] = sanitizeObject(value);
      }
    }
    return sanitized;
  }
  
  return obj;
}

/**
 * Sanitize string to prevent XSS and injection
 */
function sanitizeString(str: string): string {
  return str
    .replace(/[<>]/g, '') // Remove < and > to prevent HTML injection
    .replace(/javascript:/gi, '') // Remove javascript: protocols
    .replace(/on\w+=/gi, '') // Remove event handlers
    .trim();
}

/**
 * Validate and sanitize pagination parameters
 */
export function paginationValidator(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const { limit, offset } = req.query;
  
  // Validate limit
  if (limit !== undefined) {
    const limitNum = parseInt(limit as string);
    if (isNaN(limitNum) || limitNum < 1 || limitNum > 1000) {
      throw new ValidationError('Limit must be a number between 1 and 1000');
    }
    req.query.limit = limitNum.toString();
  }
  
  // Validate offset
  if (offset !== undefined) {
    const offsetNum = parseInt(offset as string);
    if (isNaN(offsetNum) || offsetNum < 0) {
      throw new ValidationError('Offset must be a non-negative number');
    }
    req.query.offset = offsetNum.toString();
  }
  
  next();
}

/**
 * Validate UUID format
 */
export function isValidUUID(uuid: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
}

/**
 * Validate email format
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validate phone number format
 */
export function isValidPhoneNumber(phone: string): boolean {
  // Simple phone validation - adjust based on requirements
  const phoneRegex = /^\+?[\d\s\-\(\)]+$/;
  return phoneRegex.test(phone) && phone.length >= 10;
}

/**
 * Validate currency code (ISO 4217)
 */
export function isValidCurrencyCode(currency: string): boolean {
  const validCodes = [
    'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'CNY', 'SEK', 'NZD',
    'BTC', 'ETH', 'USDT', 'BNB', 'XRP', 'ADA', 'SOL', 'DOGE', 'DOT', 'AVAX'
  ];
  return validCodes.includes(currency.toUpperCase());
}

/**
 * Validate blockchain address format
 */
export function isValidBlockchainAddress(address: string, chain: string): boolean {
  if (!address || typeof address !== 'string') {
    return false;
  }
  
  // Ethereum-style addresses
  if (['ethereum', 'polygon', 'bsc', 'arbitrum', 'optimism'].includes(chain.toLowerCase())) {
    const ethAddressRegex = /^0x[a-fA-F0-9]{40}$/;
    return ethAddressRegex.test(address);
  }
  
  // Add validation for other blockchain address formats as needed
  return false;
}

/**
 * Validate amount (numeric string with decimal precision)
 */
export function isValidAmount(amount: string, maxDecimals: number = 18): boolean {
  if (typeof amount !== 'string') {
    return false;
  }
  
  const amountRegex = new RegExp(`^\\d+(\\.\\d{1,${maxDecimals}})?$`);
  return amountRegex.test(amount) && parseFloat(amount) >= 0;
}

/**
 * Validate date range
 */
export function isValidDateRange(startDate: string, endDate?: string): boolean {
  const start = new Date(startDate);
  if (isNaN(start.getTime())) {
    return false;
  }
  
  if (endDate) {
    const end = new Date(endDate);
    if (isNaN(end.getTime()) || start > end) {
      return false;
    }
  }
  
  return true;
}

/**
 * Content-Type validation middleware
 */
export function contentTypeValidator(
  allowedTypes: string[]
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
      const contentType = req.get('Content-Type');
      
      if (!contentType || !allowedTypes.some(type => contentType.includes(type))) {
        throw new ValidationError(
          `Content-Type must be one of: ${allowedTypes.join(', ')}`
        );
      }
    }
    
    next();
  };
}

/**
 * Request size validation middleware
 */
export function requestSizeValidator(maxSize: string) {
  const maxBytes = parseSize(maxSize);
  
  return (req: Request, res: Response, next: NextFunction): void => {
    const contentLength = req.get('Content-Length');
    
    if (contentLength && parseInt(contentLength) > maxBytes) {
      throw new ValidationError(`Request size exceeds limit of ${maxSize}`);
    }
    
    next();
  };
}

/**
 * Parse size string (e.g., '10MB', '1GB') to bytes
 */
function parseSize(sizeStr: string): number {
  const units = {
    B: 1,
    KB: 1024,
    MB: 1024 * 1024,
    GB: 1024 * 1024 * 1024,
    TB: 1024 * 1024 * 1024 * 1024
  };
  
  const match = sizeStr.match(/^(\d+(?:\.\d+)?)\s*([A-Za-z]+)?$/);
  if (!match) {
    return 0;
  }
  
  const value = parseFloat(match[1]);
  const unit = match[2]?.toUpperCase() || 'B';
  
  return value * (units[unit as keyof typeof units] || 1);
}
