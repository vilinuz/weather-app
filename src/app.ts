// src/app.ts (updated with better error handling)
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import weatherRoutes from './route/weather.routes.js';
import { errorHandler } from './middleware/error.handler.js';
import { weatherRateLimiter } from './middleware/rate.limiter.js';

export const createApp = (): express.Application => {
  const app = express();

  // Trust proxy for accurate IP addresses
  app.set('trust proxy', 1);

  // Security middleware
  app.use(helmet());
  app.use(cors());
  app.use(compression());

  // General rate limiting
  app.use(weatherRateLimiter.middleware);

  // Body parsing middleware
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/api/weather', weatherRoutes);

  // Global error handler (must be last)
  app.use(errorHandler);

  return app;
};

