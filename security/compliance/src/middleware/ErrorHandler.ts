import { Request, Response, NextFunction } from 'express';

export interface AppError extends Error {
  statusCode?: number;
  status?: string;
  isOperational?: boolean;
}

export class ErrorHandler {
  /**
   * Handle all errors in the application
   */
  static handle(error: AppError, req: Request, res: Response, next: NextFunction): void {
    let { statusCode = 500, message, isOperational = false } = error;

    // Set default status code if not provided
    if (!statusCode) {
      statusCode = 500;
    }

    // Handle specific error types
    if (error.name === 'ValidationError') {
      statusCode = 400;
      message = 'Validation failed';
      isOperational = true;
    } else if (error.name === 'CastError') {
      statusCode = 400;
      message = 'Invalid ID format';
      isOperational = true;
    } else if (error.name === 'JsonWebTokenError') {
      statusCode = 401;
      message = 'Invalid token';
      isOperational = true;
    } else if (error.name === 'TokenExpiredError') {
      statusCode = 401;
      message = 'Token expired';
      isOperational = true;
    } else if (error.name === 'MulterError') {
      statusCode = 400;
      message = 'File upload error';
      isOperational = true;
    }

    // Log error for monitoring
    this.logError(error, req);

    // Send error response
    const errorResponse: any = {
      error: this.getErrorType(statusCode),
      message: message || 'Internal server error',
      timestamp: new Date().toISOString(),
      path: req.path,
      method: req.method,
      requestId: req.requestId
    };

    // Add user context if available
    if (req.user) {
      errorResponse.userId = req.user.id;
      errorResponse.userRole = req.user.role;
    }

    // Add stack trace in development
    if (process.env.NODE_ENV === 'development') {
      errorResponse.stack = error.stack;
      errorResponse.details = error;
    }

    // Add additional context for specific status codes
    if (statusCode === 429) {
      errorResponse.retryAfter = Math.ceil((error as any).retryAfter || 60);
    }

    if (statusCode >= 500) {
      errorResponse.requestId = req.requestId;
      // In production, you might want to include a support ID for tracking
    }

    res.status(statusCode).json(errorResponse);
  }

  /**
   * Handle async errors in route handlers
   */
  static asyncHandler(fn: Function) {
    return (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };
  }

  /**
   * Create a custom error
   */
  static createError(message: string, statusCode: number = 500, isOperational: boolean = true): AppError {
    const error = new Error(message) as AppError;
    error.statusCode = statusCode;
    error.isOperational = isOperational;
    return error;
  }

  /**
   * Create a not found error
   */
  static notFound(message: string = 'Resource not found'): AppError {
    return this.createError(message, 404);
  }

  /**
   * Create a validation error
   */
  static validationError(message: string = 'Validation failed'): AppError {
    return this.createError(message, 400);
  }

  /**
   * Create an unauthorized error
   */
  static unauthorized(message: string = 'Unauthorized'): AppError {
    return this.createError(message, 401);
  }

  /**
   * Create a forbidden error
   */
  static forbidden(message: string = 'Forbidden'): AppError {
    return this.createError(message, 403);
  }

  /**
   * Create a conflict error
   */
  static conflict(message: string = 'Resource conflict'): AppError {
    return this.createError(message, 409);
  }

  /**
   * Log error for monitoring and debugging
   */
  private static logError(error: AppError, req: Request): void {
    const errorInfo = {
      timestamp: new Date().toISOString(),
      level: this.getLogLevel(error.statusCode || 500),
      message: error.message,
      stack: error.stack,
      path: req.path,
      method: req.method,
      requestId: req.requestId,
      userId: req.user?.id,
      userRole: req.user?.role,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      statusCode: error.statusCode,
      isOperational: error.isOperational
    };

    if (error.statusCode && error.statusCode >= 500) {
      console.error('🚨 Server Error:', errorInfo);
    } else {
      console.warn('⚠️ Client Error:', errorInfo);
    }

    // In production, you would send this to a logging service like:
    // - Winston with file transport
    // - CloudWatch Logs
    // - ELK Stack
    // - Sentry
    // - DataDog
  }

