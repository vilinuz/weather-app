import { Request, Response, NextFunction } from 'express';
import RedisClient from '../config/redis';
import { createModuleLogger } from '../logger/logger.js';

const logger = createModuleLogger('error-handler');

interface RateLimitOptions {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Max requests per window
  keyGenerator?: (req: Request) => string;
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
}

export class RedisRateLimiter {
  private redis;
  private options: Required<RateLimitOptions>;

  constructor(options: RateLimitOptions) {
    this.redis = RedisClient.getInstance().getClient();
    this.options = {
      keyGenerator: (req: Request) => `rate_limit:${req.ip}`,
      skipSuccessfulRequests: false,
      skipFailedRequests: false,
      ...options,
    };
  }

  public middleware = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const key = this.options.keyGenerator(req);
      const windowSeconds = Math.ceil(this.options.windowMs / 1000);
      
      // Increment the counter
      const requestCount = await this.redis.incr(key);

      // Set expiration on first request in window
      if (requestCount === 1) {
        await this.redis.expire(key, windowSeconds);
      }

      // Check if limit exceeded
      if (requestCount > this.options.maxRequests) {
        const ttl = await this.redis.ttl(key);
        
        res.setHeader('X-RateLimit-Limit', this.options.maxRequests);
        res.setHeader('X-RateLimit-Remaining', 0);
        res.setHeader('Retry-After', ttl);

        res.status(429).json({
          error: 'Too Many Requests',
          message: `Rate limit exceeded. Please try again in ${ttl} seconds.`,
          retryAfter: ttl,
        });
        return;
      }

      // Set rate limit headers
      res.setHeader('X-RateLimit-Limit', this.options.maxRequests);
      res.setHeader('X-RateLimit-Remaining', this.options.maxRequests - requestCount);
      
      next();
    } catch (error) {
      logger.error('Rate limiter error:', error);
      next();
    }
  };
}

// Predefined rate limiters
export const weatherRateLimiter = new RedisRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxRequests: 100, // 100 requests per hour
  keyGenerator: (req) => `weather_rate_limit:${req.ip}`,
});

