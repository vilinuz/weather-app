import { Request, Response, NextFunction } from 'express';

export const validateWeatherQuery = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const { city, country } = req.query;

  if (!city || !country) {
    res.status(400).json({
      error: 'Both city and country parameters are required',
      example: '/api/weather/hourly?city=Berlin&country=Germany'
    });
    return;
  }

  if (typeof city !== 'string' || typeof country !== 'string') {
    res.status(400).json({
      error: 'City and country must be strings'
    });
    return;
  }

  if (city.trim().length === 0 || country.trim().length === 0) {
    res.status(400).json({
      error: 'City and country cannot be empty'
    });
    return;
  }

  if (city.length > 100 || country.length > 100) {
    res.status(400).json({
      error: 'City and country names must be less than 100 characters'
    });
    return;
  }

  next();
};

