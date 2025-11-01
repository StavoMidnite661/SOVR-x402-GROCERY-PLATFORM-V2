export * from './ComplianceUtils';

export interface LoggerConfig {
  level: string;
  format: 'json' | 'text';
  outputs: ('console' | 'file' | 'database')[];
  file?: {
    path: string;
    maxSize: string;
    maxFiles: number;
  };
  database?: {
    tableName: string;
  };
}

export class Logger {
  private config: LoggerConfig;

  constructor(config: LoggerConfig) {
    this.config = config;
  }

  async log(level: string, message: string, metadata?: any): Promise<void> {
    const logEntry = {
      timestamp: new Date().toISOString(),
      level: level.toUpperCase(),
      message,
      metadata: metadata || {},
      service: 'compliance-system',
      version: '1.0.0',
    };

    // Console output
    if (this.config.outputs.includes('console')) {
      if (this.config.format === 'json') {
        console.log(JSON.stringify(logEntry));
      } else {
        console.log(`[${logEntry.timestamp}] ${level.toUpperCase()}: ${message}`, metadata || '');
      }
    }

    // File output
    if (this.config.outputs.includes('file') && this.config.file) {
      // Implementation would write to file
      // For now, this is a placeholder
    }

    // Database output
    if (this.config.outputs.includes('database') && this.config.database) {
      // Implementation would write to database
      // For now, this is a placeholder
    }
  }

  info(message: string, metadata?: any): Promise<void> {
    return this.log('info', message, metadata);
  }

  warn(message: string, metadata?: any): Promise<void> {
    return this.log('warn', message, metadata);
  }

  error(message: string, metadata?: any): Promise<void> {
    return this.log('error', message, metadata);
  }

  debug(message: string, metadata?: any): Promise<void> {
    return this.log('debug', message, metadata);
  }
}

export interface CacheConfig {
  ttl: number; // Time to live in seconds
  maxSize: number; // Maximum number of entries
  strategy: 'lru' | 'lfu' | 'fifo';
}

export class Cache {
  private store: Map<string, { value: any; timestamp: number; accessCount: number }>;
  private config: CacheConfig;

  constructor(config: CacheConfig) {
    this.store = new Map();
    this.config = config;
  }

  get(key: string): any | null {
    const entry = this.store.get(key);
    if (!entry) return null;

    // Check if expired
    if (Date.now() - entry.timestamp > this.config.ttl * 1000) {
      this.store.delete(key);
      return null;
    }

    entry.accessCount++;
    return entry.value;
  }

  set(key: string, value: any): void {
    // Check if we need to evict entries
    if (this.store.size >= this.config.maxSize) {
      this.evict();
    }

    this.store.set(key, {
      value,
      timestamp: Date.now(),
      accessCount: 0,
    });
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  has(key: string): boolean {
    return this.get(key) !== null;
  }

  private evict(): void {
    let keyToEvict: string | null = null;
    let minValue = Infinity;

    for (const [key, entry] of this.store) {
      if (entry.accessCount < minValue) {
        minValue = entry.accessCount;
        keyToEvict = key;
      }
    }

    if (keyToEvict) {
      this.store.delete(keyToEvict);
    }
  }

  getStats(): { size: number; maxSize: number; hitRate: number } {
    let totalAccesses = 0;
    let totalHits = 0;

    for (const entry of this.store.values()) {
      totalAccesses += entry.accessCount;
      totalHits += entry.accessCount;
    }

    return {
      size: this.store.size,
      maxSize: this.config.maxSize,
      hitRate: totalAccesses > 0 ? totalHits / totalAccesses : 0,
    };
  }
}

export interface RateLimitConfig {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Maximum requests per window
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
}

export class RateLimiter {
  private requests: Map<string, number[]>;
  private config: RateLimitConfig;

  constructor(config: RateLimitConfig) {
    this.requests = new Map();
    this.config = config;
  }

  isAllowed(identifier: string): boolean {
    const now = Date.now();
    const windowStart = now - this.config.windowMs;

    let userRequests = this.requests.get(identifier) || [];

    // Remove old requests outside the window
    userRequests = userRequests.filter(timestamp => timestamp > windowStart);

    // Check if limit exceeded
    if (userRequests.length >= this.config.maxRequests) {
      return false;
    }

    // Add current request
    userRequests.push(now);
    this.requests.set(identifier, userRequests);

    return true;
  }

  getRemainingRequests(identifier: string): number {
    const now = Date.now();
    const windowStart = now - this.config.windowMs;

    let userRequests = this.requests.get(identifier) || [];
    userRequests = userRequests.filter(timestamp => timestamp > windowStart);

    return Math.max(0, this.config.maxRequests - userRequests.length);
  }

  getResetTime(identifier: string): number {
    const userRequests = this.requests.get(identifier) || [];
    if (userRequests.length === 0) return Date.now();

    const oldestRequest = Math.min(...userRequests);
    return oldestRequest + this.config.windowMs;
  }
}

export class EventEmitter {
  private events: Map<string, Function[]>;

  constructor() {
    this.events = new Map();
  }

  on(event: string, callback: Function): void {
    if (!this.events.has(event)) {
      this.events.set(event, []);
    }
    this.events.get(event)!.push(callback);
  }

  off(event: string, callback: Function): void {
    const callbacks = this.events.get(event);
    if (callbacks) {
      const index = callbacks.indexOf(callback);
      if (index > -1) {
        callbacks.splice(index, 1);
      }
    }
  }

  emit(event: string, ...args: any[]): void {
    const callbacks = this.events.get(event);
    if (callbacks) {
      callbacks.forEach(callback => {
        try {
          callback(...args);
        } catch (error) {
          console.error(`Error in event listener for ${event}:`, error);
        }
      });
    }
  }

  once(event: string, callback: Function): void {
    const onceWrapper = (...args: any[]) => {
      callback(...args);
      this.off(event, onceWrapper);
    };
    this.on(event, onceWrapper);
  }

  removeAllListeners(event?: string): void {
    if (event) {
      this.events.delete(event);
    } else {
      this.events.clear();
    }
  }
}