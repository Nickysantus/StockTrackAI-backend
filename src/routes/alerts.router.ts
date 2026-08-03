/**
 * @file alerts.router.ts
 * @description Express router for trader notifications and alerts (`/api/alerts`).
 * Exposes endpoints to retrieve active low-stock and overdue-debt warnings,
 * as well as manually marking alerts as resolved.
 */

import { Router, Request, Response } from 'express';
import { getActiveAlerts, resolveAlert } from '../services/alertEngine.service';

const router = Router();

/**
 * @route GET /api/alerts
 * @description Retrieves all unresolved system alerts ordered by newest first.
 */
router.get('/', (req: Request, res: Response): void => {
  try {
    const alerts = getActiveAlerts();
    res.json({ success: true, alerts });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Internal Server Error' });
  }
});

/**
 * @route PATCH /api/alerts/:id/resolve
 * @description Manually marks an alert as resolved (`is_resolved = 1`).
 */
router.patch('/:id/resolve', (req: Request, res: Response): void => {
  try {
    resolveAlert(req.params.id as string);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Internal Server Error' });
  }
});

export default router;

