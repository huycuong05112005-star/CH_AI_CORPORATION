import { z } from 'zod';
import { projectSchema } from './projects.js';
import { taskSchema } from './tasks.js';

export const activityEventSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  departmentId: z.string().uuid().nullable(),
  projectId: z.string().uuid().nullable(),
  taskId: z.string().uuid().nullable(),
  actorUserId: z.string().uuid().nullable(),
  actorName: z.string().nullable().optional(),
  actorEmail: z.string().nullable().optional(),
  eventType: z.string(),
  resourceType: z.string(),
  resourceId: z.string().uuid(),
  summary: z.string(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.string()
});
export type ActivityEventDto = z.infer<typeof activityEventSchema>;

export const notificationSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  recipientUserId: z.string().uuid(),
  actorUserId: z.string().uuid().nullable(),
  actorName: z.string().nullable().optional(),
  notificationType: z.string(),
  title: z.string(),
  description: z.string(),
  relatedResourceType: z.string().nullable(),
  relatedResourceId: z.string().uuid().nullable(),
  readAt: z.string().nullable(),
  createdAt: z.string()
});
export type NotificationDto = z.infer<typeof notificationSchema>;

export const fileAssetStateSchema = z.enum([
  'AVAILABLE',
  'DELETE_PENDING',
  'DELETE_FAILED',
  'DELETED'
]);
export type FileAssetState = z.infer<typeof fileAssetStateSchema>;

export const fileAssetSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  uploadedByUserId: z.string().uuid(),
  uploadedByName: z.string().nullable().optional(),
  originalFilename: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  sha256Checksum: z.string(),
  storageProvider: z.literal('LOCAL_FS'),
  state: fileAssetStateSchema,
  avScanStatus: z.literal('NOT_INTEGRATED'),
  projectId: z.string().uuid().nullable().optional(),
  taskId: z.string().uuid().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type FileAssetDto = z.infer<typeof fileAssetSchema>;

export const departmentOverviewSchema = z.object({
  departmentId: z.string().uuid(),
  departmentCode: z.string(),
  departmentName: z.string(),
  description: z.string().nullable(),
  floorNumber: z.number().int(),
  isActive: z.boolean(),
  managerUserId: z.string().uuid().nullable(),
  managerName: z.string().nullable(),
  projectCount: z.number().int().nonnegative(),
  activeProjectCount: z.number().int().nonnegative(),
  totalTasks: z.number().int().nonnegative(),
  openTasks: z.number().int().nonnegative(),
  completedTasks: z.number().int().nonnegative(),
  overdueTasks: z.number().int().nonnegative(),
  humanMemberCount: z.number().int().nonnegative(),
  configuredWorkforceCount: z.number().int().nonnegative(),
  totalWorkforceCount: z.number().int().nonnegative(),
  recentActivities: z.array(activityEventSchema)
});
export type DepartmentOverviewDto = z.infer<typeof departmentOverviewSchema>;

export const dashboardDepartmentWorkloadSchema = z.object({
  departmentId: z.string().uuid(),
  departmentCode: z.string(),
  departmentName: z.string(),
  floorNumber: z.number().int(),
  projectCount: z.number().int().nonnegative(),
  activeProjectCount: z.number().int().nonnegative(),
  totalTasks: z.number().int().nonnegative(),
  openTasks: z.number().int().nonnegative(),
  overdueTasks: z.number().int().nonnegative(),
  completedTasks: z.number().int().nonnegative(),
  configuredAgentCount: z.number().int().nonnegative()
});
export type DashboardDepartmentWorkloadDto = z.infer<
  typeof dashboardDepartmentWorkloadSchema
>;

export const dashboardOverviewSchema = z.object({
  projectSummary: z.object({
    totalProjects: z.number().int().nonnegative(),
    activeProjects: z.number().int().nonnegative(),
    onHoldProjects: z.number().int().nonnegative(),
    completedProjects: z.number().int().nonnegative(),
    byStatus: z.record(z.string(), z.number().int().nonnegative())
  }),
  taskSummary: z.object({
    totalTasks: z.number().int().nonnegative(),
    openTasks: z.number().int().nonnegative(),
    inProgressTasks: z.number().int().nonnegative(),
    blockedTasks: z.number().int().nonnegative(),
    overdueTasks: z.number().int().nonnegative(),
    completedTasks: z.number().int().nonnegative(),
    byStatus: z.record(z.string(), z.number().int().nonnegative())
  }),
  unreadNotificationCount: z.number().int().nonnegative(),
  departmentWorkload: z.array(dashboardDepartmentWorkloadSchema),
  recentProjects: z.array(projectSchema),
  recentTasks: z.array(taskSchema),
  recentActivities: z.array(activityEventSchema)
});
export type DashboardOverviewDto = z.infer<typeof dashboardOverviewSchema>;
