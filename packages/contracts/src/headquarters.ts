import { z } from 'zod';
import { activityEventSchema } from './operations.js';
import { agentProfileSchema } from './workforce.js';

export const headquartersFloorKindSchema = z.enum([
  'EXECUTIVE',
  'RESERVED',
  'DEPARTMENT',
  'INFRASTRUCTURE'
]);
export type HeadquartersFloorKind = z.infer<typeof headquartersFloorKindSchema>;

export const departmentOperationalStatusSchema = z.enum([
  'ATTENTION_REQUIRED',
  'ACTIVE_WORK',
  'OPEN_WORK',
  'QUIET'
]);
export type DepartmentOperationalStatus = z.infer<typeof departmentOperationalStatusSchema>;

export const headquartersDepartmentSummarySchema = z.object({
  departmentId: z.string().uuid(),
  departmentCode: z.string(),
  departmentName: z.string(),
  description: z.string().nullable(),
  floorNumber: z.number().int(),
  displayOrder: z.number().int(),
  isActive: z.boolean(),
  managerUserId: z.string().uuid().nullable(),
  managerName: z.string().nullable(),
  projectCount: z.number().int().nonnegative(),
  activeProjectCount: z.number().int().nonnegative(),
  totalTasks: z.number().int().nonnegative(),
  openTasks: z.number().int().nonnegative(),
  backlogTasks: z.number().int().nonnegative(),
  todoTasks: z.number().int().nonnegative(),
  inProgressTasks: z.number().int().nonnegative(),
  inReviewTasks: z.number().int().nonnegative(),
  blockedTasks: z.number().int().nonnegative(),
  overdueTasks: z.number().int().nonnegative(),
  completedTasks: z.number().int().nonnegative(),
  humanMemberCount: z.number().int().nonnegative(),
  totalWorkforceCount: z.number().int().nonnegative(),
  configuredWorkforceCount: z.number().int().nonnegative(),
  draftWorkforceCount: z.number().int().nonnegative(),
  disabledWorkforceCount: z.number().int().nonnegative(),
  operationalStatus: departmentOperationalStatusSchema
});
export type HeadquartersDepartmentSummaryDto = z.infer<typeof headquartersDepartmentSummarySchema>;

export const headquartersExecutiveHumanSchema = z.object({
  userId: z.string().uuid(),
  fullName: z.string(),
  roleCodes: z.array(z.string())
});
export type HeadquartersExecutiveHumanDto = z.infer<typeof headquartersExecutiveHumanSchema>;

export const headquartersExecutiveAgentSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  jobTitle: z.string(),
  agentTier: z.enum(['EXECUTIVE', 'MANAGER', 'SPECIALIST']),
  configStatus: z.enum(['DRAFT', 'CONFIGURED', 'DISABLED']),
  departmentId: z.string().uuid().nullable(),
  departmentName: z.string().nullable()
});
export type HeadquartersExecutiveAgentDto = z.infer<typeof headquartersExecutiveAgentSchema>;

export const headquartersExecutiveZoneSchema = z.object({
  floorNumber: z.literal(10),
  title: z.string(),
  description: z.string(),
  humanExecutives: z.array(headquartersExecutiveHumanSchema),
  executiveAgents: z.array(headquartersExecutiveAgentSchema),
  supervisorAgentsCount: z.number().int().nonnegative()
});
export type HeadquartersExecutiveZoneDto = z.infer<typeof headquartersExecutiveZoneSchema>;

export const headquartersInfrastructureComponentSchema = z.object({
  status: z.enum(['up', 'degraded', 'down']),
  latencyMs: z.number().nonnegative().optional(),
  pgvectorEnabled: z.boolean().optional()
});

export const headquartersInfrastructureSummarySchema = z.object({
  authorized: z.boolean(),
  floorNumber: z.literal(0),
  floorLabel: z.literal('B1'),
  title: z.string(),
  apiStatus: z.enum(['up', 'degraded', 'down']).nullable(),
  uptimeSeconds: z.number().int().nonnegative().nullable(),
  postgres: headquartersInfrastructureComponentSchema.nullable(),
  valkey: headquartersInfrastructureComponentSchema.nullable(),
  storage: z
    .object({
      status: z.enum(['up', 'down'])
    })
    .nullable(),
  futurePhasesNote: z.string()
});
export type HeadquartersInfrastructureSummaryDto = z.infer<
  typeof headquartersInfrastructureSummarySchema
>;

export const headquartersFloorSchema = z.object({
  floorNumber: z.number().int(),
  floorLabel: z.string(),
  kind: headquartersFloorKindSchema,
  title: z.string(),
  subtitle: z.string(),
  departments: z.array(headquartersDepartmentSummarySchema)
});
export type HeadquartersFloorDto = z.infer<typeof headquartersFloorSchema>;

export const headquartersOverviewSchema = z.object({
  organization: z.object({
    id: z.string().uuid(),
    code: z.string(),
    name: z.string(),
    timezone: z.string(),
    locale: z.string()
  }),
  floors: z.array(headquartersFloorSchema),
  executiveZone: headquartersExecutiveZoneSchema,
  infrastructure: headquartersInfrastructureSummarySchema,
  totals: z.object({
    departmentCount: z.number().int().nonnegative(),
    projectCount: z.number().int().nonnegative(),
    openTasks: z.number().int().nonnegative(),
    overdueTasks: z.number().int().nonnegative(),
    configuredAgentsCount: z.number().int().nonnegative()
  }),
  lastUpdatedAt: z.string()
});
export type HeadquartersOverviewDto = z.infer<typeof headquartersOverviewSchema>;

export const headquartersDepartmentInspectorSchema = z.object({
  summary: headquartersDepartmentSummarySchema,
  humanMembers: z.array(
    z.object({
      id: z.string().uuid(),
      userId: z.string().uuid(),
      fullName: z.string(),
      email: z.string(),
      memberRole: z.string()
    })
  ),
  workforceAgents: z.array(agentProfileSchema),
  recentActivities: z.array(activityEventSchema),
  lastUpdatedAt: z.string()
});
export type HeadquartersDepartmentInspectorDto = z.infer<
  typeof headquartersDepartmentInspectorSchema
>;
