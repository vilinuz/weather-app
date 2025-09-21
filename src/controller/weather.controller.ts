import { Request, Response, NextFunction } from 'express';
import { WeatherService } from '../service/weather.service.js';
import { CacheService } from '../service/cache.service.js';
import { WeatherQuery, WeatherResponse } from '../model/weather.js';
import { 
  ValidationError, 
  asyncHandler 
} from '../middleware/error.handler.js';
import { createModuleLogger } from '../logger/logger.js';

const logger = createModuleLogger('WeatherController');

export class WeatherController {
  private weatherService: WeatherService;
  private cacheService: CacheService;

  constructor() {
    this.weatherService = new WeatherService();
    this.cacheService = new CacheService();
  }

  /**
   * Get hourly weather forecast for a specific city and country
   * GET /api/weather/hourly?city=Berlin&country=Germany
   */
  public getHourlyWeather = asyncHandler(async (
    req: Request<{}, WeatherResponse, {}, WeatherQuery>,
    res: Response<WeatherResponse>,
    next: NextFunction
  ): Promise<void> => {
    const startTime = Date.now();
    const requestId = req.headers['x-request-id'] as string;

    try {
      const { city, country } = req.query;

      // Validate input (additional validation beyond middleware)
      if (!city?.trim() || !country?.trim()) {
        throw new ValidationError('City and country cannot be empty or whitespace');
      }

      // Get weather data (this includes caching and circuit breaker logic)
      const weatherData = await this.weatherService.getHourlyWeather({
        city: city.trim(),
        country: country.trim()
      });

      // Calculate response time
      const responseTime = Date.now() - startTime;

      // Add metadata headers
      res.setHeader('X-Response-Time', `${responseTime}ms`);
      res.setHeader('X-Request-ID', requestId);
      res.setHeader('X-Cache-Status', weatherData.cached ? 'HIT' : 'MISS');

      // Log successful response
      logger.info(`Weather Response [${requestId}]: ${responseTime}ms`);

      // Send response
      res.json(weatherData);
    } catch (error) {
      next(error);
    }
  });

  /**
   * Clear cache for specific city and country
   * DELETE /api/weather/cache?city=Berlin&country=Germany
   */
  public clearCache = asyncHandler(async (
    req: Request<{}, {}, {}, WeatherQuery>,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { city, country } = req.query;

      if (!city || !country) {
        throw new ValidationError('Both city and country parameters are required for cache clearing');
      }

      const cleared = await this.cacheService.invalidate(city, country);

      res.json({
        success: cleared,
        message: cleared 
          ? `Cache cleared for ${city}, ${country}` 
          : `No cache found for ${city}, ${country}`,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Clear all weather cache
   * DELETE /api/weather/cache/all
   */
  public clearAllCache = asyncHandler(async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const cleared = await this.cacheService.clearAll();

      res.json({
        success: true,
        keysCleared: cleared,
        message: `Cleared ${cleared} cache entries`,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      logger.info(`cleared cache for request: ${req}`)
      next(error);
    }
  });

  /**
   * Check if cache exists for specific city and country
   * GET /api/weather/cache/exists?city=Berlin&country=Germany
   */
  public checkCacheExists = asyncHandler(async (
    req: Request<{}, {}, {}, WeatherQuery>,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { city, country } = req.query;

      if (!city || !country) {
        throw new ValidationError('Both city and country parameters are required');
      }

      const exists = await this.cacheService.exists(city, country);
      const ttl = exists ? await this.cacheService.getTTL(city, country) : null;

      res.json({
        exists,
        city,
        country,
        ...(exists && { 
          ttl,
          expiresAt: ttl ? new Date(Date.now() + ttl * 1000).toISOString() : null 
        }),
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  });
}
