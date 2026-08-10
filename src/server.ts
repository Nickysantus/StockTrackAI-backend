/**
 * @file server.ts
 * @description Primary Express REST API server entry point for StockTrackAI.
 * Configures global middleware (CORS, JSON body parsing with audio support),
 * registers API route handlers, and starts the HTTP server.
 */

import dotenv from 'dotenv';
dotenv.config();

import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';

// Initialize native SQLite database connection and schema tables on startup
import './db/database';

import parseRouter from './routes/parse.router';
import transactionsRouter from './routes/transactions.router';
import inventoryRouter from './routes/inventory.router';
import ledgerRouter from './routes/ledger.router';
import alertsRouter from './routes/alerts.router';
import dashboardRouter from './routes/dashboard.router';

import { rateLimiter, requireApiAuth } from './middleware/security.middleware';

// Warn if Gemini API key is unconfigured without terminating startup,
// allowing non-AI routes (inventory, ledger, dashboard) to operate during testing.
if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'your_gemini_api_key_here') {
  console.warn('WARNING: GEMINI_API_KEY environment variable is not set. /api/parse calls will fail until configured in .env');
}

const app = express();

// Configure CORS for local Vite development server and production origins
// In production, set CORS_ORIGIN to your Vercel URL (e.g. https://stocktrack.vercel.app)
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));

// Set 10MB payload limit to accommodate inline base64-encoded audio recordings
app.use(express.json({ limit: '10mb' }));

/**
 * @route GET /health
 * @description Quick liveness check endpoint for load balancers and deployment verification.
 */
app.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Protect all /api routes with the secret key middleware
app.use('/api', requireApiAuth);

// Register domain API routers
app.use('/api/parse', rateLimiter, parseRouter);
app.use('/api/transactions', transactionsRouter);
app.use('/api/inventory', inventoryRouter);
app.use('/api/ledger', ledgerRouter);
app.use('/api/alerts', alertsRouter);
app.use('/api/dashboard', dashboardRouter);

/**
 * Global Express error handling middleware.
 * Captures unhandled runtime errors and returns structured JSON responses.
 */
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error(err);
  res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
});

const PORT = process.env.PORT || 5000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
}

export default app;

