/**
 * @file database.ts
 * @description Central database connection manager and query adapter for StockTrackAI.
 * Uses native Node.js 24+ `node:sqlite` (`DatabaseSync`) for synchronous, zero-config local storage
 * without requiring C++ build toolchains (MSVC/node-gyp).
 */

import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import fs from 'fs';
import {
  CREATE_ITEMS_TABLE,
  CREATE_PARTIES_TABLE,
  CREATE_TRANSACTIONS_TABLE,
  CREATE_ALERTS_TABLE
} from './schema';

// Ensure the local database directory exists before creating the SQLite file
const dbDir = path.resolve(__dirname, '../../data');
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

/**
 * Native synchronous SQLite database instance.
 * Stored in `data/stock.db` within the workspace root.
 */
const sqliteDb = new DatabaseSync(path.join(dbDir, 'stock.db'));

// Enable Write-Ahead Logging (WAL) for superior concurrency and read/write throughput
sqliteDb.exec('PRAGMA journal_mode = WAL');

// Initialize database schema tables if they do not already exist
sqliteDb.exec(CREATE_ITEMS_TABLE);
sqliteDb.exec(CREATE_PARTIES_TABLE);
sqliteDb.exec(CREATE_TRANSACTIONS_TABLE);
sqliteDb.exec(CREATE_ALERTS_TABLE);

/**
 * Database access layer providing a uniform API compatible with standard SQLite bindings.
 * Automatically wraps `DatabaseSync` statements to handle both named object parameters (`@param`)
 * and positional parameters (`?`).
 */
export const db = {
  /**
   * Execute raw SQL DDL or multi-statement scripts directly.
   * @param sql Raw SQL query string
   */
  exec(sql: string) {
    return sqliteDb.exec(sql);
  },

  /**
   * Prepare a reusable SQL statement with automatic parameter normalization.
   * @param sql SQL query string with `@name` or `?` placeholders
   * @returns Wrapped statement with `run()`, `get()`, and `all()` methods
   */
  prepare(sql: string) {
    const stmt = sqliteDb.prepare(sql);
    return {
      /**
       * Execute a mutation statement (INSERT, UPDATE, DELETE).
       * @param args Positional arguments or a single object for `@param` placeholders
       */
      run(...args: any[]) {
        if (args.length === 1 && typeof args[0] === 'object' && args[0] !== null && !Array.isArray(args[0])) {
          return stmt.run(args[0] as Record<string, any>);
        }
        return stmt.run(...args);
      },

      /**
       * Execute a SELECT query returning a single row (or undefined if not found).
       * @param args Positional arguments or a single object for `@param` placeholders
       */
      get(...args: any[]): any {
        if (args.length === 1 && typeof args[0] === 'object' && args[0] !== null && !Array.isArray(args[0])) {
          return stmt.get(args[0] as Record<string, any>);
        }
        return stmt.get(...args);
      },

      /**
       * Execute a SELECT query returning an array of all matching rows.
       * @param args Positional arguments or a single object for `@param` placeholders
       */
      all(...args: any[]): any[] {
        if (args.length === 1 && typeof args[0] === 'object' && args[0] !== null && !Array.isArray(args[0])) {
          return stmt.all(args[0] as Record<string, any>) as any[];
        }
        return stmt.all(...args) as any[];
      }
    };
  }
};

/**
 * Executes a callback within an ACID-compliant SQLite database transaction.
 * Automatically commits on success or rolls back all changes if an exception occurs.
 *
 * @param fn Callback function containing database mutations
 * @returns Result returned by the callback function
 * @throws Re-throws any error encountered after rolling back changes
 */
export function runInTransaction<T>(fn: () => T): T {
  sqliteDb.exec('BEGIN');
  try {
    const result = fn();
    sqliteDb.exec('COMMIT');
    return result;
  } catch (error) {
    sqliteDb.exec('ROLLBACK');
    throw error;
  }
}

