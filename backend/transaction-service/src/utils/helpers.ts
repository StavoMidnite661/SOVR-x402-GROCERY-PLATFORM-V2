import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';

export class Utils {
  // Generate unique IDs
  static generateId(prefix: string = ''): string {
    const id = uuidv4();
    return prefix ? `${prefix}_${id}` : id;
  }
  
  static generateTransactionId(): string {
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 8);
    return `TXN_${timestamp}_${randomStr}`.toUpperCase();
  }
  
  static generateRefundId(): string {
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 8);
    return `RFD_${timestamp}_${randomStr}`.toUpperCase();
  }
  
  static generateBatchId(): string {
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 8);
    return `STL_${timestamp}_${randomStr}`.toUpperCase();
  }
  
  // Hash functions
  static hashString(input: string, algorithm: string = 'sha256'): string {
    return crypto.createHash(algorithm).update(input).digest('hex');
  }
  
  static hashObject(obj: any, algorithm: string = 'sha256'): string {
    const jsonString = JSON.stringify(obj, Object.keys(obj).sort());
    return this.hashString(jsonString, algorithm);
  }
  
  static generateHMAC(secret: string, data: string): string {
    return crypto.createHmac('sha256', secret).update(data).digest('hex');
  }
  
  // Formatting functions
  static formatCurrency(amount: string | number, currency: string): string {
    const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency
    }).format(numAmount);
  }
  
  static formatPercentage(value: number, decimals: number = 2): string {
    return `${(value * 100).toFixed(decimals)}%`;
  }
  
  static formatDate(date: Date | string): string {
    const d = typeof date === 'string' ? new Date(date) : date;
    return d.toISOString().split('T')[0];
  }
  
  static formatDateTime(date: Date | string): string {
    const d = typeof date === 'string' ? new Date(date) : date;
    return d.toISOString();
  }
  
  // Date functions
  static addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  }
  
  static subtractDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() - days);
    return result;
  }
  
  static isWithinDateRange(date: Date, startDate: Date, endDate: Date): boolean {
    const checkDate = new Date(date);
    return checkDate >= startDate && checkDate <= endDate;
  }
  
  static getBusinessDays(startDate: Date, endDate: Date): number {
    let count = 0;
    const current = new Date(startDate);
    
    while (current <= endDate) {
      const dayOfWeek = current.getDay();
      if (dayOfWeek !== 0 && dayOfWeek !== 6) { // Not Sunday or Saturday
        count++;
      }
      current.setDate(current.getDate() + 1);
    }
    
    return count;
  }
  
  // Number functions
  static roundToDecimalPlaces(value: number, decimalPlaces: number): number {
    return Math.round(value * Math.pow(10, decimalPlaces)) / Math.pow(10, decimalPlaces);
  }
  
  static clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
  }
  
  static isPercentage(value: number): boolean {
    return value >= 0 && value <= 1;
  }
  
  static safeDivide(numerator: number, denominator: number): number {
    if (denominator === 0) return 0;
    return numerator / denominator;
  }
  
  // Array functions
  static chunk<T>(array: T[], chunkSize: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += chunkSize) {
      chunks.push(array.slice(i, i + chunkSize));
    }
    return chunks;
  }
  
  static unique<T>(array: T[]): T[] {
    return [...new Set(array)];
  }
  
  static groupBy<T>(array: T[], key: keyof T): Record<string, T[]> {
    return array.reduce((groups: Record<string, T[]>, item: T) => {
      const group = String(item[key]);
      groups[group] = groups[group] || [];
      groups[group].push(item);
      return groups;
    }, {});
  }
  
  // String functions
  static maskString(str: string, startChars: number = 4, endChars: number = 4, maskChar: string = '*'): string {
    if (str.length <= startChars + endChars) {
      return maskChar.repeat(str.length);
    }
    
    const start = str.substring(0, startChars);
    const end = str.substring(str.length - endChars);
    const middle = maskChar.repeat(Math.max(0, str.length - startChars - endChars));
    
    return start + middle + end;
  }
  
  static truncate(str: string, maxLength: number, suffix: string = '...'): string {
    if (str.length <= maxLength) return str;
    return str.substring(0, maxLength - suffix.length) + suffix;
  }
  
  static capitalizeFirst(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
  }
  
  static toTitleCase(str: string): string {
    return str.replace(/\w\S*/g, (txt) => 
      txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase()
    );
  }
  
  // Object functions
  static omit<T, K extends keyof T>(obj: T, keys: K[]): Omit<T, K> {
    const result = { ...obj };
    keys.forEach(key => delete result[key]);
    return result;
  }
  
  static pick<T, K extends keyof T>(obj: T, keys: K[]): Pick<T, K> {
    const result = {} as Pick<T, K>;
    keys.forEach(key => {
      if (key in obj) {
        result[key] = obj[key];
      }
    });
    return result;
  }
  
  static deepClone<T>(obj: T): T {
    if (obj === null || typeof obj !== 'object') return obj;
    if (obj instanceof Date) return new Date(obj.getTime()) as any;
    if (obj instanceof Array) return obj.map(item => this.deepClone(item)) as any;
    if (typeof obj === 'object') {
      const cloned: any = {};
      Object.keys(obj).forEach(key => {
        cloned[key] = this.deepClone((obj as any)[key]);
      });
      return cloned;
    }
    return obj;
  }
  
  // Retry utility with exponential backoff
  static async retry<T>(
    fn: () => Promise<T>,
    maxAttempts: number = 3,
    baseDelay: number = 1000,
    exponentialBackoff: boolean = true
  ): Promise<T> {
    let lastError: Error;
    
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error as Error;
        
        if (attempt === maxAttempts) {
          throw lastError;
        }
        
        const delay = exponentialBackoff 
          ? baseDelay * Math.pow(2, attempt - 1)
          : baseDelay;
        
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    throw lastError!;
  }
  
  // Rate limiting
  static async rateLimit(maxRequests: number, windowMs: number): Promise<{ allow: boolean; remaining: number }> {
    // This would typically use Redis or in-memory storage
    // Simplified implementation
    return {
      allow: true,
      remaining: maxRequests - 1
    };
  }
  
  // Error handling
  static createError(code: string, message: string, details?: any): Error {
    const error = new Error(message);
    (error as any).code = code;
    if (details) {
      (error as any).details = details;
    }
    return error;
  }
  
  static isRetryableError(error: Error): boolean {
    const retryableCodes = [
      'ECONNRESET',
      'ECONNREFUSED',
      'ETIMEDOUT',
      'ENOTFOUND',
      'EAI_AGAIN'
    ];
    
    if ((error as any).code && retryableCodes.includes((error as any).code)) {
      return true;
    }
    
    // Check for HTTP 5xx errors
    if ((error as any).status && (error as any).status >= 500) {
      return true;
    }
    
    return false;
  }
  
  // Performance monitoring
  static measureTime<T>(fn: () => Promise<T>): Promise<{ result: T; duration: number }> {
    const start = Date.now();
    
    return fn().then(result => {
      const duration = Date.now() - start;
      return { result, duration };
    });
  }
  
  static formatDuration(ms: number): string {
    if (ms < 1000) {
      return `${ms}ms`;
    } else if (ms < 60000) {
      return `${(ms / 1000).toFixed(2)}s`;
    } else {
      const minutes = Math.floor(ms / 60000);
      const seconds = ((ms % 60000) / 1000).toFixed(0);
      return `${minutes}m ${seconds}s`;
    }
  }
  
  // Validation utilities
  static isEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
  
  static isUUID(uuid: string): boolean {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  }
  
  static isValidURL(url: string): boolean {
    try {
      new URL(url);
      return true;
    } catch {
      return false;
    }
  }
  
  static sanitizeHtml(str: string): string {
    return str
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
      .replace(/\//g, '&#x2F;');
  }
  
  // Environment utilities
  static isDevelopment(): boolean {
    return process.env.NODE_ENV === 'development';
  }
  
  static isProduction(): boolean {
    return process.env.NODE_ENV === 'production';
  }
  
  static isTest(): boolean {
    return process.env.NODE_ENV === 'test';
  }
  
  // Logging utilities
  static sanitizeLogData(data: any): any {
    const sanitized = this.deepClone(data);
    
    // Mask sensitive fields
    const sensitiveFields = ['password', 'token', 'secret', 'key', 'ssn', 'credit_card'];
    
    const maskSensitiveFields = (obj: any) => {
      if (typeof obj !== 'object' || obj === null) return;
      
      for (const key in obj) {
        if (obj.hasOwnProperty(key)) {
          const lowerKey = key.toLowerCase();
          if (sensitiveFields.some(field => lowerKey.includes(field))) {
            obj[key] = '***REDACTED***';
          } else if (typeof obj[key] === 'object') {
            maskSensitiveFields(obj[key]);
          }
        }
      }
    };
    
    maskSensitiveFields(sanitized);
    return sanitized;
  }
}

export default Utils;
