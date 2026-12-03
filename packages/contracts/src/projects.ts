import { z } from 'zod';

export const projectStatusSchema = z.enum([
  'DRAFT',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'ARCHIVED'
]);
export type ProjectStatus = z.infer<typeof projectStatusSchema>;

export const projectPrioritySchema = z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']);
export type ProjectPriority = z.infer<typeof projectPrioritySchema>;

export const projectMemberRoleSchema = z.enum([
  'PROJECT_OWNER',
  'PROJECT_MANAGER',
  'CONTRIBUTOR',
  'PROJECT_VIEWER'
]);
export type ProjectMemberRole = z.infer<typeof projectMemberRoleSchema>;

export const projectMemberStatusSchema = z.enum(['ACTIVE', 'REMOVED']);
export type ProjectMemberStatus = z.infer<typeof projectMemberStatusSchema>;

export const projectTaskStatsSchema = z.object({
  totalTasks: z.number().int().nonnegative(),
  nonCancelledTasks: z.number().int().nonnegative(),
  completedTasks: z.number().int().nonnegative(),
  openTasks: z.number().int().nonnegative(),
  inProgressTasks: z.number().int().nonnegative(),
  blockedTasks: z.number().int().nonnegative(),
  overdueTasks: z.number().int().nonnegative(),
  progressPercent: z.number().int().min(0).max(100)
});
export type ProjectTaskStatsDto = z.infer<typeof projectTaskStatsSchema>;

export const projectSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  departmentId: z.string().uuid(),
  departmentCode: z.string().nullable().optional(),
  departmentName: z.string().nullable().optional(),
  code: z.string(),
  name: z.string(),
  summary: z.string().nullable(),
  description: z.string().nullable(),
  ownerUserId: z.string().uuid(),
  ownerName: z.string().nullable().optional(),
  managerUserId: z.string().uuid().nullable(),
  managerName: z.string().nullable().optional(),
  status: projectStatusSchema,
  priority: projectPrioritySchema,
  startDate: z.string().nullable(),
  dueDate: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdByUserId: z.string().uuid(),
  updatedByUserId: z.string().uuid().nullable(),
  version: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
  stats: projectTaskStatsSchema.optional()
});
export type ProjectDto = z.infer<typeof projectSchema>;

export const createProjectSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[A-Z0-9_-]+$/, 'Project code must use uppercase letters, numbers, - or _'),
  name: z.string().min(2).max(200),
  summary: z.string().max(500).nullable().optional(),
  description: z.string().max(10_000).nullable().optional(),
  departmentId: z.string().uuid(),
  managerUserId: z.string().uuid().nullable().optional(),
  status: z.enum(['DRAFT', 'ACTIVE']).optional(),
  priority: projectPrioritySchema.optional(),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional()
});
export type CreateProjectDto = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = z.object({
  name: z.string().min(2).max(200).optional(),
  summary: z.string().max(500).nullable().optional(),
  description: z.string().max(10_000).nullable().optional(),
  departmentId: z.string().uuid().optional(),
  managerUserId: z.string().uuid().nullable().optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'ON_HOLD', 'COMPLETED']).optional(),
  priority: projectPrioritySchema.optional(),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  version: z.number().int().positive()
});
export type UpdateProjectDto = z.infer<typeof updateProjectSchema>;

export const projectMemberSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  projectId: z.string().uuid(),
  userId: z.string().uuid(),
  userEmail: z.string().email(),
  userFullName: z.string(),
  userStatus: z.string(),
  role: projectMemberRoleSchema,
  status: projectMemberStatusSchema,
  addedByUserId: z.string().uuid().nullable(),
  addedAt: z.string(),
  updatedAt: z.string()
});
export type ProjectMemberDto = z.infer<typeof projectMemberSchema>;

export const addProjectMemberSchema = z.object({
  userId: z.string().uuid(),
  role: projectMemberRoleSchema.default('CONTRIBUTOR')
});
export type AddProjectMemberDto = z.infer<typeof addProjectMemberSchema>;
