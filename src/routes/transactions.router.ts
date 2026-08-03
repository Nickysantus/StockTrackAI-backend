/**
 * @file transactions.router.ts
 * @description Express router for transaction commitment and historical querying (`/api/transactions`).
 * Manages atomic persistence of confirmed transactions, stock level adjustments, party entity resolution,
 * and post-transaction alert engine evaluation.
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { runInTransaction, db } from '../db/database';
import { evaluateAlerts } from '../services/alertEngine.service';
import { findOrCreateItem, findOrCreateParty } from '../services/aliasResolver.service';
import { adjustStock } from '../services/inventory.service';

const router = Router();

// Zod schema for validating individual transaction candidates submitted for commitment
const transactionSchema = z.object({
  type: z.enum(['SALE', 'PURCHASE', 'CREDIT_GIVEN', 'DEBT_PAYMENT']),
  item_name: z.string(),
  quantity: z.number().min(0),
  total_amount: z.number().min(0),
  amount_paid: z.number().min(0),
  amount_owed: z.number().min(0),
  party_name: z.string().optional(),
  party_role: z.enum(['CUSTOMER', 'SUPPLIER']).optional(),
});

const commitTransactionsSchema = z.array(transactionSchema);

/**
 * @route POST /api/transactions
 * @description Atomically commits an array of confirmed transactions.
 * Resolves item/party aliases, adjusts inventory stock levels, inserts ledger records,
 * and evaluates alert triggers (e.g. low stock, overdue debt) within an ACID transaction.
 */
router.post('/', (req: Request, res: Response): void => {
  try {
    const transactions = commitTransactionsSchema.parse(req.body);
    let committedCount = 0;
    
    // Execute all entity resolutions and inventory updates inside an ACID SQLite transaction
    runInTransaction(() => {
      for (const tx of transactions) {
        const unitPrice = tx.total_amount / Math.max(tx.quantity, 1);
        const item = findOrCreateItem(tx.item_name, unitPrice, 0);
        let party = null;
        
        if (tx.party_name && tx.party_role) {
          party = findOrCreateParty(tx.party_name, tx.party_role);
        }

        // Apply inventory stock mutations based on transaction type
        if (tx.type === 'SALE' || tx.type === 'CREDIT_GIVEN') {
          adjustStock(item.id, -tx.quantity);
        } else if (tx.type === 'PURCHASE') {
          adjustStock(item.id, tx.quantity);
        }
        
        const rawText = `${tx.type}: ${tx.quantity} ${tx.item_name} for ${tx.total_amount}`;
        const stmt = db.prepare(`
          INSERT INTO transactions (id, type, item_id, item_name, quantity, total_amount, amount_paid, amount_owed, party_id, party_name, party_role, raw_text, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        
        stmt.run(
          crypto.randomUUID(),
          tx.type,
          item.id,
          tx.item_name,
          tx.quantity,
          tx.total_amount,
          tx.amount_paid,
          tx.amount_owed,
          party?.id || null,
          tx.party_name || null,
          tx.party_role || null,
          rawText,
          new Date().toISOString()
        );
        committedCount++;
      }
    });

    // Post-transaction alert evaluation (e.g. trigger LOW_STOCK alert if item dropped below threshold)
    const generatedAlerts = evaluateAlerts();

    res.json({ success: true, committed_count: committedCount, generated_alerts: generatedAlerts });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ success: false, error: error.errors });
      return;
    }
    res.status(500).json({ success: false, error: error.message || 'Internal Server Error' });
  }
});

/**
 * @route GET /api/transactions
 * @description Retrieves the 50 most recent transactions ordered chronologically by newest first.
 */
router.get('/', (req: Request, res: Response): void => {
  try {
    const transactions = db.prepare('SELECT * FROM transactions ORDER BY created_at DESC LIMIT 50').all();
    res.json({ success: true, transactions });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Internal Server Error' });
  }
});

export default router;

