import { Request, Response, NextFunction } from 'express';
import { logger } from '../database/logger';
import { AccountServiceError } from '../types';

/**
 * Global error handling middleware
 */
export function errorHandler(
  error: Error | AccountServiceError,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // Log the error
  logger.error('Request error', {
    error: error.message,
    stack: error.stack,
    url: req.url,
    method: req.method,
    userAgent: req.get('User-Agent'),
    ip: req.ip,
    correlationId: req.correlationId
  });

  // Determine status code and error type
  let statusCode = 500;
  let errorType = 'INTERNAL_SERVER_ERROR';
  let details: any = null;

  if (error instanceof AccountServiceError) {
    statusCode = error.statusCode;
    errorType = error.code;
    details = error.details;
  } else if (error.name === 'ValidationError') {
    statusCode = 400;
    errorType = 'VALIDATION_ERROR';
  } else if (error.name === 'UnauthorizedError') {
    statusCode = 401;
    errorType = 'UNAUTHORIZED';
  } else if (error.name === 'ForbiddenError') {
    statusCode = 403;
    errorType = 'FORBIDDEN';
  } else if (error.name === 'NotFoundError') {
    statusCode = 404;
    errorType = 'NOT_FOUND';
  } else if (error.name === 'ConflictError') {
    statusCode = 409;
    errorType = 'CONFLICT';
  } else if (error.name === 'TooManyRequestsError') {
    statusCode = 429;
    errorType = 'RATE_LIMIT_EXCEEDED';
  }

  // Send error response
  const errorResponse: any = {
    success: false,
    error: {
      type: errorType,
      message: error.message,
      timestamp: new Date().toISOString()
    }
  };

  // Include details in development mode
  if (process.env.NODE_ENV === 'development') {
    errorResponse.error.details = details;
    errorResponse.error.stack = error.stack;
  }

  // Include correlation ID if available
  if (req.correlationId) {
    errorResponse.error.correlationId = req.correlationId;
  }

  res.status(statusCode).json(errorResponse);
}

/**
 * Async error wrapper
 * Wraps async route handlers to catch errors automatically
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Create custom error classes
 */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class UnauthorizedError extends Error {
  constructor(message: string = 'Unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends Error {
  constructor(message: string = 'Forbidden') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class TooManyRequestsError extends Error {
  constructor(message: string = 'Too many requests') {
    super(message);
    this.name = 'TooManyRequestsError';
  }
}
