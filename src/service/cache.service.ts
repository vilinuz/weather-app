import RedisClient from '../config/redis.js';
import { WeatherResponse } from '../model/weather.js';

export class CacheService {
  private redis;

  constructor() {
    this.redis = RedisClient.getInstance().getClient();
  }

  private generateCacheKey(city: string, country: string): string {
    return `weather:${city.toLowerCase()}:${country.toLowerCase()}`;
  }

  public async get(city: string, country: string): Promise<WeatherResponse | null> {
    try {
      const key = this.generateCacheKey(city, country);
      const cached = await this.redis.get(key);
      
      if (!cached) {
        console.log(`❌ Cache miss: ${key}`);
        return null;
      }

      console.log(`✅ Cache hit: ${key}`);
      return JSON.parse(cached) as WeatherResponse;
    } catch (error) {
      console.error('Cache get error:', error);
      return null;
    }
  }

  public async set(
    city: string, 
    country: string, 
    data: WeatherResponse, 
    ttlSeconds: number = 1800 // 30 minutes
  ): Promise<void> {
    try {
      const key = this.generateCacheKey(city, country);
      await this.redis.setex(key, ttlSeconds, JSON.stringify(data));
      console.log(`✅ Cached: ${key} (TTL: ${ttlSeconds}s)`);
    } catch (error) {
      console.error('Cache set error:', error);
    }
  }

  public async invalidate(city: string, country: string): Promise<boolean> {
    try {
      const key = this.generateCacheKey(city, country);
      const result = await this.redis.del(key);
      console.log(result ? `✅ Invalidated: ${key}` : `❌ Not found: ${key}`);
      return result > 0;
    } catch (error) {
      console.error('Cache invalidate error:', error);
      return false;
    }
  }

  public async clearAll() {
    this.redis.flushall();
  }
  
  public async getTTL(city: string, country: string): Promise<number> {
    try {
      const key = this.generateCacheKey(city, country);
      return await this.redis.ttl(key);
    } catch (error) {
      console.error('Cache TTL error:', error);
      return -1;
    }
  }

  public async exists(city: string, country: string): Promise<boolean> {
    try {
      const key = this.generateCacheKey(city, country);
      const exists = await this.redis.exists(key);
      return exists === 1;
    } catch (error) {
      console.error('Cache exists error:', error);
      return false;
    }
  }
}

