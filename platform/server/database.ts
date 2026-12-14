import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { mkdir } from 'node:fs/promises';
import type { State } from './model.js';
import { seed } from './seed.js';
interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
  release?: () => void;
}

// One small, versioned couple-store aggregate. A row lock serializes all writes,
// including across API instances. No read/modify/write outside a transaction.
export class Database {
  private embedded?: PGlite;
  private pool?: pg.Pool;
  private queue: Promise<unknown> = Promise.resolve();
  async init(options: { url?: string; dir?: string; demo: boolean }) {
    if (options.url) this.pool = new pg.Pool({ connectionString: options.url });
    else {
      if (options.dir) await mkdir(options.dir, { recursive: true });
      this.embedded = new PGlite(options.dir);
    }
    const db: Queryable = this.pool || this.embedded!;
    await db.query(
      'CREATE TABLE IF NOT EXISTS couple_store (id integer PRIMARY KEY CHECK (id = 1), version integer NOT NULL DEFAULT 1, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())',
    );
    await db.query(
      'INSERT INTO couple_store(id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING',
      [JSON.stringify(seed(options.demo))],
    );
    // 品牌改名，老库里的门店名跟着换
    await db.query(
      `UPDATE couple_store SET data = jsonb_set(data, '{config,name}', '"茶颜悦狗"') WHERE id = 1 AND data->'config'->>'name' = '茶颜小馆'`,
    );
    return this;
  }
  async read(): Promise<State> {
    await this.queue;
    const db: Queryable = this.pool || this.embedded!;
    const result = await db.query('SELECT data FROM couple_store WHERE id = 1');
    const state = (result.rows[0] as { data: State }).data;
    if (!state.entries) state.entries = [];
    return state;
  }
  async write<T>(fn: (state: State) => T | Promise<T>): Promise<T> {
    const run = async () => {
      const db: Queryable = this.pool ? await this.pool.connect() : this.embedded!;
      try {
        await db.query('BEGIN');
        const result = await db.query('SELECT data FROM couple_store WHERE id = 1 FOR UPDATE');
        const state = (result.rows[0] as { data: State }).data;
        if (!state.entries) state.entries = [];
        const answer = await fn(state);
        await db.query(
          'UPDATE couple_store SET data = $1::jsonb, version = version + 1, updated_at = now() WHERE id = 1',
          [JSON.stringify(state)],
        );
        await db.query('COMMIT');
        return answer;
      } catch (error) {
        await db.query('ROLLBACK');
        throw error;
      } finally {
        db.release?.();
      }
    };
    // PGlite shares a single connection; don't interleave BEGIN/COMMIT locally.
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }
  async close() {
    await this.queue;
    await this.pool?.end();
    await this.embedded?.close();
  }
}
