/**
 * @file dashboard.router.ts
 * @description Express router for high-level Trader Ops Dashboard statistics (`GET /api/dashboard/stats`).
 * Aggregates inventory valuation, receivables/payables totals, active alert counts,
 * and recent transaction history into a single payload to minimize frontend HTTP round-trips.
 */

import { Router, Request, Response } from 'express';
import { getAllItems, getLowStockItems } from '../services/inventory.service';
import { getAllReceivables, getAllPayables } from '../services/ledger.service';
import { getActiveAlerts } from '../services/alertEngine.service';
import { db } from '../db/database';

const router = Router();

/**
 * @route GET /api/dashboard/stats
 * @description Computes real-time KPIs and returns aggregated summary data for the trader dashboard UI.
 */
router.get('/stats', (req: Request, res: Response): void => {
  try {
    const items = getAllItems();
    const totalInventoryValue = items.reduce((sum, item) => sum + (item.quantity * (item.unit_price || 0)), 0);
    
    const receivables = getAllReceivables();
    const totalReceivables = receivables.reduce((sum, r: any) => sum + (r.balance || 0), 0);
    
    const payables = getAllPayables();
    const totalPayables = payables.reduce((sum, p: any) => sum + (p.balance || 0), 0);
    
    const lowStockCount = getLowStockItems().length;
    
    const activeAlertsCount = getActiveAlerts().length;
    
    const recentTransactions = db.prepare('SELECT * FROM transactions ORDER BY created_at DESC LIMIT 10').all();

    res.json({
      success: true,
      stats: {
        total_inventory_value: totalInventoryValue,
        total_receivables: totalReceivables,
        total_payables: totalPayables,
        low_stock_count: lowStockCount,
        active_alerts_count: activeAlertsCount,
        recent_transactions: recentTransactions
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Internal Server Error' });
  }
});

export default router;

