/**
 * @file inventory.router.ts
 * @description Express router for inventory management (`/api/inventory`).
 * Provides endpoints for retrieving all stocked items, checking low-stock metrics,
 * and manually adding new inventory items.
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { getAllItems, getLowStockItems, addItem } from '../services/inventory.service';
import { validateBody } from '../middleware/security.middleware';

const router = Router();

/**
 * @route GET /api/inventory
 * @description Retrieves all items in inventory ordered by name, along with an aggregate count of items at or below reorder threshold.
 */
router.get('/', (req: Request, res: Response): void => {
  try {
    const items = getAllItems();
    const lowStockCount = getLowStockItems().length;
    res.json({ success: true, items, low_stock_count: lowStockCount });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Internal Server Error' });
  }
});

// Zod schema for validating manual item creation payload
const addItemSchema = z.object({
  name: z.string().min(1),
  quantity: z.number().min(0),
  unit_price: z.number().min(0)
});

/**
 * @route POST /api/inventory
 * @description Manually creates a new inventory item SKU or increments existing stock if name matches.
 * Uses `validateBody` middleware to enforce schema compliance before execution.
 */
router.post('/', validateBody(addItemSchema), (req: Request, res: Response): void => {
  try {
    const item = addItem(req.body);
    res.json({ success: true, item });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Internal Server Error' });
  }
});

export default router;

