/**
 * @file alertEngine.service.ts
 * @description Central alert event bus and evaluation engine for StockTrackAI.
 * Monitors trader inventory for low stock levels and ledgers for overdue customer debts.
 * Automatically generates deduplicated alerts and auto-resolves alerts when stock is replenished
 * or customer balances are paid off.
 */

import { db } from '../db/database';
import { Alert, Item } from '../db/schema';
import * as crypto from 'crypto';
import { getLowStockItems } from './inventory.service';
import { getOverdueDebts } from './ledger.service';

/**
 * Evaluates current system state to generate new alerts and auto-resolve obsolete ones.
 * Designed to be called after transaction commits or on schedule.
 *
 * - Creates `LOW_STOCK` alerts for items at or below reorder threshold (if no active alert exists).
 * - Creates `OVERDUE_DEBT` alerts for customer debts older than 14 days (if no active alert exists).
 * - Auto-resolves active `LOW_STOCK` alerts if item stock exceeds reorder threshold.
 * - Auto-resolves active `OVERDUE_DEBT` alerts if debt balance reaches zero or is no longer overdue.
 *
 * @returns Array of newly generated `Alert` objects
 */
export function evaluateAlerts(): Alert[] {
  const newAlerts: Alert[] = [];
  const now = new Date().toISOString();

  // 1. Evaluate LOW_STOCK alerts with deduplication against active reference_id
  const lowStockItems = getLowStockItems();
  for (const item of lowStockItems) {
    const existingAlert = db.prepare(`
      SELECT * FROM alerts 
      WHERE type = 'LOW_STOCK' AND reference_id = ? AND is_resolved = 0
    `).get(item.id) as Alert | undefined;

    if (!existingAlert) {
      const alert: Alert = {
        id: crypto.randomUUID(),
        type: 'LOW_STOCK',
        severity: 'MEDIUM',
        title: 'Low Stock Alert',
        message: `Item ${item.name} is low on stock (${item.quantity} remaining).`,
        reference_id: item.id,
        is_resolved: 0,
        created_at: now
      };
      db.prepare(`
        INSERT INTO alerts (id, type, severity, title, message, reference_id, is_resolved, created_at)
        VALUES (@id, @type, @severity, @title, @message, @reference_id, @is_resolved, @created_at)
      `).run(alert);
      newAlerts.push(alert);
    }
  }

  // 2. Evaluate OVERDUE_DEBT alerts for customer credit older than 14 days
  const overdueDebts = getOverdueDebts(14);
  for (const debt of overdueDebts) {
    const existingAlert = db.prepare(`
      SELECT * FROM alerts 
      WHERE type = 'OVERDUE_DEBT' AND reference_id = ? AND is_resolved = 0
    `).get(debt.party.id) as Alert | undefined;

    if (!existingAlert) {
      const alert: Alert = {
        id: crypto.randomUUID(),
        type: 'OVERDUE_DEBT',
        severity: 'HIGH',
        title: 'Overdue Debt Alert',
        message: `Customer ${debt.party.name} has an overdue debt of ${debt.balance}.`,
        reference_id: debt.party.id,
        is_resolved: 0,
        created_at: now
      };
      db.prepare(`
        INSERT INTO alerts (id, type, severity, title, message, reference_id, is_resolved, created_at)
        VALUES (@id, @type, @severity, @title, @message, @reference_id, @is_resolved, @created_at)
      `).run(alert);
      newAlerts.push(alert);
    }
  }

  // 3. Auto-resolve LOW_STOCK alerts when items have been restocked
  const activeLowStockAlerts = db.prepare(`
    SELECT * FROM alerts WHERE type = 'LOW_STOCK' AND is_resolved = 0
  `).all() as Alert[];

  for (const alert of activeLowStockAlerts) {
    if (!alert.reference_id) continue;
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(alert.reference_id) as Item | undefined;
    if (item && item.quantity > item.reorder_threshold) {
      resolveAlert(alert.id);
    }
  }

  // 4. Auto-resolve OVERDUE_DEBT alerts when debt is cleared
  const activeOverdueAlerts = db.prepare(`
    SELECT * FROM alerts WHERE type = 'OVERDUE_DEBT' AND is_resolved = 0
  `).all() as Alert[];

  for (const alert of activeOverdueAlerts) {
    if (!alert.reference_id) continue;
    const overdue = getOverdueDebts(14).find(d => d.party.id === alert.reference_id);
    if (!overdue || overdue.balance <= 0) {
      resolveAlert(alert.id);
    }
  }

  return newAlerts;
}

/**
 * Retrieves all currently active (unresolved) alerts ordered by newest first.
 * @returns Array of active `Alert` records
 */
export function getActiveAlerts(): Alert[] {
  return db.prepare('SELECT * FROM alerts WHERE is_resolved = 0 ORDER BY created_at DESC').all() as Alert[];
}

/**
 * Manually or programmatically marks an alert as resolved (`is_resolved = 1`).
 * @param alertId Unique ID of the alert to resolve
 */
export function resolveAlert(alertId: string): void {
  db.prepare('UPDATE alerts SET is_resolved = 1 WHERE id = ?').run(alertId);
}

