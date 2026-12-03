import { z } from 'zod';

export const auditLogSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  actorUserId: z.string().uuid().nullable(),
  actorEmail: z.string().nullable().optional(),
  action: z.string(),
  resourceType: z.string(),
  resourceId: z.string().nullable(),
  correlationId: z.string(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.string()
});
export type AuditLogDto = z.infer<typeof auditLogSchema>;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().max(200).optional(),
  sort: z.string().max(64).optional()
});
export type PaginationQueryDto = z.infer<typeof paginationQuerySchema>;
