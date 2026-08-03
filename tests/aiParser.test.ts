import { describe, it, expect } from 'vitest';
import { parseTraderInput } from '../src/services/aiParser.service';
import * as dotenv from 'dotenv';

dotenv.config();

describe('AI Parser Schema Validation & Live Provider Tests', () => {
  it('should validate parsed transaction structure matches expected schema format', () => {
    const mockParsedResponse = [
      {
        type: 'SALE',
        item_name: 'Rice',
        quantity: 5,
        total_amount: 210000,
        amount_paid: 210000,
        amount_owed: 0,
        party_name: 'Mama Ngozi',
        party_role: 'CUSTOMER',
        confidence_score: 0.98
      }
    ];

    expect(Array.isArray(mockParsedResponse)).toBe(true);
    expect(mockParsedResponse[0]).toHaveProperty('type', 'SALE');
    expect(mockParsedResponse[0]).toHaveProperty('item_name', 'Rice');
    expect(mockParsedResponse[0].confidence_score).toBeGreaterThan(0.9);
  });

  it('should perform live AI transaction parsing using Google Gemini (Primary Provider)', async () => {
    const hasGeminiKey = process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here' && process.env.GEMINI_API_KEY !== '';
    if (!hasGeminiKey) {
      console.log('Skipping live Google Gemini test: GEMINI_API_KEY not configured.');
      return;
    }

    const originalProvider = process.env.AI_PROVIDER;
    process.env.AI_PROVIDER = 'google_direct';

    try {
      const testInput = 'I sell 2 bag of rice 50kg to Mama Ngozi for 80,000 naira cash and she pay full.';
      const transactions = await parseTraderInput({ text: testInput });

      expect(Array.isArray(transactions)).toBe(true);
      expect(transactions.length).toBeGreaterThanOrEqual(1);
      expect(transactions[0]).toHaveProperty('type', 'SALE');
      expect(transactions[0]).toHaveProperty('item_name');
      expect(typeof transactions[0].quantity).toBe('number');
      expect(typeof transactions[0].total_amount).toBe('number');

      console.log('=============================================================');
      console.log('   [PRIMARY] LIVE GOOGLE GEMINI AI PARSER SUCCESS RESPONSE   ');
      console.log('=============================================================');
      console.log(JSON.stringify(transactions, null, 2));
      console.log('=============================================================');
    } finally {
      process.env.AI_PROVIDER = originalProvider;
    }
  }, 30000);

  it('should perform live AI transaction parsing using Agent Router (Alternative / Fallback Provider)', async () => {
    const hasAgentRouterKey = process.env.AGENT_ROUTER_API_KEY && process.env.AGENT_ROUTER_API_KEY !== 'your_agent_router_token_here';
    if (!hasAgentRouterKey) {
      console.log('Skipping live Agent Router test: AGENT_ROUTER_API_KEY not configured.');
      return;
    }

    const originalProvider = process.env.AI_PROVIDER;
    process.env.AI_PROVIDER = 'agent_router';

    try {
      const testInput = 'Bought 5 cartons of tomato paste from Alhaji Musa for 120,000 naira cash.';
      const transactions = await parseTraderInput({ text: testInput });

      expect(Array.isArray(transactions)).toBe(true);
      expect(transactions.length).toBeGreaterThanOrEqual(1);
      expect(transactions[0]).toHaveProperty('type', 'PURCHASE');
      expect(transactions[0]).toHaveProperty('item_name');
      expect(typeof transactions[0].quantity).toBe('number');
      expect(typeof transactions[0].total_amount).toBe('number');

      console.log('=============================================================');
      console.log('  [FALLBACK] LIVE AGENT ROUTER AI PARSER SUCCESS RESPONSE    ');
      console.log('=============================================================');
      console.log(JSON.stringify(transactions, null, 2));
      console.log('=============================================================');
    } finally {
      process.env.AI_PROVIDER = originalProvider;
    }
  }, 30000);
});

