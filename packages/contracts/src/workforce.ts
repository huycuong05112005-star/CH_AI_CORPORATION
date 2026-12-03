import { z } from 'zod';

export const agentTierSchema = z.enum(['EXECUTIVE', 'MANAGER', 'SPECIALIST']);
export type AgentTier = z.infer<typeof agentTierSchema>;

// Honest Phase 1.2 configuration states only (NO ONLINE / WORKING / BUSY)
export const agentConfigStatusSchema = z.enum(['DRAFT', 'CONFIGURED', 'DISABLED']);
export type AgentConfigStatus = z.infer<typeof agentConfigStatusSchema>;

export const agentProfileSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  departmentId: z.string().uuid().nullable(),
  departmentCode: z.string().nullable().optional(),
  departmentName: z.string().nullable().optional(),
  code: z.string(),
  name: z.string(),
  avatarRef: z.string().nullable(),
  jobTitle: z.string(),
  agentTier: agentTierSchema,
  description: z.string().nullable(),
  responsibilities: z.array(z.string()),
  configStatus: agentConfigStatusSchema,
  systemInstructionRef: z.string(),
  modelPolicyRef: z.record(z.string(), z.unknown()),
  toolConfigRef: z.record(z.string(), z.unknown()),
  knowledgeScopeRef: z.record(z.string(), z.unknown()),
  inputSchema: z.record(z.string(), z.unknown()),
  outputSchema: z.record(z.string(), z.unknown()),
  currentVersion: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type AgentProfileDto = z.infer<typeof agentProfileSchema>;

export const agentVersionSchema = z.object({
  id: z.string().uuid(),
  agentId: z.string().uuid(),
  versionNumber: z.number().int(),
  snapshotConfig: z.record(z.string(), z.unknown()),
  changeReason: z.string().nullable(),
  createdByUserId: z.string().uuid().nullable(),
  createdAt: z.string()
});
export type AgentVersionDto = z.infer<typeof agentVersionSchema>;

export const createAgentSchema = z.object({
  code: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[A-Z0-9_-]+$/, 'Agent code must use uppercase letters, numbers, - or _'),
  name: z.string().min(2).max(160),
  avatarRef: z.string().max(500).nullable().optional(),
  jobTitle: z.string().min(2).max(160),
  departmentId: z.string().uuid().nullable().optional(),
  agentTier: agentTierSchema.default('SPECIALIST'),
  description: z.string().max(2000).nullable().optional(),
  responsibilities: z.array(z.string().min(1).max(300)).default([]),
  configStatus: agentConfigStatusSchema.default('DRAFT'),
  systemInstructionRef: z.string().min(1).max(500),
  modelPolicyRef: z.record(z.string(), z.unknown()).default({}),
  toolConfigRef: z.record(z.string(), z.unknown()).default({}),
  knowledgeScopeRef: z.record(z.string(), z.unknown()).default({}),
  inputSchema: z.record(z.string(), z.unknown()).default({ type: 'object' }),
  outputSchema: z.record(z.string(), z.unknown()).default({ type: 'object' })
});
export type CreateAgentDto = z.infer<typeof createAgentSchema>;

export const updateAgentSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  avatarRef: z.string().max(500).nullable().optional(),
  jobTitle: z.string().min(2).max(160).optional(),
  departmentId: z.string().uuid().nullable().optional(),
  agentTier: agentTierSchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  responsibilities: z.array(z.string().min(1).max(300)).optional(),
  systemInstructionRef: z.string().min(1).max(500).optional(),
  modelPolicyRef: z.record(z.string(), z.unknown()).optional(),
  toolConfigRef: z.record(z.string(), z.unknown()).optional(),
  knowledgeScopeRef: z.record(z.string(), z.unknown()).optional(),
  inputSchema: z.record(z.string(), z.unknown()).optional(),
  outputSchema: z.record(z.string(), z.unknown()).optional(),
  changeReason: z.string().max(500).optional()
});
export type UpdateAgentDto = z.infer<typeof updateAgentSchema>;
