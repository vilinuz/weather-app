import { Router } from 'express';
import { WeatherController } from '../controller/weather.controller.js';
import { validateWeatherQuery } from '../middleware/validation.js';
import { weatherRateLimiter } from '../middleware/rate.limiter.js';

const router = Router();
const weatherController = new WeatherController();

router.get(
  '/api/forecast/hourly', 
  weatherRateLimiter.middleware,
  validateWeatherQuery, 
  weatherController.getHourlyWeather
);

export default router;

