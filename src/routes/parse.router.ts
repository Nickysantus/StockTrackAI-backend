/**
 * @file parse.router.ts
 * @description Express router for AI-assisted transaction extraction (`POST /api/parse`).
 * Accepts either unstructured natural language text or base64-encoded audio notes
 * from traders and returns candidate structured transactions for user confirmation.
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { parseTraderInput } from '../services/aiParser.service';

const router = Router();

// Zod schema for validating typed text messages (e.g. SMS, WhatsApp message)
const textParseSchema = z.object({ text: z.string().min(1).max(5000) });

// Zod schema for validating inline base64 audio recordings (e.g. voice notes)
const audioParseSchema = z.object({ audio: z.string().min(1), mimeType: z.string().min(1) });

/**
 * @route POST /api/parse
 * @description Parses text or audio input into structured transaction candidates using Gemini multimodal AI.
 * @access Public (rate-limited to 20 req/min)
 */
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    let input: { text?: string; audio?: string; mimeType?: string } = {};

    if (req.body.text !== undefined) {
      input = textParseSchema.parse(req.body);
    } else if (req.body.audio !== undefined) {
      input = audioParseSchema.parse(req.body);
    } else {
      res.status(400).json({ success: false, error: 'Must provide either text or audio' });
      return;
    }

    const result = await parseTraderInput(input);
    res.json({ success: true, parsed_transactions: result });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ success: false, error: error.errors });
      return;
    }
    res.status(500).json({ success: false, error: error.message || 'Internal Server Error' });
  }
});

export default router;

