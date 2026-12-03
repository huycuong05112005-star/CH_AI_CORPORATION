import { z } from 'zod';

export const paginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  totalElements: z.number().int().min(0),
  totalPages: z.number().int().min(0)
});

export type PaginationMeta = z.infer<typeof paginationMetaSchema>;

export const responseMetaSchema = z.object({
  requestId: z.string(),
  timestamp: z.string(),
  pagination: paginationMetaSchema.optional()
});

export type ResponseMeta = z.infer<typeof responseMetaSchema>;

export const problemDetailsSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string(),
  instance: z.string().optional(),
  code: z.string(),
  errors: z
    .array(
      z.object({
        field: z.string(),
        message: z.string()
      })
    )
    .optional(),
  requestId: z.string(),
  timestamp: z.string()
});

export type ProblemDetails = z.infer<typeof problemDetailsSchema>;

export const dependencyHealthSchema = z.object({
  status: z.enum(['up', 'down', 'degraded']),
  latencyMs: z.number().nonnegative().optional(),
  detail: z.string().optional()
});

export type DependencyHealth = z.infer<typeof dependencyHealthSchema>;

export const systemHealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded', 'error']),
  appName: z.string(),
  environment: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.string(),
  dependencies: z.object({
    postgres: dependencyHealthSchema.extend({
      pgvectorEnabled: z.boolean()
    }),
    valkey: dependencyHealthSchema,
    storage: dependencyHealthSchema.extend({
      driver: z.enum(['local', 's3'])
    })
  })
});

export type SystemHealthResponse = z.infer<typeof systemHealthResponseSchema>;

export const storedObjectMetadataSchema = z.object({
  objectKey: z.string(),
  originalFilename: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  sha256Checksum: z.string(),
  driver: z.enum(['local', 's3']),
  createdAt: z.string()
});

export type StoredObjectMetadata = z.infer<typeof storedObjectMetadataSchema>;
