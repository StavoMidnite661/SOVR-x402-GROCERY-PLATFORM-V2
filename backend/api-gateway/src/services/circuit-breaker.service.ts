import { CircuitBreakerOptions, CircuitBreakerState } from '@/types';
import { Logger } from '@/utils/logger';
import { config } from '@/config';

export class CircuitBreakerService {
  private breakers: Map<string, CircuitBreaker> = new Map();

  /**
   * Get or create a circuit breaker for a service
   */
  getBreaker(serviceName: string, options?: Partial<CircuitBreakerOptions>): CircuitBreaker {
    const key = serviceName;
    
    if (!this.breakers.has(key)) {
      this.breakers.set(key, new CircuitBreaker(serviceName, options));
      Logger.info('Circuit breaker created', {
        service: serviceName,
        options: options || {},
      });
    }

    return this.breakers.get(key)!;
  }

  /**
   * Execute a function with circuit breaker protection
   */
  async execute<T>(
    serviceName: string,
    operation: () => Promise<T>,
    fallback?: () => Promise<T>
  ): Promise<T> {
    const breaker = this.getBreaker(serviceName);
    return breaker.execute(operation, fallback);
  }

  /**
   * Get circuit breaker statistics
   */
  getStats(): Map<string, CircuitBreakerState> {
    const stats = new Map<string, CircuitBreakerState>();
    
    for (const [name, breaker] of this.breakers) {
      stats.set(name, breaker.getState());
    }

    return stats;
  }

  /**
   * Reset a specific circuit breaker
   */
  reset(serviceName: string): boolean {
    const breaker = this.breakers.get(serviceName);
    if (breaker) {
      breaker.reset();
      Logger.info('Circuit breaker reset', { service: serviceName });
      return true;
    }
    return false;
  }

  /**
   * Reset all circuit breakers
   */
  resetAll(): void {
    for (const [name, breaker] of this.breakers) {
      breaker.reset();
    }
    Logger.info('All circuit breakers reset');
  }
}

export class CircuitBreaker {
  private state: CircuitBreakerState;
  private readonly options: CircuitBreakerOptions;
  private readonly serviceName: string;
  private successThreshold: number = 3; // Number of successes to close the circuit
  private failureThreshold: number;
  private readonly timeout: number;
  private readonly resetTimeout: number;

  constructor(serviceName: string, options?: Partial<CircuitBreakerOptions>) {
    this.serviceName = serviceName;
    this.options = {
      timeout: options?.timeout || config.circuitBreaker.timeout,
      errorThresholdPercentage: options?.errorThresholdPercentage || config.circuitBreaker.errorThreshold,
      resetTimeout: options?.resetTimeout || config.circuitBreaker.resetTimeout,
      monitoring: options?.monitoring ?? true,
    };

    this.timeout = this.options.timeout;
    this.failureThreshold = this.options.errorThresholdPercentage;
    this.resetTimeout = this.options.resetTimeout;

    this.state = {
      state: 'CLOSED',
      failureCount: 0,
      nextAttempt: 0,
      successCount: 0,
    };

    Logger.info('Circuit breaker initialized', {
      service: serviceName,
      options: this.options,
    });
  }

  /**
   * Execute function with circuit breaker protection
   */
  async execute<T>(operation: () => Promise<T>, fallback?: () => Promise<T>): Promise<T> {
    // Check if we can attempt the operation
    if (this.state.state === 'OPEN') {
      if (Date.now() < this.state.nextAttempt) {
        Logger.debug('Circuit breaker is OPEN, request blocked', {
          service: this.serviceName,
          failureCount: this.state.failureCount,
          nextAttempt: this.state.nextAttempt,
        });
        
        // Try fallback if available
        if (fallback) {
          try {
            Logger.info('Executing fallback function', { service: this.serviceName });
            return await fallback();
          } catch (error) {
            Logger.error('Fallback function failed', error as Error, {
              service: this.serviceName,
            });
            throw new Error('Circuit breaker is OPEN and fallback failed');
          }
        }
        
        throw new Error(`Circuit breaker is OPEN for service: ${this.serviceName}`);
      } else {
        // Reset timeout passed, move to HALF_OPEN
        this.state.state = 'HALF_OPEN';
        this.state.successCount = 0;
        Logger.info('Circuit breaker moved to HALF_OPEN', {
          service: this.serviceName,
        });
      }
    }

    try {
      // Execute operation with timeout
      const result = await this.executeWithTimeout(operation);
      
      // Operation succeeded
      this.onSuccess();
      return result;
    } catch (error) {
      // Operation failed
      this.onFailure();
      
      // Try fallback if available
      if (fallback) {
        try {
          Logger.info('Executing fallback after failure', {
            service: this.serviceName,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
          return await fallback();
        } catch (fallbackError) {
          Logger.error('Fallback function also failed', fallbackError as Error, {
            service: this.serviceName,
          });
          throw error; // Throw original error
        }
      }
      
      throw error;
    }
  }

  /**
   * Execute function with timeout
   */
  private async executeWithTimeout<T>(operation: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error(`Operation timed out after ${this.timeout}ms`));
      }, this.timeout);

