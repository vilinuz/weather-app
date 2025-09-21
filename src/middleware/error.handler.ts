import { Request, Response, NextFunction } from 'express';
import { isProduction, isDevelopment } from '../config/environment.js';
import { createModuleLogger } from '../logger/logger.js';

const logger = createModuleLogger('error-handler');

export interface AppError extends Error {
  statusCode?: number;
  code?: string;
  isOperational?: boolean;
  details?: any;
}

export class WeatherAppError extends Error implements AppError {
  public statusCode: number;
  public code: string;
  public isOperational: boolean;
  public details?: any;

  constructor(
    message: string,
    statusCode: number = 500,
    code: string = 'INTERNAL_ERROR',
    isOperational: boolean = true,
    details?: any
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    this.details = details;

    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends WeatherAppError {
  constructor(message: string, details?: any) {
    super(message, 400, 'VALIDATION_ERROR', true, details);
  }
}

export class NotFoundError extends WeatherAppError {
  constructor(resource: string = 'Resource') {
    super(`${resource} not found`, 404, 'NOT_FOUND', true);
  }
}

export class ForbiddenError extends WeatherAppError {
  constructor(message: string = 'Forbidden access') {
    super(message, 403, 'FORBIDDEN', true);
  }
}

export class RateLimitError extends WeatherAppError {
  constructor(message: string = 'Rate limit exceeded', retryAfter?: number) {
    super(message, 429, 'RATE_LIMIT_EXCEEDED', true, { retryAfter });
  }
}

export class ServiceUnavailableError extends WeatherAppError {
  constructor(message: string = 'Service temporarily unavailable') {
    super(message, 503, 'SERVICE_UNAVAILABLE', true);
  }
}

export class ExternalServiceError extends WeatherAppError {
  constructor(service: string, message?: string) {
    super(
      message || `External service ${service} is unavailable`,
      502,
      'EXTERNAL_SERVICE_ERROR',
      true,
      { service }
    );
  }
}

interface ErrorResponse {
  error: {
    message: string;
    code: string;
    statusCode: number;
    timestamp: string;
    path: string;
    method: string;
    requestId?: string;
    details?: any;
    stack?: string;
  };
}

// Error classification helper
function classifyError(error: any): {
  statusCode: number;
  code: string;
  message: string;
  isOperational: boolean;
  details?: any;
} {
  // Handle custom app errors
  if (error instanceof WeatherAppError) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
      isOperational: error.isOperational,
      details: error.details,
    };
  }

  // Handle Redis connection errors
  if (error.code === 'ECONNREFUSED' && error.message.includes('Redis')) {
    return {
      statusCode: 503,
      code: 'REDIS_CONNECTION_ERROR',
      message: 'Cache service temporarily unavailable',
      isOperational: true,
    };
  }

  // Handle validation errors (e.g., from express-validator)
  if (error.name === 'ValidationError' || error.type === 'entity.parse.failed') {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid request data',
      isOperational: true,
      details: error.errors || error.body,
    };
  }

  // Handle timeout errors
  if (error.code === 'ETIMEDOUT' || error.name === 'TimeoutError') {
    return {
      statusCode: 504,
      code: 'REQUEST_TIMEOUT',
      message: 'Request timeout',
      isOperational: true,
    };
  }

  // Handle network errors
  if (error.code === 'ENOTFOUND' || error.code === 'ECONNRESET') {
    return {
      statusCode: 502,
      code: 'NETWORK_ERROR',
      message: 'Network connection failed',
      isOperational: true,
    };
  }

  // Handle rate limiting errors (from express-rate-limit)
  if (error.statusCode === 429) {
    return {
      statusCode: 429,
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests',
      isOperational: true,
    };
  }

  // Default to internal server error for unknown errors
  return {
    statusCode: 500,
    code: 'INTERNAL_SERVER_ERROR',
    message: isProduction ? 'Internal server error' : error.message || 'Something went wrong',
    isOperational: false,
  };
}

// Logger function (you can replace this with winston, pino, etc.)
function logError(error: any, req: Request): void {
  const errorInfo = {
    timestamp: new Date().toISOString(),
    method: req.method,
    path: req.path,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    requestId: req.headers['x-request-id'] || 'unknown',
    error: {
      name: error.name,
      message: error.message,
      code: error.code,
      statusCode: error.statusCode,
      stack: error.stack,
    },
    body: req.method !== 'GET' ? req.body : undefined,
    query: req.query,
    params: req.params,
  };

  if (error.statusCode >= 500) {
    logger.error('🔥 Server Error:', JSON.stringify(errorInfo, null, 2));
  } else if (error.statusCode >= 400) {
    logger.warn('⚠️  Client Error:', JSON.stringify(errorInfo, null, 2));
  } else {
    logger.info('ℹ️  Info:', JSON.stringify(errorInfo, null, 2));
  }
}

export const errorHandler = (
  error: any,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // If response was already sent, delegate to default Express error handler
  if (res.headersSent) {
    return next(error);
  }

  // Classify the error
  const { statusCode, code, message, isOperational, details } = classifyError(error);

  // Log the error
  logError({ ...error, statusCode, code }, req);

  // Prepare error response
  const errorResponse: ErrorResponse = {
    error: {
      message,
      code,
      statusCode,
      timestamp: new Date().toISOString(),
      path: req.path,
      method: req.method,
      requestId: req.headers['x-request-id'] as string,
    },
  };

  // Add details in development or for operational errors
  if ((isDevelopment || isOperational) && details) {
    errorResponse.error.details = details;
  }

  // Add stack trace in development
  if (isDevelopment && error.stack) {
    errorResponse.error.stack = error.stack;
  }

  // Set security headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');

  // Send error response
  res.status(statusCode).json(errorResponse);
};

// Async error wrapper to handle async route handlers
export const asyncHandler = (fn: Function) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};


