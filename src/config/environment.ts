import { config } from 'dotenv';

config();

interface Environment {
  NODE_ENV: string;
  PORT: number;
  REDIS_HOST?: string;
  REDIS_PORT?: number;
}

export const env: Environment = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '3000', 10),
  REDIS_HOST: process.env.PORT || 'localhost',
  REDIS_PORT: parseInt(process.env.PORT || '6379', 10),
};

export const isDevelopment = env.NODE_ENV === 'development';
export const isProduction = env.NODE_ENV === 'production';

