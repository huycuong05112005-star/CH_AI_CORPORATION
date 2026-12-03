import { describe, expect, it } from 'vitest';
import { parseServerEnv } from '../src/env.js';

describe('parseServerEnv', () => {
  it('parses valid local development environment', () => {
    const env = parseServerEnv({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://ch_ai_app:secret@127.0.0.1:5432/ch_ai_corp',
      VALKEY_URL: 'valkey://127.0.0.1:6379'
    });

    expect(env.PORT).toBe(4000);
    expect(env.STORAGE_DRIVER).toBe('local');
    expect(env.COOKIE_SECURE).toBe(false);
  });

  it('fails fast when DATABASE_URL is missing or invalid', () => {
    expect(() =>
      parseServerEnv({
        NODE_ENV: 'development',
        VALKEY_URL: 'valkey://127.0.0.1:6379'
      })
    ).toThrow(/Invalid server environment configuration/);
  });

  it('requires JWT_ACCESS_SECRET in production', () => {
    expect(() =>
      parseServerEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/db',
        VALKEY_URL: 'valkey://127.0.0.1:6379'
      })
    ).toThrow(/JWT_ACCESS_SECRET is required in production/);
  });
});
