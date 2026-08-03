import { db, runInTransaction } from './database';
import crypto from 'crypto';

function seed() {
  runInTransaction(() => {
    // Clear existing data for seed
    db.exec(`
      DELETE FROM transactions;
      DELETE FROM alerts;
      DELETE FROM items;
      DELETE FROM parties;
    `);

    // Insert Items
    const insertItem = db.prepare(`
      INSERT INTO items (id, name, category, unit, quantity, unit_price, reorder_threshold)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const items = [
      { id: crypto.randomUUID(), name: 'Rice', category: 'Food', unit: '50kg bag', quantity: 45, unit_price: 42000, reorder_threshold: 10 },
      { id: crypto.randomUUID(), name: 'Sugar', category: 'Food', unit: '50kg bag', quantity: 30, unit_price: 35000, reorder_threshold: 8 },
      { id: crypto.randomUUID(), name: 'Palm Oil', category: 'Food', unit: '25L jerrycan', quantity: 20, unit_price: 28000, reorder_threshold: 5 },
      { id: crypto.randomUUID(), name: 'Flour (Golden Penny)', category: 'Food', unit: '50kg bag', quantity: 15, unit_price: 32000, reorder_threshold: 5 },
      { id: crypto.randomUUID(), name: 'Spaghetti', category: 'Food', unit: 'carton', quantity: 60, unit_price: 8500, reorder_threshold: 15 },
      { id: crypto.randomUUID(), name: 'Groundnut Oil', category: 'Food', unit: '25L', quantity: 12, unit_price: 26000, reorder_threshold: 5 }
    ];

    for (const item of items) {
      insertItem.run(item.id, item.name, item.category, item.unit, item.quantity, item.unit_price, item.reorder_threshold);
    }

    // Insert Parties
    const insertParty = db.prepare(`
      INSERT INTO parties (id, name, role, phone)
      VALUES (?, ?, ?, ?)
    `);

    const parties = [
      { id: crypto.randomUUID(), name: 'Mama Ngozi', role: 'CUSTOMER', phone: '08012345678' },
      { id: crypto.randomUUID(), name: 'Emeka', role: 'CUSTOMER', phone: '08023456789' },
      { id: crypto.randomUUID(), name: 'Alhaji Supplies', role: 'SUPPLIER', phone: '08034567890' },
      { id: crypto.randomUUID(), name: 'Chief Okafor', role: 'CUSTOMER', phone: '08045678901' },
      { id: crypto.randomUUID(), name: 'Unity Foods Ltd', role: 'SUPPLIER', phone: '08056789012' }
    ];

    for (const party of parties) {
      insertParty.run(party.id, party.name, party.role, party.phone);
    }

    // Insert Transactions
    const insertTransaction = db.prepare(`
      INSERT INTO transactions (id, raw_text, type, item_id, item_name, quantity, total_amount, amount_paid, amount_owed, party_id, party_name, party_role)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const t1Id = crypto.randomUUID();
    insertTransaction.run(t1Id, 'Sold 5 bags of Rice to Mama Ngozi for 210000', 'SALE', items[0].id, items[0].name, 5, 210000, 210000, 0, parties[0].id, parties[0].name, parties[0].role);

    const t2Id = crypto.randomUUID();
    insertTransaction.run(t2Id, 'Gave 2 bags of Sugar on credit to Emeka', 'CREDIT_GIVEN', items[1].id, items[1].name, 2, 70000, 0, 70000, parties[1].id, parties[1].name, parties[1].role);

    const t3Id = crypto.randomUUID();
    insertTransaction.run(t3Id, 'Paid Alhaji Supplies 100000 for previous oil', 'DEBT_PAYMENT', null, 'Palm Oil', 0, 100000, 100000, 0, parties[2].id, parties[2].name, parties[2].role);

    // Insert Alerts
    const insertAlert = db.prepare(`
      INSERT INTO alerts (id, type, severity, title, message, reference_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    insertAlert.run(crypto.randomUUID(), 'LOW_STOCK', 'MEDIUM', 'Low Stock: Groundnut Oil', 'Groundnut Oil is running low. 12 units remaining (Threshold: 5). Consider restocking.', items[5].id);
    insertAlert.run(crypto.randomUUID(), 'OVERDUE_DEBT', 'HIGH', 'Unpaid Debt: Emeka', 'Emeka owes 70000 for Sugar.', parties[1].id);

    console.log('Seed completed successfully.');
    console.log(`Seeded ${items.length} items, ${parties.length} parties, 3 transactions, 2 alerts.`);
  });
}

try {
  seed();
} catch (err) {
  console.error('Failed to seed database:', err);
}
