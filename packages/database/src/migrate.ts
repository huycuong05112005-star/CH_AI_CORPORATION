import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabasePool, createDrizzleDb } from './client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runDatabaseMigrations(connectionString: string): Promise<void> {
  const pool = createDatabasePool(connectionString, 2);
  try {
    const db = createDrizzleDb(pool);
    const migrationsFolder = path.resolve(__dirname, '../migrations');
    await migrate(db, { migrationsFolder });
  } finally {
    await pool.end();
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL environment variable is required to run migrations.');
    process.exit(1);
  }
  await runDatabaseMigrations(databaseUrl);
  console.log('Database migrations applied successfully.');
}
