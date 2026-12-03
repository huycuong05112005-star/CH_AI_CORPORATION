import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema/index.js';

export type AppDatabase = NodePgDatabase<typeof schema>;
export type DatabasePool = Pool;

export interface DatabaseHandle {
  pool: Pool;
  db: AppDatabase;
}

export function createDatabasePool(connectionString: string, max = 10): Pool {
  const config: PoolConfig = {
    connectionString,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000
  };
  return new Pool(config);
}

export function createDrizzleDb(pool: Pool): AppDatabase {
  return drizzle(pool, { schema });
}

export async function withTransaction<T>(
  db: AppDatabase,
  callback: (tx: AppDatabase) => Promise<T>
): Promise<T> {
  return db.transaction(async (tx) => callback(tx as unknown as AppDatabase));
}

export interface DatabaseHealthResult {
  connected: boolean;
  pgvectorEnabled: boolean;
  latencyMs: number;
  error?: string;
}

export async function checkDatabaseHealth(pool: Pool): Promise<DatabaseHealthResult> {
  const startedAt = performance.now();
  try {
    const result = await pool.query<{ vector_enabled: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS vector_enabled`
    );
    const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
    return {
      connected: true,
      pgvectorEnabled: Boolean(result.rows[0]?.vector_enabled),
      latencyMs
    };
  } catch (error) {
    const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
    return {
      connected: false,
      pgvectorEnabled: false,
      latencyMs,
      error: error instanceof Error ? error.message : 'Unknown database error'
    };
  }
}
