/**
 * @file inventory.service.ts
 * @description Core inventory management service for StockTrackAI.
 * Provides CRUD operations for trader stock items, safe stock quantity adjustments
 * (preventing negative inventory), and queries for items at or below reorder thresholds.
 */

import { db } from '../db/database';
import { Item } from '../db/schema';
import * as crypto from 'crypto';

/**
 * Retrieves all inventory items ordered alphabetically by name.
 * @returns Array of `Item` records
 */
export function getAllItems(): Item[] {
  return db.prepare('SELECT * FROM items ORDER BY name ASC').all() as Item[];
}

/**
 * Finds an inventory item by its unique ID.
 * @param id Unique item UUID
 * @returns Matching `Item` or `null` if not found
 */
export function getItemById(id: string): Item | null {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Item | undefined;
  return item || null;
}

/**
 * Safely adjusts an item's quantity by a positive or negative delta.
 * Enforces a non-negative stock constraint: if a sale would drop stock below zero,
 * it throws an error to prevent inconsistent inventory state.
 *
 * @param itemId ID of the item to adjust
 * @param quantityDelta Positive (restock) or negative (sale/deduction) number
 * @returns Updated `Item` object
 * @throws Error if item is not found or if there is insufficient stock
 */
export function adjustStock(itemId: string, quantityDelta: number): Item {
  const item = getItemById(itemId);
  if (!item) {
    throw new Error(`Item with id ${itemId} not found`);
  }

  const newQuantity = item.quantity + quantityDelta;
  if (newQuantity < 0) {
    // Prevent negative stock levels in informal market trading
    throw new Error(`Insufficient stock for item ${item.name}. Available: ${item.quantity}, Requested reduction: ${Math.abs(quantityDelta)}`);
  }

  const updatedAt = new Date().toISOString();
  db.prepare('UPDATE items SET quantity = ?, updated_at = ? WHERE id = ?').run(newQuantity, updatedAt, itemId);

  return { ...item, quantity: newQuantity, updated_at: updatedAt };
}

/**
 * Creates a new inventory item in the database.
 * @param data Item metadata including name, initial quantity, price, and optional category/unit
 * @returns Newly created `Item` object
 */
export function addItem(data: { name: string; category?: string; unit?: string; quantity: number; unit_price: number; reorder_threshold?: number }): Item {
  const newItem: Item = {
    id: crypto.randomUUID(),
    name: data.name,
    category: data.category || 'Uncategorized',
    unit: data.unit || 'unit',
    quantity: data.quantity,
    unit_price: data.unit_price,
    reorder_threshold: data.reorder_threshold ?? 10,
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
 * Retrieves all items whose current quantity is at or below their configured reorder threshold.
 * @returns Array of items needing restocking
 */
export function getLowStockItems(): Item[] {
  return db.prepare('SELECT * FROM items WHERE quantity <= reorder_threshold').all() as Item[];
}

