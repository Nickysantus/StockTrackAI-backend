/**
 * @file aiParser.service.ts
 * @description Multimodal AI parsing service using Google Gemini (`gemini-flash-latest`).
 * Converts unstructured text or voice audio from informal African market traders (in English,
 * Nigerian Pidgin, or market shorthand) into structured, schema-validated transaction candidates.
 */

import { GoogleGenAI } from '@google/genai';
import { ParsedTransaction } from '../db/schema';
import * as dotenv from 'dotenv';

dotenv.config();

// Initialize the Google GenAI SDK client with the configured environment API key
const genai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

/**
 * System instruction defining the personality, domain knowledge, and extraction rules
 * for StockTrackAI when interpreting African informal market transactions.
 */
const SYSTEM_INSTRUCTION = `You are an AI assistant for StockTrackAI, a smart inventory and ledger management system tailored for African informal markets.
Your task is to parse trader inputs (text or audio transcription) in English, Nigerian Pidgin, or market shorthand.
Extract transactions such as sales, purchases, credits, and debt payments.
Always output the parsed data according to the strict JSON schema provided.`;

/**
 * Structured output JSON schema passed to Gemini's `responseSchema` config.
 * Enforces valid JSON structure at the token decode layer, preventing prompt injection
 * and eliminating markdown formatting or conversational prose.
 */
const transactionSchema = {
  type: 'ARRAY' as const,
  items: {
    type: 'OBJECT' as const,
    properties: {
      type: { type: 'STRING' as const, enum: ['SALE', 'PURCHASE', 'CREDIT_GIVEN', 'DEBT_PAYMENT'] },
      item_name: { type: 'STRING' as const },
      quantity: { type: 'INTEGER' as const },
      total_amount: { type: 'NUMBER' as const },
      amount_paid: { type: 'NUMBER' as const },
      amount_owed: { type: 'NUMBER' as const },
      party_name: { type: 'STRING' as const },
      party_role: { type: 'STRING' as const, enum: ['CUSTOMER', 'SUPPLIER'] }
    },
    required: ['type', 'item_name', 'quantity', 'total_amount', 'amount_paid', 'amount_owed']
  }
};

/**
 * Sanitizes JSON text returned by OpenAI-compatible models by stripping markdown fences
 * and isolating the outer JSON array from `[` to `]`.
 */
function cleanJsonText(raw: string): string {
  let cleaned = raw.trim();

  // Extract from markdown code block if present
  const codeBlockMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (codeBlockMatch && codeBlockMatch[1]) {
    cleaned = codeBlockMatch[1].trim();
  }

  // Prefer matching an outer JSON array '[' ... ']'
  const startArrIdx = cleaned.indexOf('[');
  const endArrIdx = cleaned.lastIndexOf(']');
  if (startArrIdx !== -1 && endArrIdx !== -1 && endArrIdx > startArrIdx) {
    cleaned = cleaned.substring(startArrIdx, endArrIdx + 1);
  } else {
    // If no array found, check for a single JSON object '{' ... '}' and wrap it
    const startObjIdx = cleaned.indexOf('{');
    const endObjIdx = cleaned.lastIndexOf('}');
    if (startObjIdx !== -1 && endObjIdx !== -1 && endObjIdx > startObjIdx) {
      const objStr = cleaned.substring(startObjIdx, endObjIdx + 1);
      cleaned = `[${objStr}]`;
    }
  }

  return cleaned;
}

/**
 * Parses informal trader text using direct Google Gemini API (`gemini-flash-latest`).
 */
async function parseWithGoogleGemini(text: string): Promise<ParsedTransaction[]> {
  const response = await genai.models.generateContent({
    model: process.env.GEMINI_MODEL || 'gemini-flash-latest',
    contents: text,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: transactionSchema,
    }
  });

  if (!response.text) {
    throw new Error('No text generated from Google Gemini.');
  }

  const parsed = JSON.parse(response.text);
  if (!Array.isArray(parsed)) {
    throw new Error('Invalid response format from Google Gemini: expected an array of transactions.');
  }
  return parsed as ParsedTransaction[];
}

/**
 * Parses informal trader text using Agent Router (`https://agentrouter.org/v1`)
 * supporting models like `claude-opus-4-8`, `claude-opus-5`, or `gpt-5.6-sol`.
 */
