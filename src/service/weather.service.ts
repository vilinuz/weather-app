import { fetchWeatherApi } from 'openmeteo';
import NodeGeocoder from 'node-geocoder';
import { WeatherHourly, WeatherResponse, WeatherQuery, WEATHER_CONDITIONS } from '../model/weather.js';
import { WeatherAppError } from '../middleware/error.handler.js';
import { CacheService } from './cache.service.js';

export class WeatherService {
  private geocoder: NodeGeocoder.Geocoder;
  private cacheService: CacheService;

  constructor() {
    this.geocoder = NodeGeocoder({
      provider: 'openstreetmap',
    });
    
    this.cacheService = new CacheService();
  }

  public async getHourlyWeather(query: WeatherQuery): Promise<WeatherResponse> {
    const { city, country } = query;

    try {
      const cachedResult = await this.cacheService.get(city, country);
      if (cachedResult) {
        return cachedResult;
      }

      const coordinates = await this.getCoordinates(city, country);
      let { latitude, longitude } = coordinates;
      const weatherData = this.fetchWeatherData(longitude, latitude);
      const formattedData = this.formatWeatherResponse(weatherData);
      
      // Cache the result
      await this.cacheService.set(city, country, formattedData, 1800); // 30 minutes
      
      return formattedData;
    } catch (error) {
      console.error('Weather service error:', error);
      if (error instanceof WeatherAppError) {
        throw error;
      }
      throw new WeatherAppError('Failed to fetch weather data', 500);
    }
  }

  private async getCoordinates(city: string, country: string): Promise<{ latitude: number; longitude: number }> {
    const location = `${city}, ${country}`;
    const geocodeResults = await this.geocoder.geocode(location);
    
    if (geocodeResults.length === 0) {
      throw new WeatherAppError(`Location not found: ${location}`, 404);
    }

    const result = geocodeResults[0];
    if (!result.latitude || !result.longitude) {
      throw new WeatherAppError(`Invalid coordinates for location: ${location}`, 400);
    }

    return {
      latitude: result.latitude,
      longitude: result.longitude,
    };
  }

  private async fetchWeatherData(latitude: number, longitude: number): Promise<any> {
    const params = {
      latitude,
      longitude,
      hourly: ['temperature_2m', 'weather_code'],
      timezone: 'auto',
      forecast_days: 1,
    };

    const url = 'https://api.open-meteo.com/v1/forecast';
    const responses = await fetchWeatherApi(url, params);

    if (!responses || responses.length === 0) {
      throw new WeatherAppError('No weather data received from API', 500);
    }

    return responses[0];
  }

  private formatWeatherResponse(weatherData: any): WeatherResponse {
    const hourly = weatherData.hourly();
    
    if (!hourly) {
      throw new WeatherAppError('Invalid weather data format', 500);
    }

    const temperatures = hourly.variables(0)?.valuesArray();
    const weatherCodes = hourly.variables(1)?.valuesArray();

    if (!temperatures || !weatherCodes) {
      throw new WeatherAppError('Missing temperature or weather condition data', 500);
    }

    const result: WeatherHourly[] = [];
    const currentDate = new Date();
    const currentHour = currentDate.getHours();

    // Get 24 hours starting from current hour
    for (let i = 0; i < 24; i++) {
      const hour = (currentHour + i) % 24;
      const temperature = Math.round(temperatures[i]);
      const weatherCode = Math.round(weatherCodes[i]);
      const condition = WEATHER_CONDITIONS[weatherCode] || 'Unknown';

      result.push({
        hour,
        temperature: `${temperature}°C`,
        condition,
      });
    }

    return { result };
  }
}

