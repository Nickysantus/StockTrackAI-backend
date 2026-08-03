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

