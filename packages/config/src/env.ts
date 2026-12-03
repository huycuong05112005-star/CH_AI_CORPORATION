import { z } from 'zod';

/**
 * Schema chuẩn hóa và kiểm tra biến môi trường backend (fail-fast khi thiếu cấu hình bắt buộc).
 */
export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  APP_NAME: z.string().min(1).default('CH AI CORPORATION'),

  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().min(1).default('127.0.0.1'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),

  DATABASE_URL: z
    .string()
    .min(1)
    .refine(
      (val) => val.startsWith('postgres://') || val.startsWith('postgresql://'),
      'DATABASE_URL must be a valid PostgreSQL connection string'
    ),

  VALKEY_URL: z
    .string()
    .min(1)
    .refine(
      (val) => val.startsWith('valkey://') || val.startsWith('redis://'),
      'VALKEY_URL must start with valkey:// or redis://'
    ),

  STORAGE_DRIVER: z.enum(['local']).default('local'),
  LOCAL_STORAGE_ROOT: z.string().min(1).default('./.local-storage/objects'),
  STORAGE_MAX_FILE_SIZE_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(26_214_400),

  // Phase 1.2 Auth config (tùy chọn ở Phase 1.1 nếu chưa kích hoạt auth module, bắt buộc ở prod/1.2)
  JWT_ACCESS_SECRET: z.string().min(32).optional(),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(604_800),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true')
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Parse and validate server environment variables, throwing a structured non-leaky error on failure.
 */
export function parseServerEnv(rawEnv: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(rawEnv);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid server environment configuration: ${issues}`);
  }

  if (result.data.NODE_ENV === 'production' && !result.data.JWT_ACCESS_SECRET) {
    throw new Error('Invalid server environment configuration: JWT_ACCESS_SECRET is required in production');
  }

  return result.data;
}

export const clientEnvSchema = z.object({
  VITE_API_BASE_URL: z.string().url().default('http://127.0.0.1:4000/api/v1'),
  VITE_APP_NAME: z.string().min(1).default('CH AI CORPORATION')
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;
