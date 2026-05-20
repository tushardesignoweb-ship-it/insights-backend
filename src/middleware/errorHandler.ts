import { Request, Response, NextFunction } from 'express';

interface AppError extends Error {
  statusCode?: number;
  code?: string | number;
  keyValue?: Record<string, unknown>;
  errors?: Record<string, { message: string }>;
  [key: string]: any;
}

const errorHandler = (
  err: AppError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  console.error('Error:', err.message);

  // Mongoose validation error
  if (err.name === 'ValidationError' && err.errors) {
    const messages = Object.values(err.errors).map((e: any) => e.message);
    res.status(400).json({ error: messages.join(', ') });
    return;
  }

  // Mongoose duplicate key error
  if (err.code === 11000 && err.keyValue) {
    const field = Object.keys(err.keyValue)[0];
    res.status(409).json({ error: `${field} already exists.` });
    return;
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    res.status(401).json({ error: 'Invalid token.' });
    return;
  }

  if (err.name === 'TokenExpiredError') {
    res.status(401).json({ error: 'Token expired.' });
    return;
  }

  const statusCode = err.statusCode || 500;
  
  const response: any = {
    error: statusCode === 500 ? 'Internal server error.' : err.message,
  };

  if (err.code) response.code = err.code;
  
  // Include any other relevant properties (like missingScopes)
  Object.keys(err).forEach(key => {
    if (!['statusCode', 'code', 'message', 'name', 'stack'].includes(key)) {
      response[key] = err[key];
    }
  });

  res.status(statusCode).json(response);
};

export default errorHandler;
