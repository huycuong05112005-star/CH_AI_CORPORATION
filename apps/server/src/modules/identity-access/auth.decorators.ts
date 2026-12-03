import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata
} from '@nestjs/common';
import type { UserRoleCode } from '@ch/contracts';

export const REQUIRED_PERMISSIONS_KEY = 'required_permissions';

export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

export interface AuthenticatedPrincipal {
  userId: string;
  organizationId: string;
  sessionId: string;
  email: string;
  roles: UserRoleCode[];
  permissions: string[];
  departmentScopes: string[];
  tokenExpiresAt?: number;
}

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedPrincipal => {
    const req = ctx.switchToHttp().getRequest<{ principal?: AuthenticatedPrincipal }>();
    if (!req.principal) {
      throw new Error('AuthenticatedPrincipal missing from request context');
    }
    return req.principal;
  }
);
