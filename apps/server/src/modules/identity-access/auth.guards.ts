import type { IncomingMessage } from 'node:http';
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AppDatabase } from '@ch/database';
import { userSessions, users } from '@ch/database/schema';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { EnvService } from '../../bootstrap/env.service.js';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';
import {
  type AuthenticatedPrincipal,
  REQUIRED_PERMISSIONS_KEY
} from './auth.decorators.js';
import { AuthorizationService } from './authorization.service.js';
import { TokenService } from './token.service.js';

export const REFRESH_COOKIE_NAME = 'ch_refresh';
export const CSRF_COOKIE_NAME = 'ch_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

interface RequestWithAuth extends IncomingMessage {
  principal?: AuthenticatedPrincipal;
  cookies?: Record<string, string | undefined>;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokenService: TokenService,
    private readonly authorizationService: AuthorizationService,
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithAuth>();
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing Bearer authorization token');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const payload = await this.tokenService.verifyAccessToken(token);

    const [sessionRow] = await this.db
      .select({
        sessionId: userSessions.id,
        userId: users.id,
        organizationId: users.organizationId,
        email: users.email,
        userStatus: users.status
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(
        and(
          eq(userSessions.id, payload.sessionId),
          eq(userSessions.userId, payload.sub),
          eq(userSessions.organizationId, payload.orgId),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, new Date()),
          isNull(users.deletedAt)
        )
      )
      .limit(1);

    if (!sessionRow || sessionRow.userStatus !== 'ACTIVE') {
      throw new UnauthorizedException('Session is revoked, expired, or user inactive');
    }

    const access = await this.authorizationService.resolveAccessContext(
      sessionRow.organizationId,
      sessionRow.userId
    );

    req.principal = {
      userId: sessionRow.userId,
      organizationId: sessionRow.organizationId,
      sessionId: sessionRow.sessionId,
      email: sessionRow.email,
      roles: access.roles,
      permissions: access.permissions,
      departmentScopes: access.departmentScopes,
      ...(payload.exp ? { tokenExpiresAt: payload.exp } : {})
    };

    return true;
  }
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authorizationService: AuthorizationService
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[] | undefined>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()]
    );
    if (!required || required.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<RequestWithAuth>();
    if (!req.principal) {
      throw new UnauthorizedException('Missing authenticated principal');
    }

    if (!this.authorizationService.hasPermissions(req.principal, required)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_INSUFFICIENT_PERMISSIONS',
        message: 'You do not have permission to perform this operation.'
      });
    }

    return true;
  }
}

@Injectable()
export class OriginCsrfGuard implements CanActivate {
  constructor(private readonly envService: EnvService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestWithAuth>();

    // Validate Origin when sent by browser requests
    const origin = req.headers.origin;
    if (origin) {
      const allowedOrigins = this.envService.env.CORS_ORIGIN.split(',').map((o) => o.trim());
      if (!allowedOrigins.includes(origin)) {
        throw new ForbiddenException({
          code: 'INVALID_ORIGIN',
          message: 'Origin not allowed'
        });
      }
    }

    // Validate double-submit CSRF token when cookie session is used
    const csrfCookie = req.cookies?.[CSRF_COOKIE_NAME];
    const csrfHeader = req.headers[CSRF_HEADER_NAME];
    const headerVal = Array.isArray(csrfHeader) ? csrfHeader[0] : csrfHeader;

    if (!csrfCookie || !headerVal || csrfCookie !== headerVal) {
      throw new ForbiddenException({
        code: 'CSRF_VALIDATION_FAILED',
        message: 'Invalid or missing CSRF token'
      });
    }

    return true;
  }
}
