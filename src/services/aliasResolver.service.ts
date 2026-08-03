/**
 * @file aliasResolver.service.ts
 * @description Fuzzy matching and entity resolution service for StockTrackAI.
 * African informal market traders often use nicknames, abbreviations, or inconsistent naming
 * (e.g., "emeka store" vs "Emeka", "rice" vs "Bag of Rice"). This service uses normalized
 * Levenshtein string distance to resolve aliases to canonical database records, or creates
 * new records if no close match exists.
 */

import { db } from '../db/database';
import { Item, Party, PartyRole } from '../db/schema';
import * as crypto from 'crypto';

/**
 * Calculates normalized Levenshtein string similarity between two strings.
 *
 * @param s1 First input string
 * @param s2 Second input string
 * @returns Similarity score between `0.0` (no match) and `1.0` (identical)
 */
function calculateSimilarity(s1: string, s2: string): number {
  if (!s1 || !s2) return 0;
  const t1 = s1.toLowerCase().trim();
  const t2 = s2.toLowerCase().trim();
  if (t1 === t2) return 1;

  // Boost score if one string is a direct substring of the other (e.g., "rice" in "Bag of Rice")
  if (t1.includes(t2) || t2.includes(t1)) {
    return 0.8;
  }

  const m = t1.length;
  const n = t2.length;
  const d: number[][] = [];
  
  for (let i = 0; i <= m; i++) {
    d[i] = [i];
  }
  for (let j = 0; j <= n; j++) {
    d[0][j] = j;
  }
  
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = t1[i - 1] === t2[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost
      );
    }
  }
  
  const maxLen = Math.max(m, n);
  return 1 - d[m][n] / maxLen;
}

/**
 * Attempts to match an informal item name to an existing item in the database.
 * Requires a similarity score > 0.6 to avoid false positives.
 *
 * @param parsedName Item name extracted by AI parser
 * @returns Best matching `Item` or `null` if similarity <= 0.6
 */
export function resolveItemAlias(parsedName: string): Item | null {
  const items = db.prepare('SELECT * FROM items').all() as Item[];
  let bestMatch: Item | null = null;
  let highestSim = 0;

  for (const item of items) {
    const sim = calculateSimilarity(parsedName, item.name);
    if (sim > highestSim) {
      highestSim = sim;
      bestMatch = item;
    }
  }

  return highestSim > 0.6 ? bestMatch : null;
}

/**
 * Attempts to match an informal party (customer/supplier) name to an existing record.
 * Requires a similarity score > 0.6 within the specified role.
 *
 * @param parsedName Party name extracted by AI parser
 * @param role Party role (`CUSTOMER` or `SUPPLIER`)
 * @returns Best matching `Party` or `null` if similarity <= 0.6
 */
export function resolvePartyAlias(parsedName: string, role: PartyRole): Party | null {
  const parties = db.prepare('SELECT * FROM parties WHERE role = ?').all(role) as Party[];
  let bestMatch: Party | null = null;
  let highestSim = 0;

  for (const party of parties) {
    const sim = calculateSimilarity(parsedName, party.name);
    if (sim > highestSim) {
      highestSim = sim;
      bestMatch = party;
    }
  }

  return highestSim > 0.6 ? bestMatch : null;
}

/**
 * Finds an existing item by alias similarity or creates a new canonical item record.
 *
 * @param parsedName Name of the item
 * @param unitPrice Unit price from transaction
 * @param quantity Initial quantity
 * @returns Existing or newly created `Item`
 */
export function findOrCreateItem(parsedName: string, unitPrice: number, quantity: number): Item {
  const existingItem = resolveItemAlias(parsedName);
  if (existingItem) {
    return existingItem;
  }

  const newItem: Item = {
    id: crypto.randomUUID(),
    name: parsedName,
    category: 'Uncategorized',
    unit: 'unit',
    quantity: quantity,
    unit_price: unitPrice,
    reorder_threshold: 10,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  db.prepare(`
    INSERT INTO items (id, name, category, unit, quantity, unit_price, reorder_threshold, created_at, updated_at)
    VALUES (@id, @name, @category, @unit, @quantity, @unit_price, @reorder_threshold, @created_at, @updated_at)
  `).run(newItem);

  return newItem;
}

/**
 * Finds an existing customer/supplier by alias similarity or creates a new party record.
 *
 * @param parsedName Name of the customer or supplier
 * @param role Role (`CUSTOMER` or `SUPPLIER`)
 * @returns Existing or newly created `Party`
 */
export function findOrCreateParty(parsedName: string, role: PartyRole): Party {
  const existingParty = resolvePartyAlias(parsedName, role);
  if (existingParty) {
    return existingParty;
  }

  const newParty: Party = {
    id: crypto.randomUUID(),
    name: parsedName,
    role: role,
    phone: null,
    created_at: new Date().toISOString()
  };

  db.prepare(`
    INSERT INTO parties (id, name, role, phone, created_at)
    VALUES (@id, @name, @role, @phone, @created_at)
  `).run(newParty);

  return newParty;
}