      operation()
        .then((result) => {
          clearTimeout(timeoutId);
          resolve(result);
        })
        .catch((error) => {
          clearTimeout(timeoutId);
          reject(error);
        });
    });
  }

  /**
   * Handle successful operation
   */
  private onSuccess(): void {
    if (this.state.state === 'HALF_OPEN') {
      this.state.successCount++;
      
      if (this.state.successCount >= this.successThreshold) {
        // Close the circuit after enough successes
        this.state.state = 'CLOSED';
        this.state.failureCount = 0;
        this.state.successCount = 0;
        
        Logger.info('Circuit breaker CLOSED (HALF_OPEN → CLOSED)', {
          service: this.serviceName,
          successCount: this.state.successCount,
        });
      } else {
        Logger.debug('Circuit breaker HALF_OPEN success', {
          service: this.serviceName,
          successCount: this.state.successCount,
          threshold: this.successThreshold,
        });
      }
    } else if (this.state.state === 'CLOSED') {
      // Reset failure count on success in closed state
      this.state.failureCount = 0;
    }
  }

  /**
   * Handle failed operation
   */
  private onFailure(): void {
    this.state.failureCount++;

    if (this.state.state === 'CLOSED') {
      // Check if failure threshold reached
      if (this.state.failureCount >= this.failureThreshold) {
        this.state.state = 'OPEN';
        this.state.nextAttempt = Date.now() + this.resetTimeout;
        
        Logger.warn('Circuit breaker OPENED (CLOSED → OPEN)', {
          service: this.serviceName,
          failureCount: this.state.failureCount,
          threshold: this.failureThreshold,
          nextAttempt: this.state.nextAttempt,
        });
      }
    } else if (this.state.state === 'HALF_OPEN') {
      // Any failure in HALF_OPEN state opens the circuit
      this.state.state = 'OPEN';
      this.state.nextAttempt = Date.now() + this.resetTimeout;
      
      Logger.warn('Circuit breaker OPENED (HALF_OPEN → OPEN)', {
        service: this.serviceName,
        failureCount: this.state.failureCount,
        nextAttempt: this.state.nextAttempt,
      });
    }
  }

  /**
   * Get current circuit breaker state
   */
  getState(): CircuitBreakerState {
    return { ...this.state };
  }

  /**
   * Reset circuit breaker to initial state
   */
  reset(): void {
    const previousState = this.state.state;
    this.state = {
      state: 'CLOSED',
      failureCount: 0,
      nextAttempt: 0,
      successCount: 0,
    };

    Logger.info('Circuit breaker reset', {
      service: this.serviceName,
      previousState,
    });
  }

  /**
   * Manually force circuit breaker to OPEN state
   */
  forceOpen(): void {
    this.state.state = 'OPEN';
    this.state.nextAttempt = Date.now() + this.resetTimeout;
    
    Logger.warn('Circuit breaker manually forced to OPEN', {
      service: this.serviceName,
    });
  }

  /**
   * Manually force circuit breaker to CLOSED state
   */
  forceClose(): void {
    const previousState = this.state.state;
    this.state.state = 'CLOSED';
    this.state.failureCount = 0;
    this.state.successCount = 0;
    
    Logger.info('Circuit breaker manually forced to CLOSED', {
      service: this.serviceName,
      previousState,
    });
  }
}

export default CircuitBreakerService;
