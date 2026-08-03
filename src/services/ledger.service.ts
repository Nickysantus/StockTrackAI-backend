/**
 * @file ledger.service.ts
 * @description Credit and debt ledger management service for StockTrackAI.
 * Tracks informal credit given to customers (`CUSTOMER` receivables) and debts owed
 * to market suppliers (`SUPPLIER` payables), including calculation of overdue debt days.
 */

import { db } from '../db/database';
import { Party, Transaction } from '../db/schema';

/**
 * Calculates the current net debt balance for a specific party by summing
 * unpaid transaction credits and subtracting debt repayments.
 *
 * @param partyId Unique ID of the customer or supplier
 * @returns Positive number indicating outstanding balance owed
 */
export function getPartyBalance(partyId: string): number {
  const transactions = db.prepare('SELECT * FROM transactions WHERE party_id = ?').all(partyId) as Transaction[];
  
  let balance = 0;
  for (const t of transactions) {
    if (t.amount_owed > 0 && t.type !== 'DEBT_PAYMENT') {
      balance += t.amount_owed;
    } else if (t.type === 'DEBT_PAYMENT') {
      balance -= t.amount_paid;
    }
  }
  
  return balance;
}

/**
 * Retrieves all customers who currently have an outstanding positive balance (receivables).
 * @returns Array of objects containing the customer `Party` and their total `balance`
 */
export function getAllReceivables(): Array<{ party: Party; balance: number }> {
  const customers = db.prepare('SELECT * FROM parties WHERE role = ?').all('CUSTOMER') as Party[];
  const result: Array<{ party: Party; balance: number }> = [];
  
  for (const customer of customers) {
    const balance = getPartyBalance(customer.id);
    if (balance > 0) {
      result.push({ party: customer, balance });
    }
  }
  
  return result;
}

/**
 * Retrieves all suppliers to whom the trader owes money (payables).
 * @returns Array of objects containing the supplier `Party` and total `balance` owed
 */
export function getAllPayables(): Array<{ party: Party; balance: number }> {
  const suppliers = db.prepare('SELECT * FROM parties WHERE role = ?').all('SUPPLIER') as Party[];
  const result: Array<{ party: Party; balance: number }> = [];
  
  for (const supplier of suppliers) {
    const balance = getPartyBalance(supplier.id);
    if (balance > 0) {
      result.push({ party: supplier, balance });
    }
  }
  
  return result;
}

/**
 * Identifies customers whose oldest unpaid credit transaction is older than a specified number of days.
 *
 * @param daysThreshold Number of days elapsed before debt is considered overdue (default: 30)
 * @returns Array of customers with overdue balances and the age of their oldest unpaid debt
 */
export function getOverdueDebts(daysThreshold: number): Array<{ party: Party; balance: number; oldest_debt_days: number }> {
  const thresholdDate = new Date();
  thresholdDate.setDate(thresholdDate.getDate() - daysThreshold);
  const thresholdIso = thresholdDate.toISOString();

  const customers = db.prepare('SELECT * FROM parties WHERE role = ?').all('CUSTOMER') as Party[];
  const result: Array<{ party: Party; balance: number; oldest_debt_days: number }> = [];

  for (const customer of customers) {
    const balance = getPartyBalance(customer.id);
    if (balance <= 0) continue;

    // Find the oldest credit transaction for this customer
    const oldestUnpaidTransaction = db.prepare(`
      SELECT * FROM transactions 
      WHERE party_id = ? AND (type = 'CREDIT_GIVEN' OR type = 'SALE') AND amount_owed > 0 
      ORDER BY created_at ASC LIMIT 1
    `).get(customer.id) as Transaction | undefined;

    if (oldestUnpaidTransaction && oldestUnpaidTransaction.created_at < thresholdIso) {
      const createdDate = new Date(oldestUnpaidTransaction.created_at);
      const diffTime = Math.abs(new Date().getTime() - createdDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      result.push({ party: customer, balance, oldest_debt_days: diffDays });
    }
  }

  return result;
}

/**
 * Retrieves all parties (customers and suppliers) ordered alphabetically by name.
 * @returns Array of `Party` records
 */
export function getAllParties(): Party[] {
  return db.prepare('SELECT * FROM parties ORDER BY name ASC').all() as Party[];
}

