import { z } from 'zod';
import { projectPrioritySchema } from './projects.js';

export const taskStatusSchema = z.enum([
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'BLOCKED',
  'IN_REVIEW',
  'DONE',
  'CANCELLED'
]);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const taskPrioritySchema = projectPrioritySchema;
export type TaskPriority = z.infer<typeof taskPrioritySchema>;

export const taskSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  projectId: z.string().uuid(),
  projectCode: z.string().nullable().optional(),
  projectName: z.string().nullable().optional(),
  departmentId: z.string().uuid(),
  departmentCode: z.string().nullable().optional(),
  departmentName: z.string().nullable().optional(),
  parentTaskId: z.string().uuid().nullable(),
  code: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  status: taskStatusSchema,
  priority: taskPrioritySchema,
  assigneeUserId: z.string().uuid().nullable(),
  assigneeName: z.string().nullable().optional(),
  assigneeEmail: z.string().nullable().optional(),
  createdByUserId: z.string().uuid(),
  createdByName: z.string().nullable().optional(),
  updatedByUserId: z.string().uuid().nullable(),
  startDate: z.string().nullable(),
  dueDate: z.string().nullable(),
  completedAt: z.string().nullable(),
  version: z.number().int().positive(),
  subtaskCount: z.number().int().nonnegative().optional(),
  commentCount: z.number().int().nonnegative().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type TaskDto = z.infer<typeof taskSchema>;

export const createTaskSchema = z.object({
  projectId: z.string().uuid(),
  parentTaskId: z.string().uuid().nullable().optional(),
  code: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[A-Z0-9_-]+$/, 'Task code must use uppercase letters, numbers, - or _')
    .optional(),
  title: z.string().min(2).max(240),
  description: z.string().max(10_000).nullable().optional(),
  status: z.enum(['BACKLOG', 'TODO']).optional(),
  priority: taskPrioritySchema.optional(),
  assigneeUserId: z.string().uuid().nullable().optional(),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional()
});
export type CreateTaskDto = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z.object({
  title: z.string().min(2).max(240).optional(),
  description: z.string().max(10_000).nullable().optional(),
  priority: taskPrioritySchema.optional(),
  assigneeUserId: z.string().uuid().nullable().optional(),
  parentTaskId: z.string().uuid().nullable().optional(),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  version: z.number().int().positive()
});
export type UpdateTaskDto = z.infer<typeof updateTaskSchema>;

export const changeTaskStatusSchema = z.object({
  status: taskStatusSchema,
  version: z.number().int().positive()
});
export type ChangeTaskStatusDto = z.infer<typeof changeTaskStatusSchema>;

export const reopenTaskSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  version: z.number().int().positive()
});
export type ReopenTaskDto = z.infer<typeof reopenTaskSchema>;

export const taskCommentSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  taskId: z.string().uuid(),
  authorUserId: z.string().uuid(),
  authorName: z.string(),
  authorEmail: z.string(),
  content: z.string(),
  isEdited: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type TaskCommentDto = z.infer<typeof taskCommentSchema>;

export const createTaskCommentSchema = z.object({
  content: z.string().trim().min(1).max(5000)
});
export type CreateTaskCommentDto = z.infer<typeof createTaskCommentSchema>;

export const updateTaskCommentSchema = z.object({
  content: z.string().trim().min(1).max(5000)
});
export type UpdateTaskCommentDto = z.infer<typeof updateTaskCommentSchema>;
