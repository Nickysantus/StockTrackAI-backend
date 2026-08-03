import { describe, it, expect, beforeEach } from 'vitest';
import { db, runInTransaction } from '../src/db/database';
import { getAllItems, adjustStock, getLowStockItems } from '../src/services/inventory.service';
import { getPartyBalance, getAllReceivables } from '../src/services/ledger.service';
import { getActiveAlerts, resolveAlert } from '../src/services/alertEngine.service';
import { resolvePartyAlias } from '../src/services/aliasResolver.service';
import crypto from 'crypto';

describe('StockTrackAI Business Logic & Database Tests', () => {
  beforeEach(() => {
    // Clear and re-seed minimal test data
    runInTransaction(() => {
      db.exec(`
        DELETE FROM transactions;
        DELETE FROM alerts;
        DELETE FROM items;
        DELETE FROM parties;
      `);

      db.prepare(`
        INSERT INTO items (id, name, category, unit, quantity, unit_price, reorder_threshold, created_at, updated_at)
        VALUES (@id, @name, @category, @unit, @quantity, @unit_price, @reorder_threshold, @created_at, @updated_at)
      `).run({
        id: 'item-rice',
        name: 'Rice',
        category: 'Food',
        unit: 'bag',
        quantity: 20,
        unit_price: 40000,
        reorder_threshold: 5,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      db.prepare(`
        INSERT INTO parties (id, name, role, phone, created_at)
        VALUES (@id, @name, @role, @phone, @created_at)
      `).run({
        id: 'party-emeka',
        name: 'Emeka',
        role: 'CUSTOMER',
        phone: '08011112222',
        created_at: new Date().toISOString()
      });
    });
  });

  it('should adjust inventory stock correctly and prevent negative inventory', () => {
    const updated = adjustStock('item-rice', -3);
    expect(updated.quantity).toBe(17);

    expect(() => adjustStock('item-rice', -50)).toThrow(/Insufficient stock/);
  });

  it('should calculate party balance from transactions', () => {
    db.prepare(`
      INSERT INTO transactions (id, raw_text, type, item_id, item_name, quantity, total_amount, amount_paid, amount_owed, party_id, party_name, party_role, created_at)
      VALUES (@id, @raw_text, @type, @item_id, @item_name, @quantity, @total_amount, @amount_paid, @amount_owed, @party_id, @party_name, @party_role, @created_at)
    `).run({
      id: crypto.randomUUID(),
      raw_text: 'Credit sale to Emeka',
      type: 'CREDIT_GIVEN',
      item_id: 'item-rice',
      item_name: 'Rice',
      quantity: 2,
      total_amount: 80000,
      amount_paid: 0,
      amount_owed: 80000,
      party_id: 'party-emeka',
      party_name: 'Emeka',
      party_role: 'CUSTOMER',
      created_at: new Date().toISOString()
    });

    const bal = getPartyBalance('party-emeka');
    expect(bal).toBe(80000);

    const receivables = getAllReceivables();
    expect(receivables.length).toBe(1);
    expect(receivables[0].balance).toBe(80000);
  });

  it('should resolve party alias using fuzzy matcher', () => {
    const party = resolvePartyAlias('emeka store', 'CUSTOMER');
    expect(party).not.toBeNull();
    expect(party?.name).toBe('Emeka');
  });

  it('should rollback transaction on error', () => {
    expect(() => {
      runInTransaction(() => {
        adjustStock('item-rice', -5); // valid -> 15
        adjustStock('item-rice', -100); // throws
      });
    }).toThrow();

    const items = getAllItems();
    const rice = items.find(i => i.id === 'item-rice');
    expect(rice?.quantity).toBe(20); // rolled back to 20!
  });
});
