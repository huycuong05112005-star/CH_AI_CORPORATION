import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { checkDatabaseHealth } from '../src/client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Database foundation & migrations', () => {
  it('contains version-controlled pgvector migration SQL', () => {
    const migrationFile = path.resolve(__dirname, '../migrations/0000_enable_pgvector.sql');
    expect(existsSync(migrationFile)).toBe(true);
    const sql = readFileSync(migrationFile, 'utf8');
    expect(sql).toMatch(/CREATE EXTENSION IF NOT EXISTS vector;/i);
  });

  it('reports unhealthy cleanly when database connection fails', async () => {
    const mockPool = {
      query: vi.fn().mockRejectedValue(new Error('connection refused'))
    } as unknown as Pool;

    const result = await checkDatabaseHealth(mockPool);
    expect(result.connected).toBe(false);
    expect(result.pgvectorEnabled).toBe(false);
    expect(result.error).toContain('connection refused');
  });
});
