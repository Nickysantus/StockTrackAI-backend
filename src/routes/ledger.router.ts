/**
 * @file ledger.router.ts
 * @description Express router for credit and debt tracking (`GET /api/ledger`).
 * Provides an aggregated view of customer receivables (credit given) and supplier payables (debts owed).
 */

import { Router, Request, Response } from 'express';
import { getAllReceivables, getAllPayables } from '../services/ledger.service';

const router = Router();

/**
 * @route GET /api/ledger
 * @description Returns current ledger summaries separating customer receivables and supplier payables.
 */
router.get('/', (req: Request, res: Response): void => {
  try {
    const receivables = getAllReceivables();
    const payables = getAllPayables();
    res.json({ success: true, receivables, payables });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Internal Server Error' });
  }
});

export default router;

