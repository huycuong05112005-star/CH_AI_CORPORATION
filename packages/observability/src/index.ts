import type { LoggerOptions } from 'pino';

export const CORRELATION_ID_HEADER = 'x-correlation-id';

export const SENSITIVE_LOG_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.refreshToken',
  '*.accessToken',
  '*.apiKey',
  '*.secret'
];

/**
 * Build standardized Pino logger options with strict secret redaction.
 */
export function createPinoOptions(level: string, isDevelopment: boolean): LoggerOptions {
  return {
    level,
    redact: {
      paths: SENSITIVE_LOG_PATHS,
      censor: '[REDACTED]'
    },
    ...(isDevelopment
      ? {
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              singleLine: true,
              translateTime: 'SYS:standard'
            }
          }
        }
      : {})
  };
}
