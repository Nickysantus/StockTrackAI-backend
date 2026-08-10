/**
 * @file security.middleware.ts
 * @description Security and request validation middleware for StockTrackAI.
 * Provides rate-limiting to protect Google Gemini API quotas against abuse,
 * and Zod-based runtime schema validation for incoming REST API payloads.
 */

import rateLimit from 'express-rate-limit';
import { Request, Response, NextFunction } from 'express';
import { z, ZodSchema } from 'zod';

/**
 * Rate limiter middleware configured for `/api/parse` multimodal endpoints.
 * Limits each IP address to 20 requests per 60-second window to protect Gemini API quota.
 */
export const rateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests, please try again later' }
});

/**
 * Higher-order middleware factory that creates an Express request body validator using Zod.
 * Successfully parsed data replaces `req.body` (stripping unknown properties for security).
 *
 * @param schema Zod schema to validate `req.body` against
 * @returns Express middleware handler function
 */
export const validateBody = (schema: ZodSchema) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const parsed = schema.parse(req.body);
      req.body = parsed;
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ success: false, error: error.errors });
        return;
      }
      res.status(400).json({ success: false, error: 'Invalid request body' });
    }
  };
};

/**
 * Authentication middleware that requires a valid Bearer token matching API_SECRET_KEY.
 * Protects all /api/* routes from unauthorized access in production.
 */
export const requireApiAuth = (req: Request, res: Response, next: NextFunction): void => {
  // Allow health checks to pass without auth
  if (req.path === '/health' || req.path === '/') {
    return next();
  }

  const authHeader = req.headers.authorization;
  const secretKey = process.env.API_SECRET_KEY;

  if (!secretKey) {
    // If not configured, we'll allow it for local dev but log a warning
    if (process.env.NODE_ENV !== 'production') {
      return next();
    }
    res.status(500).json({ success: false, error: 'Server configuration error: missing API_SECRET_KEY' });
    return;
  }

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ success: false, error: 'Unauthorized: Missing or invalid Authorization header' });
    return;
  }

  const token = authHeader.split(' ')[1];
  if (token !== secretKey) {
    res.status(403).json({ success: false, error: 'Forbidden: Invalid API token' });
    return;
  }

  next();
};
