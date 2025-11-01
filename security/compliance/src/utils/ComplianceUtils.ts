import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  field: string;
  message: string;
  code: string;
}

export interface ValidationWarning {
  field: string;
  message: string;
  suggestion?: string;
}

export class ComplianceValidator {
  static validateEmail(email: string): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    if (!email || typeof email !== 'string') {
      errors.push({
        field: 'email',
        message: 'Email is required',
        code: 'EMAIL_REQUIRED'
      });
    } else {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        errors.push({
          field: 'email',
          message: 'Invalid email format',
          code: 'EMAIL_INVALID'
        });
      }

      if (email.length > 255) {
        warnings.push({
          field: 'email',
          message: 'Email address is unusually long',
          suggestion: 'Consider using a shorter email address'
        });
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  static validateUUID(uuid: string): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    if (!uuid || typeof uuid !== 'string') {
      errors.push({
        field: 'uuid',
        message: 'UUID is required',
        code: 'UUID_REQUIRED'
      });
    } else {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(uuid)) {
        errors.push({
          field: 'uuid',
          message: 'Invalid UUID format',
          code: 'UUID_INVALID'
        });
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  static validateAmount(amount: number, currency: string = 'USD'): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    if (typeof amount !== 'number' || isNaN(amount)) {
      errors.push({
        field: 'amount',
        message: 'Amount must be a valid number',
        code: 'AMOUNT_INVALID'
      });
    } else if (amount < 0) {
      errors.push({
        field: 'amount',
        message: 'Amount cannot be negative',
        code: 'AMOUNT_NEGATIVE'
      });
    } else if (amount > 1000000000) { // $1 billion
      warnings.push({
        field: 'amount',
        message: 'Amount is unusually large',
        suggestion: 'Verify this amount is correct'
      });
    }

    // Currency-specific validations
    if (currency === 'USD' && amount >= 10000) {
      warnings.push({
        field: 'amount',
        message: 'Amount exceeds $10,000 threshold',
        suggestion: 'This may trigger AML reporting requirements'
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  static validateDateRange(startDate: Date, endDate: Date): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    if (!(startDate instanceof Date) || isNaN(startDate.getTime())) {
      errors.push({
        field: 'startDate',
        message: 'Start date is invalid',
        code: 'START_DATE_INVALID'
      });
    }

    if (!(endDate instanceof Date) || isNaN(endDate.getTime())) {
      errors.push({
        field: 'endDate',
        message: 'End date is invalid',
        code: 'END_DATE_INVALID'
      });
    }

    if (startDate >= endDate) {
      errors.push({
        field: 'endDate',
        message: 'End date must be after start date',
        code: 'DATE_RANGE_INVALID'
      });
    }

    const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
    if (daysDiff > 365) {
      warnings.push({
        field: 'dateRange',
        message: 'Date range is over 1 year',
        suggestion: 'Consider using a shorter date range for better performance'
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  static validateComplianceFramework(framework: string): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    const validFrameworks = ['PCI_DSS', 'AML', 'SOX', 'MICA', 'GDPR', 'DORA'];

    if (!framework || typeof framework !== 'string') {
      errors.push({
        field: 'framework',
        message: 'Compliance framework is required',
        code: 'FRAMEWORK_REQUIRED'
      });
    } else if (!validFrameworks.includes(framework.toUpperCase())) {
      errors.push({
        field: 'framework',
        message: `Invalid compliance framework: ${framework}`,
        code: 'FRAMEWORK_INVALID',
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  static validatePhoneNumber(phone: string, countryCode: string = 'US'): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    if (!phone || typeof phone !== 'string') {
      errors.push({
        field: 'phone',
        message: 'Phone number is required',
        code: 'PHONE_REQUIRED'
      });
    } else {
      // Basic phone validation - can be enhanced with country-specific rules
      const phoneRegex = /^\+?[\d\s\-\(\)]{10,}$/;
      if (!phoneRegex.test(phone)) {
        errors.push({
          field: 'phone',
          message: 'Invalid phone number format',
          code: 'PHONE_INVALID'
        });
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  static sanitizeString(input: string, maxLength: number = 1000): string {
    if (typeof input !== 'string') {
      return '';
    }

    // Remove potentially dangerous characters
    let sanitized = input
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<[^>]*>/g, '')
      .replace(/javascript:/gi, '')
      .replace(/on\w+="[^"]*"/gi, '');

    // Truncate if necessary
    if (sanitized.length > maxLength) {
      sanitized = sanitized.substring(0, maxLength);
    }

    return sanitized.trim();
  }

  static validateIdentifier(identifier: string, type: 'account' | 'transaction' | 'document'): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    if (!identifier || typeof identifier !== 'string') {
      errors.push({
        field: 'identifier',
        message: 'Identifier is required',
        code: 'IDENTIFIER_REQUIRED'
      });
    } else {
      switch (type) {
        case 'account':
          if (identifier.length < 8 || identifier.length > 32) {
            errors.push({
              field: 'identifier',
              message: 'Account identifier must be 8-32 characters',
              code: 'ACCOUNT_ID_INVALID'
            });
          }
          break;
        case 'transaction':
          if (!/^[A-Z0-9]{10,20}$/i.test(identifier)) {
            errors.push({
              field: 'identifier',
              message: 'Transaction identifier must be alphanumeric, 10-20 characters',
              code: 'TRANSACTION_ID_INVALID'
            });
          }
          break;
        case 'document':
          if (identifier.length < 5 || identifier.length > 100) {
            errors.push({
              field: 'identifier',
              message: 'Document identifier must be 5-100 characters',
              code: 'DOCUMENT_ID_INVALID'
            });
          }
          break;
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }
}

export class DataSanitizer {
  static sanitizeHTML(html: string): string {
    return ComplianceValidator.sanitizeString(html, 10000);
  }

  static sanitizeJSON(data: any): any {
    if (typeof data === 'string') {
      return this.sanitizeString(data);
    } else if (Array.isArray(data)) {
      return data.map(item => this.sanitizeJSON(item));
    } else if (typeof data === 'object' && data !== null) {
      const sanitized: any = {};
      for (const [key, value] of Object.entries(data)) {
        sanitized[this.sanitizeString(key)] = this.sanitizeJSON(value);
      }
      return sanitized;
    }
    return data;
  }

  static removePII(data: any, fieldsToRemove: string[] = ['ssn', 'credit_card', 'password']): any {
    if (typeof data === 'object' && data !== null) {
      const sanitized: any = {};
      for (const [key, value] of Object.entries(data)) {
        if (fieldsToRemove.some(field => key.toLowerCase().includes(field.toLowerCase()))) {
          sanitized[key] = '[REDACTED]';
        } else {
          sanitized[key] = this.removePII(value, fieldsToRemove);
        }
      }
      return sanitized;
    }
    return data;
  }
}

export class ComplianceUtils {
  static generateId(): string {
    return uuidv4();
  }

  static generateHash(data: string, algorithm: string = 'sha256'): string {
    return crypto.createHash(algorithm).update(data).digest('hex');
  }

  static generateSecureToken(length: number = 32): string {
    return crypto.randomBytes(length).toString('hex');
  }

  static maskSensitiveData(data: string, visibleChars: number = 4): string {
    if (data.length <= visibleChars * 2) {
      return '*'.repeat(data.length);
    }
    const start = data.substring(0, visibleChars);
    const end = data.substring(data.length - visibleChars);
    const middle = '*'.repeat(data.length - (visibleChars * 2));
    return `${start}${middle}${end}`;
  }

  static calculateChecksum(buffer: Buffer): string {
    return crypto.createHash('md5').update(buffer).digest('hex');
  }

  static isBase64(str: string): boolean {
    try {
      return Buffer.from(str, 'base64').toString('base64') === str;
    } catch {
      return false;
    }
  }

  static formatFileSize(bytes: number): string {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(1)} ${units[unitIndex]}`;
  }

  static parseFileSize(sizeStr: string): number {
    const match = sizeStr.match(/^(\d+(?:\.\d+)?)\s*(B|KB|MB|GB|TB)$/i);
    if (!match) return 0;

    const value = parseFloat(match[1]);
    const unit = match[2].toUpperCase();

    const multipliers: Record<string, number> = {
      'B': 1,
      'KB': 1024,
      'MB': 1024 * 1024,
      'GB': 1024 * 1024 * 1024,
      'TB': 1024 * 1024 * 1024 * 1024,
    };

    return value * multipliers[unit];
  }

  static delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  static retry<T>(
    fn: () => Promise<T>,
    maxAttempts: number = 3,
    delayMs: number = 1000
  ): Promise<T> {
    return new Promise(async (resolve, reject) => {
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const result = await fn();
          resolve(result);
          return;
        } catch (error) {
          if (attempt === maxAttempts) {
            reject(error);
            return;
          }
          await this.delay(delayMs * attempt);
        }
      }
    });
  }

  static debounce<T extends (...args: any[]) => any>(
    func: T,
    wait: number
  ): (...args: Parameters<T>) => void {
    let timeout: NodeJS.Timeout;

    return (...args: Parameters<T>) => {
      clearTimeout(timeout);
      timeout = setTimeout(() => func(...args), wait);
    };
  }

  static throttle<T extends (...args: any[]) => any>(
    func: T,
    limit: number
  ): (...args: Parameters<T>) => void {
    let inThrottle: boolean;

    return (...args: Parameters<T>) => {
      if (!inThrottle) {
        func(...args);
        inThrottle = true;
        setTimeout(() => inThrottle = false, limit);
      }
    };
  }

  static deepClone<T>(obj: T): T {
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }

    if (obj instanceof Date) {
      return new Date(obj.getTime()) as unknown as T;
    }

    if (obj instanceof Array) {
      return obj.map(item => this.deepClone(item)) as unknown as T;
    }

    if (typeof obj === 'object') {
      const cloned = {} as { [key: string]: any };
      for (const key in obj) {
        if (obj.hasOwnProperty(key)) {
          cloned[key] = this.deepClone(obj[key]);
        }
      }
      return cloned as T;
    }

    return obj;
  }

  static isValidDate(date: any): boolean {
    return date instanceof Date && !isNaN(date.getTime());
  }

  static parseDate(dateStr: string): Date | null {
    const date = new Date(dateStr);
    return this.isValidDate(date) ? date : null;
  }

  static formatDate(date: Date, format: string = 'YYYY-MM-DD'): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');

    return format
      .replace('YYYY', year.toString())
      .replace('MM', month)
      .replace('DD', day)
      .replace('HH', hours)
      .replace('mm', minutes)
      .replace('ss', seconds);
  }
}