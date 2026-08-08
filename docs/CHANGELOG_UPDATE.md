# Backend Update Notes

This document tracks the critical fixes and improvements made to the **StockTrackAI** backend to stabilize the React frontend integration and fix Google Gemini API bugs.

## 1. AI Infrastructure Update (Google Gemini)

*   **Initial Issue**: The backend was using an obsolete/experimental model version (`gemini-2.5-flash`, then `gemini-3.5-flash`) which caused 404 (Not Found) or 500 (Internal Server Error) errors when sending voice requests. Furthermore, these were not supported on the Free Tier.
*   **Applied Solution**: 
    *   Migrated to the universal production alias **`gemini-flash-latest`**.
    *   This change guarantees long-term stability and full compatibility with Google's free quotas.
*   **Modified Files**: 
    *   `.env` / `.env.example`
    *   `src/services/aiParser.service.ts`
    *   `README.md` and all specification files (`docs/TRD.md`, `docs/PRD.md`, etc.)

## 2. Audio Parsing Engine Stabilization (500 Error Fixes)

*   **Initial Issue**: When sending voice notes (`audio/webm`) from the browser via the frontend, the Gemini API crashed violently (500 Internal Error) instead of processing the audio. This was caused by Base64 formatting inconsistencies and sometimes empty or excessively short recordings.
*   **Applied Solutions**:
    *   **`mimeType` Sanitization**: The backend now intercepts complex MIME types (e.g., `audio/webm;codecs=opus`) and strips the codec part to transmit only `audio/webm` to Google.
    *   **Base64 Sanitization**: If the frontend mistakenly sends the `data:audio/...;base64,` prefix, the backend automatically strips it before sending the payload to the Gemini decoder.
    *   **Length Guard (Crash Prevention)**: Added a strict validation check. If the Base64 string length is less than 500 characters (indicating an empty recording or a quick accidental click), the backend blocks the request and returns a clear 400 Bad Request error to prevent crashing the Google API.
    *   **Friendly Error Interception**: If Google Gemini still throws a 500 crash on a corrupted webm file, the backend catches the error and returns a clear, user-friendly message asking them to re-record their voice note.
*   **Modified Files**: 
    *   `src/services/aiParser.service.ts`

## 3. Dashboard Calculation Bug Fix (Receivables / Payables)

*   **Initial Issue**: On the frontend, the "Receivables" (money owed by customers) and "Payables" (money owed to suppliers) summary cards always displayed **$0**, even when the lower dashboards ("Ledger Balances") clearly showed that active debts existed in the database.
*   **Applied Solution**:
    *   Fixed a property labeling error in the dashboard router.
    *   The Ledger service functions (`getAllReceivables()` and `getAllPayables()`) return structured objects in the format `{ party, balance }`. However, the router was attempting to sum them using the non-existent property `.amount`, which evaluated to 0.
    *   Replaced `r.amount` with `r.balance` and `p.amount` with `p.balance` inside the `reduce()` functions.
*   **Modified Files**: 
    *   `src/routes/dashboard.router.ts`

---
*End of Technical Intervention Report.*