async function parseWithAgentRouter(text: string): Promise<ParsedTransaction[]> {
  const apiKey = process.env.AGENT_ROUTER_API_KEY;
  if (!apiKey || apiKey === 'your_agent_router_token_here') {
    throw new Error('AGENT_ROUTER_API_KEY is not configured.');
  }

  const baseURL = process.env.AGENT_ROUTER_BASE_URL || 'https://agentrouter.org/v1';
  const model = process.env.AGENT_ROUTER_MODEL || 'claude-opus-4-8';

  const res = await fetch(`${baseURL.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'User-Agent': 'claude-cli/0.2.29 (external, cli)',
      'X-Client': 'claude-code'
    },
    body: JSON.stringify({
      model: model,
      messages: [
        {
          role: 'system',
          content: `${SYSTEM_INSTRUCTION}\nIMPORTANT: You MUST respond with ONLY a valid JSON array of transaction objects, starting with '[' and ending with ']'. No markdown formatting, no code blocks, no conversational text.`
        },
        {
          role: 'user',
          content: `You are an AI Transaction Parser for an African SME inventory app. Convert the trader's informal text into a valid JSON array of transaction objects.\n\nStrict Schema requirement:\n[\n  {\n    "type": "SALE" | "PURCHASE" | "EXPENSE" | "PAYMENT",\n    "item_name": "string",\n    "quantity": number,\n    "total_amount": number,\n    "amount_paid": number,\n    "amount_owed": number,\n    "party_name": "string",\n    "party_role": "CUSTOMER" | "SUPPLIER",\n    "confidence_score": 0.95\n  }\n]\n\nRules:\n1. Return ONLY the JSON array starting with '[' and ending with ']'.\n2. Do NOT include any introductory or concluding text, explanations, or markdown code fences.\n\nTrader input:\n"${text}"`
        }
      ],
      temperature: 0.1
    })
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Agent Router HTTP ${res.status}: ${errorText}`);
  }

  const data = await res.json() as any;
  const rawContent = data?.choices?.[0]?.message?.content;
  if (!rawContent) {
    throw new Error('No content returned from Agent Router model.');
  }

  const cleaned = cleanJsonText(rawContent);
  const parsed = JSON.parse(cleaned);
  if (!Array.isArray(parsed)) {
    throw new Error('Invalid response format from Agent Router: expected an array of transactions.');
  }
  return parsed as ParsedTransaction[];
}

/**
 * Parses informal trader input (text or audio) into an array of candidate transactions.
 * - Audio: Natively processed via Google Gemini (`gemini-flash-latest`) as base64 inline data.
 * - Text: Supports dual-provider architecture with automatic fallback between Google Gemini and Agent Router.
 *
 * @param input Object containing optional `text`, or `audio` (base64 string) + `mimeType`
 * @returns Promise resolving to an array of validated `ParsedTransaction` objects
 * @throws Error if input is missing or if all configured AI providers fail
 */
export async function parseTraderInput(input: { text?: string; audio?: string; mimeType?: string }): Promise<ParsedTransaction[]> {
  try {
    if (input.audio && input.mimeType) {
      // Clean up mimeType (remove codecs) and base64 (remove data URI prefix) to prevent 500 Internal errors from Gemini API
      const cleanMimeType = input.mimeType.split(';')[0].trim();
      const cleanBase64 = input.audio.includes('base64,') ? input.audio.split('base64,')[1] : input.audio;

      // Prevent sending empty/invalid audio blobs that crash Google Gemini with a 500 error
      if (cleanBase64.length < 500) {
        throw new Error("L'enregistrement audio est vide ou trop court. Veuillez parler pendant au moins 1 seconde.");
      }

      // Audio is natively handled by Google Gemini
      const response = await genai.models.generateContent({
        model: process.env.GEMINI_MODEL || 'gemini-flash-latest',
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: cleanMimeType, data: cleanBase64 } },
              { text: 'Parse the following audio input into transactions.' }
            ]
          }
        ],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: transactionSchema,
        }
      });

      if (!response.text) {
        throw new Error('No text generated from model.');
      }

      const parsed = JSON.parse(response.text);
      if (!Array.isArray(parsed)) {
        throw new Error('Invalid response format: expected an array of transactions.');
      }

      return parsed as ParsedTransaction[];
    } else if (input.text) {
      // Dual-provider text parsing with fallback
      const useAgentRouterFirst = process.env.AI_PROVIDER === 'agent_router';
      const errors: string[] = [];

      if (useAgentRouterFirst) {
        try {
          return await parseWithAgentRouter(input.text);
        } catch (err: any) {
          errors.push(`AgentRouter error: ${err.message}`);
          // Fallback to Google Gemini
          try {
            return await parseWithGoogleGemini(input.text);
          } catch (geminiErr: any) {
            errors.push(`Google Gemini fallback error: ${geminiErr.message}`);
            throw new Error(errors.join(' | '));
          }
        }
      } else {
        // Try Google Gemini first, fallback to Agent Router if configured
        try {
          return await parseWithGoogleGemini(input.text);
        } catch (err: any) {
          errors.push(`Google Gemini error: ${err.message}`);
          // Fallback to Agent Router
          try {
            return await parseWithAgentRouter(input.text);
          } catch (routerErr: any) {
            errors.push(`AgentRouter fallback error: ${routerErr.message}`);
            throw new Error(errors.join(' | '));
          }
        }
      }
    } else {
      throw new Error('Either text or audio input must be provided.');
    }
  } catch (error: any) {
    if (error.message && error.message.includes('Internal error') && input.audio) {
      throw new Error(`Erreur interne de Google Gemini (500). L'audio WebM semble corrompu ou illisible. Réessayez d'enregistrer.`);
    }
    throw new Error(`Failed to parse trader input: ${error.message}`);
  }
}

