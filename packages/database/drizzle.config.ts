import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgresql://ch_ai_app:change_me_local_dev_only@127.0.0.1:5432/ch_ai_corp'
  },
  verbose: true,
  strict: true
});
