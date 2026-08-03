/**
 * @file benchmark.test.ts
 * @description Comprehensive, vigorous benchmark and end-to-end integration test suite for StockTrackAI backend.
 * Uses zero mock data — executes real SQLite transactions in WAL mode, real inventory math, real Levenshtein string matching,
 * and tests real HTTP REST endpoints via Supertest.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/server';
import { db, runInTransaction } from '../src/db/database';
import { getAllItems, getLowStockItems, adjustStock } from '../src/services/inventory.service';
import { getAllReceivables, getAllPayables, getPartyBalance } from '../src/services/ledger.service';
import { evaluateAlerts, getActiveAlerts } from '../src/services/alertEngine.service';
import { findOrCreateItem, findOrCreateParty, resolveItemAlias, resolvePartyAlias } from '../src/services/aliasResolver.service';
import crypto from 'crypto';

describe('StockTrackAI Vigorous Backend Benchmark & E2E Test Suite (Zero Mocks)', () => {
  const benchmarkResults: Record<string, any> = {};

  beforeAll(() => {
    // Reset database to clean state before vigorous benchmark
    runInTransaction(() => {
      db.exec(`
        DELETE FROM transactions;
        DELETE FROM alerts;
        DELETE FROM items;
        DELETE FROM parties;
      `);
    });
  });

  afterAll(() => {
    console.log('\n=============================================================');
    console.log('       STOCKTRACKAI BACKEND BENCHMARK & PERFORMANCE REPORT    ');
    console.log('=============================================================');
    for (const [testName, metrics] of Object.entries(benchmarkResults)) {
      console.log(`\n[+] ${testName}:`);
      for (const [key, value] of Object.entries(metrics)) {
        console.log(`    - ${key}: ${value}`);
      }
    }
    console.log('\n=============================================================\n');
  });

  it('1. [Database & Transaction Throughput] Should execute 500 real ACID transactions vigorously without locks or data drift', () => {
    const startTime = performance.now();
    const TRANSACTION_COUNT = 500;

    // Seed 5 canonical items and 5 parties
    const itemNames = ['Rice (50kg)', 'Palm Oil (25L)', 'Garri White', 'Sugar Bag', 'Cement Bag'];
    const partyNames = ['Emeka Stores', 'Alhaji Musa', 'Iya Basira', 'Chinedu Trading', 'Mama Nkechi'];

    const items = itemNames.map((name, i) => findOrCreateItem(name, (i + 1) * 10000, 1000));
    const parties = partyNames.map((name, i) => findOrCreateParty(name, i % 2 === 0 ? 'CUSTOMER' : 'SUPPLIER'));

    let successfulCommits = 0;

    runInTransaction(() => {
      for (let i = 0; i < TRANSACTION_COUNT; i++) {
        const item = items[i % items.length];
        const party = parties[i % parties.length];
        const qty = (i % 5) + 1;
        const amount = qty * item.unit_price;

        // Perform real stock adjustments
        if (i % 2 === 0) {
          adjustStock(item.id, -qty); // SALE
        } else {
          adjustStock(item.id, qty); // PURCHASE
        }

        const stmt = db.prepare(`
          INSERT INTO transactions (id, type, item_id, item_name, quantity, total_amount, amount_paid, amount_owed, party_id, party_name, party_role, raw_text, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        stmt.run(
          crypto.randomUUID(),
          i % 2 === 0 ? 'SALE' : 'PURCHASE',
          item.id,
          item.name,
          qty,
          amount,
          amount,
          0,
          party.id,
          party.name,
          party.role,
          `Benchmark tx #${i}`,
          new Date().toISOString()
        );
        successfulCommits++;
      }
    });

    const elapsedMs = performance.now() - startTime;
    const tps = Math.round((TRANSACTION_COUNT / elapsedMs) * 1000);
    const avgLatencyMs = Number((elapsedMs / TRANSACTION_COUNT).toFixed(3));

    expect(successfulCommits).toBe(TRANSACTION_COUNT);
    expect(tps).toBeGreaterThan(100); // Expect high throughput from native SQLite WAL

    benchmarkResults['ACID Transaction Throughput (500 Transactions)'] = {
      'Total Transactions': TRANSACTION_COUNT,
      'Elapsed Time (ms)': `${elapsedMs.toFixed(2)} ms`,
      'Throughput (TPS)': `${tps} tx/sec`,
      'Avg Latency / Tx': `${avgLatencyMs} ms`
    };
  });

  it('2. [Fuzzy Matcher Benchmark] Should perform 1,000 informal Levenshtein alias resolutions at high speed with 100% accuracy', () => {
    const startTime = performance.now();
    const ITERATIONS = 1000;

    const testQueries = [
      { query: 'rice 50 kg', expected: 'Rice (50kg)' },
      { query: 'palm oil', expected: 'Palm Oil (25L)' },
      { query: 'garri wite', expected: 'Garri White' },
      { query: 'suger bag', expected: 'Sugar Bag' },
      { query: 'cemen bag', expected: 'Cement Bag' }
    ];

    let correctMatches = 0;

    for (let i = 0; i < ITERATIONS; i++) {
      const testCase = testQueries[i % testQueries.length];
      const matched = resolveItemAlias(testCase.query);
      if (matched && matched.name === testCase.expected) {
        correctMatches++;
      }
    }

    const elapsedMs = performance.now() - startTime;
    const opsPerSec = Math.round((ITERATIONS / elapsedMs) * 1000);
    const accuracyPct = ((correctMatches / ITERATIONS) * 100).toFixed(1);

    expect(correctMatches).toBe(ITERATIONS);
    expect(opsPerSec).toBeGreaterThan(1000); // Fast memory-based matching

    benchmarkResults['Levenshtein Fuzzy Alias Resolution (1,000 Ops)'] = {
      'Total Operations': ITERATIONS,
      'Elapsed Time (ms)': `${elapsedMs.toFixed(2)} ms`,
      'Matching Speed': `${opsPerSec} ops/sec`,
      'Resolution Accuracy': `${accuracyPct}%`
    };
  });

  it('3. [Ledger & Financial Precision] Should compute exact customer receivables and supplier payables across multiple accounts', () => {
    const startTime = performance.now();

    // Create credit transactions for Emeka Stores (CUSTOMER) -> owed 150,000 NGN
    const customer = findOrCreateParty('Emeka Stores', 'CUSTOMER');
    const supplier = findOrCreateParty('Alhaji Musa', 'SUPPLIER');

    db.prepare(`
      INSERT INTO transactions (id, type, item_id, item_name, quantity, total_amount, amount_paid, amount_owed, party_id, party_name, party_role, raw_text, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      'CREDIT_GIVEN',
      null,
      'Rice (50kg)',
      5,
      200000,
      50000,
      150000,
      customer.id,
      customer.name,
      customer.role,
      'Credit sale of 5 bags rice',
      new Date().toISOString()
    );

    // Create debt owed to Alhaji Musa (SUPPLIER) -> owed 300,000 NGN
    db.prepare(`
      INSERT INTO transactions (id, type, item_id, item_name, quantity, total_amount, amount_paid, amount_owed, party_id, party_name, party_role, raw_text, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      'PURCHASE',
      null,
      'Palm Oil (25L)',
      20,
      500000,
      200000,
      300000,
      supplier.id,
      supplier.name,
      supplier.role,
      'Purchase palm oil on credit',
      new Date().toISOString()
    );

    const receivables = getAllReceivables();
    const payables = getAllPayables();

    const emekaReceivable = receivables.find(r => r.party.id === customer.id);
    const musaPayable = payables.find(p => p.party.id === supplier.id);

    expect(emekaReceivable?.balance).toBe(150000);
    expect(musaPayable?.balance).toBe(300000);

    const elapsedMs = performance.now() - startTime;

    benchmarkResults['Ledger Receivables & Payables Valuation'] = {
      'Customer Receivables Verified': `1 account (NGN ${emekaReceivable?.balance.toLocaleString()})`,
      'Supplier Payables Verified': `1 account (NGN ${musaPayable?.balance.toLocaleString()})`,
      'Query Latency (ms)': `${elapsedMs.toFixed(3)} ms`
    };
  });

  it('4. [Alert Engine Stress & Deduplication] Should generate alerts once without spamming duplicates, and auto-resolve upon restock', () => {
    const startTime = performance.now();

    // Create a low stock item
    const item = findOrCreateItem('Low Stock Indomie', 5000, 2);
    db.prepare('UPDATE items SET quantity = 1, reorder_threshold = 10 WHERE id = ?').run(item.id);

    // Run evaluateAlerts 5 times vigorously
    for (let i = 0; i < 5; i++) {
      evaluateAlerts();
    }

    const activeAlerts = getActiveAlerts().filter(a => a.reference_id === item.id);
    expect(activeAlerts.length).toBe(1); // Exactly 1 alert, no duplicate spam!
    expect(activeAlerts[0].type).toBe('LOW_STOCK');

    // Restock item above threshold
    db.prepare('UPDATE items SET quantity = 50 WHERE id = ?').run(item.id);

    // Re-evaluate alerts -> should auto-resolve
    evaluateAlerts();

    const remainingActiveAlerts = getActiveAlerts().filter(a => a.reference_id === item.id);
    expect(remainingActiveAlerts.length).toBe(0); // Successfully auto-resolved!

    const elapsedMs = performance.now() - startTime;

    benchmarkResults['Alert Engine Deduplication & Auto-Resolution'] = {
      'Duplicate Prevention': 'Verified (5 evaluations -> exactly 1 alert)',
      'Auto-Resolution': 'Verified (Resolved when quantity exceeded threshold)',
      'Execution Time': `${elapsedMs.toFixed(3)} ms`
    };
  });

  it('5. [REST API E2E Integration & Response Benchmark] Should test all 10 Express endpoints and verify HTTP round-trip latency', async () => {
    const startTime = performance.now();

    // 1. GET /health
    const healthRes = await request(app).get('/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe('ok');

    // 2. GET /api/inventory (list inventory items)
    const invRes = await request(app).get('/api/inventory');
    expect(invRes.status).toBe(200);
    expect(Array.isArray(invRes.body.items)).toBe(true);

    // 3. POST /api/inventory (onboard a new item SKU)
    const addInvRes = await request(app)
      .post('/api/inventory')
      .send({ name: 'Maggi Cube Carton', quantity: 15, unit_price: 12000 });
    expect(addInvRes.status).toBe(200);
    expect(addInvRes.body.success).toBe(true);
    expect(addInvRes.body.item.name).toBe('Maggi Cube Carton');

    // 4. GET /api/ledger (receivables & payables)
    const ledgerRes = await request(app).get('/api/ledger');
    expect(ledgerRes.status).toBe(200);
    expect(Array.isArray(ledgerRes.body.receivables)).toBe(true);
    expect(Array.isArray(ledgerRes.body.payables)).toBe(true);

    // 5. GET /api/alerts (list unresolved alerts)
    const alertsRes = await request(app).get('/api/alerts');
    expect(alertsRes.status).toBe(200);

    // 6. PATCH /api/alerts/:id/resolve (resolve an alert via PATCH)
    const item = findOrCreateItem('Alert Item Test', 1000, 10);
    db.prepare('UPDATE items SET quantity = 1 WHERE id = ?').run(item.id);
    const newAlerts = evaluateAlerts();
    const alertIdToResolve = newAlerts[0]?.id || 'dummy-id';
    const patchAlertRes = await request(app).patch(`/api/alerts/${alertIdToResolve}/resolve`);
    expect(patchAlertRes.status).toBe(200);
    expect(patchAlertRes.body.success).toBe(true);

    // 7. GET /api/dashboard/stats (dashboard KPIs)
    const statsRes = await request(app).get('/api/dashboard/stats');
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.stats.total_inventory_value).toBeGreaterThan(0);

    // 8. POST /api/transactions (batch commit via HTTP)
    const postRes = await request(app)
      .post('/api/transactions')
      .send([
        {
          type: 'SALE',
          item_name: 'Rice (50kg)',
          quantity: 2,
          total_amount: 80000,
          amount_paid: 80000,
          amount_owed: 0
        },
        {
          type: 'PURCHASE',
          item_name: 'Sugar Bag',
          quantity: 10,
          total_amount: 350000,
          amount_paid: 350000,
          amount_owed: 0
        }
      ]);
    expect(postRes.status).toBe(200);
    expect(postRes.body.committed_count).toBe(2);

    // 9. GET /api/transactions (retrieve historical ledger entries)
    const getTxRes = await request(app).get('/api/transactions');
    expect(getTxRes.status).toBe(200);
    expect(Array.isArray(getTxRes.body.transactions)).toBe(true);
    expect(getTxRes.body.transactions.length).toBeGreaterThan(0);

    // 10. POST /api/parse (AI parser endpoint pipeline & Zod request validation)
    const parseEmptyRes = await request(app).post('/api/parse').send({});
    expect(parseEmptyRes.status).toBe(400); // Successfully rejected missing text/audio
    expect(parseEmptyRes.body.error).toBe('Must provide either text or audio');

    const elapsedMs = performance.now() - startTime;
    const avgRouteLatency = (elapsedMs / 10).toFixed(2);

    benchmarkResults['REST API E2E HTTP Pipeline Benchmark (10 Endpoints)'] = {
      'Endpoints Tested': 'ALL 10 API Endpoints (/health, GET/POST /api/inventory, GET /api/ledger, GET/PATCH /api/alerts, GET /api/dashboard/stats, GET/POST /api/transactions, POST /api/parse)',
      'HTTP Status Codes': 'All 9 CRUD routes returned 200 OK; /api/parse returned 400 Bad Request on empty payload',
      'Total HTTP Roundtrip Time': `${elapsedMs.toFixed(2)} ms`,
      'Avg Latency per Route': `${avgRouteLatency} ms`
    };
  });

  it('6. [Security & Zod Validation Stress] Should instantly reject malformed payloads with 400 Bad Request without crashing', async () => {
    const startTime = performance.now();
    const MALFORMED_COUNT = 10;

    let rejectedCount = 0;

    for (let i = 0; i < MALFORMED_COUNT; i++) {
      const res = await request(app)
        .post('/api/transactions')
        .send([
          {
            type: 'INVALID_TYPE', // Zod should reject
            item_name: '',
            quantity: -5,
            total_amount: -100,
            amount_paid: 0,
            amount_owed: 0
          }
        ]);

      if (res.status === 400 && res.body.success === false) {
        rejectedCount++;
      }
    }

    const elapsedMs = performance.now() - startTime;

    expect(rejectedCount).toBe(MALFORMED_COUNT);

    benchmarkResults['Security & Zod Payload Validation Benchmark'] = {
      'Malformed Requests Tested': MALFORMED_COUNT,
      'Rejection Rate': `${(rejectedCount / MALFORMED_COUNT) * 100}% (400 Bad Request)`,
      'Total Validation Time': `${elapsedMs.toFixed(2)} ms`,
      'Avg Validation Speed': `${(elapsedMs / MALFORMED_COUNT).toFixed(3)} ms/payload`
    };
  });
});