  /**
   * Get error type based on status code
   */
  private static getErrorType(statusCode: number): string {
    if (statusCode >= 400 && statusCode < 500) {
      if (statusCode === 400) return 'Bad Request';
      if (statusCode === 401) return 'Unauthorized';
      if (statusCode === 403) return 'Forbidden';
      if (statusCode === 404) return 'Not Found';
      if (statusCode === 409) return 'Conflict';
      if (statusCode === 429) return 'Too Many Requests';
      return 'Client Error';
    }
    
    if (statusCode >= 500) {
      return 'Internal Server Error';
    }

    return 'Unknown Error';
  }

  /**
   * Get log level based on status code
   */
  private static getLogLevel(statusCode: number): string {
    if (statusCode >= 500) return 'error';
    if (statusCode >= 400) return 'warn';
    return 'info';
  }

  /**
   * Handle uncaught exceptions
   */
  static handleUncaughtExceptions(): void {
    process.on('uncaughtException', (error: Error) => {
      console.error('🚨 Uncaught Exception:', error);
      console.error('Stack trace:', error.stack);
      
      // Exit gracefully
      process.exit(1);
    });
  }

  /**
   * Handle unhandled promise rejections
   */
  static handleUnhandledRejections(): void {
    process.on('unhandledRejection', (reason: any, promise: Promise<any>) => {
      console.error('🚨 Unhandled Rejection at:', promise, 'reason:', reason);
      
      // Exit gracefully
      process.exit(1);
    });
  }

  /**
   * Handle SIGTERM signal
   */
  static handleSIGTERM(): void {
    process.on('SIGTERM', () => {
      console.log('🛑 SIGTERM received. Shutting down gracefully...');
      process.exit(0);
    });
  }

  /**
   * Handle SIGINT signal
   */
  static handleSIGINT(): void {
    process.on('SIGINT', () => {
      console.log('🛑 SIGINT received. Shutting down gracefully...');
      process.exit(0);
    });
  }

  /**
   * Initialize global error handlers
   */
  static initializeGlobalHandlers(): void {
    this.handleUncaughtExceptions();
    this.handleUnhandledRejections();
    this.handleSIGTERM();
    this.handleSIGINT();
  }

  /**
   * Health check endpoint for error handling
   */
  static healthCheck(req: Request, res: Response): void {
    const health = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      version: process.version,
      environment: process.env.NODE_ENV || 'development',
      services: {
        database: 'available', // In real implementation, would check actual connection
        cache: 'available',
        queue: 'available'
      }
    };

    res.status(200).json(health);
  }

  /**
   * Create a standardized error response
   */
  static createErrorResponse(
    statusCode: number, 
    message: string, 
    details?: any, 
    requestId?: string
  ): any {
    return {
      error: this.getErrorType(statusCode),
      message,
      timestamp: new Date().toISOString(),
      requestId,
      ...(details && { details }),
      ...(process.env.NODE_ENV === 'development' && { stack: new Error().stack })
    };
  }

  /**
   * Middleware to catch async errors
   */
  static catchAsyncErrors(middleware: Function) {
    return (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve(middleware(req, res, next)).catch(next);
    };
  }

  /**
   * Rate limit error handler
   */
  static rateLimitHandler(req: Request, res: Response): void {
    const error = this.createError(
      'Too many requests from this IP, please try again later.',
      429
    ) as any;
    
    error.retryAfter = Math.ceil((req.rateLimit?.resetTime || Date.now()) / 1000);
    this.handle(error, req, res, () => {});
  }

  /**
   * Database error handler
   */
  static handleDatabaseError(error: any, req: Request, res: Response): void {
    let message = 'Database error occurred';
    let statusCode = 500;

    if (error.code === 'SQLITE_CONSTRAINT') {
      message = 'Resource constraint violation';
      statusCode = 409;
    } else if (error.code === 'SQLITE_BUSY') {
      message = 'Database is busy, please try again';
      statusCode = 503;
    }

    const appError = this.createError(message, statusCode);
    this.handle(appError, req, res, () => {});
  }
}
