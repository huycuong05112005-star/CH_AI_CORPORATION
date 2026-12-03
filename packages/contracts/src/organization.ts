import { z } from 'zod';

export const organizationStatusSchema = z.enum(['ACTIVE', 'INACTIVE']);

export const organizationSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  brandingConfig: z.record(z.string(), z.unknown()),
  timezone: z.string(),
  locale: z.string(),
  status: organizationStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string()
});
export type OrganizationDto = z.infer<typeof organizationSchema>;

export const updateOrganizationSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  description: z.string().max(2000).nullable().optional(),
  brandingConfig: z.record(z.string(), z.unknown()).optional(),
  timezone: z.string().min(2).max(64).optional(),
  locale: z.string().min(2).max(24).optional(),
  status: organizationStatusSchema.optional()
});
export type UpdateOrganizationDto = z.infer<typeof updateOrganizationSchema>;

export const departmentSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  floorNumber: z.number().int(),
  parentDepartmentId: z.string().uuid().nullable(),
  displayOrder: z.number().int(),
  managerUserId: z.string().uuid().nullable(),
  managerAgentId: z.string().uuid().nullable(),
  config: z.record(z.string(), z.unknown()),
  isActive: z.boolean(),
  agentCount: z.number().int().nonnegative().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type DepartmentDto = z.infer<typeof departmentSchema>;

export const createDepartmentSchema = z.object({
  code: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[A-Z0-9_-]+$/, 'Department code must use uppercase letters, numbers, - or _'),
  name: z.string().min(2).max(160),
  description: z.string().max(2000).nullable().optional(),
  floorNumber: z.number().int().min(1).max(50),
  parentDepartmentId: z.string().uuid().nullable().optional(),
  displayOrder: z.number().int().min(0).max(999).default(0),
  managerUserId: z.string().uuid().nullable().optional(),
  managerAgentId: z.string().uuid().nullable().optional(),
  config: z.record(z.string(), z.unknown()).optional()
});
export type CreateDepartmentDto = z.infer<typeof createDepartmentSchema>;

export const updateDepartmentSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  description: z.string().max(2000).nullable().optional(),
  floorNumber: z.number().int().min(1).max(50).optional(),
  parentDepartmentId: z.string().uuid().nullable().optional(),
  displayOrder: z.number().int().min(0).max(999).optional(),
  managerUserId: z.string().uuid().nullable().optional(),
  managerAgentId: z.string().uuid().nullable().optional(),
  config: z.record(z.string(), z.unknown()).optional(),
  isActive: z.boolean().optional()
});
export type UpdateDepartmentDto = z.infer<typeof updateDepartmentSchema>;
