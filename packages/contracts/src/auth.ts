import { z } from 'zod';

export const userRoleCodeSchema = z.enum([
  'COMPANY_OWNER',
  'ORGANIZATION_ADMIN',
  'DEPARTMENT_MANAGER',
  'EMPLOYEE',
  'VIEWER'
]);
export type UserRoleCode = z.infer<typeof userRoleCodeSchema>;

export const userStatusSchema = z.enum(['ACTIVE', 'INVITED', 'SUSPENDED']);
export type UserStatus = z.infer<typeof userStatusSchema>;

export const loginRequestSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(200)
});
export type LoginRequestDto = z.infer<typeof loginRequestSchema>;

export const authUserProfileSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  email: z.string().email(),
  fullName: z.string(),
  avatarUrl: z.string().nullable(),
  status: userStatusSchema,
  roles: z.array(userRoleCodeSchema),
  permissions: z.array(z.string()),
  departmentScopes: z.array(z.string().uuid()),
  lastLoginAt: z.string().nullable()
});
export type AuthUserProfile = z.infer<typeof authUserProfileSchema>;

export const authSessionResponseSchema = z.object({
  accessToken: z.string(),
  expiresInSeconds: z.number().int().positive(),
  csrfToken: z.string(),
  user: authUserProfileSchema
});
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

export const userListItemSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  email: z.string().email(),
  fullName: z.string(),
  avatarUrl: z.string().nullable(),
  status: userStatusSchema,
  roles: z.array(userRoleCodeSchema),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type UserListItem = z.infer<typeof userListItemSchema>;

export const updateUserSchema = z.object({
  fullName: z.string().min(1).max(160).optional(),
  status: userStatusSchema.optional(),
  roleCodes: z.array(userRoleCodeSchema).min(1).optional(),
  departmentIds: z.array(z.string().uuid()).optional()
});
export type UpdateUserDto = z.infer<typeof updateUserSchema>;

export const themeModeSchema = z.enum(['LIGHT', 'DARK', 'SYSTEM']);
export const interfaceModeSchema = z.enum(['VIRTUAL_HQ', 'ENTERPRISE_WORKSPACE']);

export const userPreferenceSchema = z.object({
  userId: z.string().uuid(),
  organizationId: z.string().uuid(),
  theme: themeModeSchema,
  preferredInterface: interfaceModeSchema,
  defaultStartupMode: interfaceModeSchema,
  locale: z.string(),
  timezone: z.string(),
  sidebarCollapsed: z.boolean(),
  updatedAt: z.string()
});
export type UserPreferenceDto = z.infer<typeof userPreferenceSchema>;

export const updateUserPreferenceSchema = z.object({
  theme: themeModeSchema.optional(),
  preferredInterface: interfaceModeSchema.optional(),
  defaultStartupMode: interfaceModeSchema.optional(),
  locale: z.string().min(2).max(24).optional(),
  timezone: z.string().min(2).max(64).optional(),
  sidebarCollapsed: z.boolean().optional()
});
export type UpdateUserPreferenceDto = z.infer<typeof updateUserPreferenceSchema>;
