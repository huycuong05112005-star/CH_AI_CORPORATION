import { randomUUID } from 'node:crypto';
import {
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException
} from '@nestjs/common';
import type {
  AuthSessionResponse,
  AuthUserProfile,
  LoginRequestDto
} from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import { organizations, userSessions, users } from '@ch/database/schema';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { EnvService } from '../../bootstrap/env.service.js';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedPrincipal } from './auth.decorators.js';
import { AuthRateLimiterService } from './auth-rate-limiter.service.js';
import { AuthorizationService } from './authorization.service.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

export interface IssuedSessionResult {
  sessionResponse: AuthSessionResponse;
  rawRefreshToken: string;
  csrfToken: string;
}

export interface RequestClientContext {
  ipAddress: string;
  userAgent: string;
  correlationId: string;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    private readonly envService: EnvService,
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
    private readonly authorizationService: AuthorizationService,
    private readonly rateLimiter: AuthRateLimiterService,
    private readonly auditService: AuditService
  ) {}

  async login(dto: LoginRequestDto, ctx: RequestClientContext): Promise<IssuedSessionResult> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    await this.rateLimiter.consume(`login:${ctx.ipAddress}:${normalizedEmail}`, 15, 60);

    const [org] = await this.db
      .select()
      .from(organizations)
      .where(and(eq(organizations.code, 'CH-AI-CORP'), isNull(organizations.deletedAt)))
      .limit(1);

    if (!org || org.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid credentials');
    }

    const [user] = await this.db
      .select()
      .from(users)
      .where(
        and(
          eq(users.organizationId, org.id),
          sql`LOWER(${users.email}) = ${normalizedEmail}`,
          isNull(users.deletedAt)
        )
      )
      .limit(1);

    if (!user || user.status !== 'ACTIVE') {
      await this.auditService.record({
        organizationId: org.id,
        actorUserId: null,
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'USER_SESSION',
        correlationId: ctx.correlationId,
        metadata: { email: normalizedEmail, reason: 'USER_NOT_FOUND_OR_INACTIVE', ip: ctx.ipAddress }
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordValid = await this.passwordService.verify(user.passwordHash, dto.password);
    if (!passwordValid) {
      await this.auditService.record({
        organizationId: org.id,
        actorUserId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'USER_SESSION',
        resourceId: user.id,
        correlationId: ctx.correlationId,
        metadata: { email: normalizedEmail, reason: 'INVALID_PASSWORD', ip: ctx.ipAddress }
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    const rawRefreshToken = this.tokenService.generateOpaqueToken(48);
    const refreshTokenHash = this.tokenService.hashToken(rawRefreshToken);
    const csrfToken = this.tokenService.generateOpaqueToken(24);
    const tokenFamilyId = randomUUID();
    const refreshExpiresAt = new Date(
      Date.now() + this.envService.env.REFRESH_TOKEN_TTL_SECONDS * 1000
    );

    const [createdSession] = await this.db.transaction(async (tx) => {
      const [session] = await tx
        .insert(userSessions)
        .values({
          organizationId: org.id,
          userId: user.id,
          refreshTokenHash,
          tokenFamilyId,
          userAgent: ctx.userAgent,
          ipAddress: ctx.ipAddress,
          expiresAt: refreshExpiresAt
        })
        .returning();

      await tx
        .update(users)
        .set({ lastLoginAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, user.id));

      await this.auditService.record(
        {
          organizationId: org.id,
          actorUserId: user.id,
          action: 'AUTH_LOGIN_SUCCESS',
          resourceType: 'USER_SESSION',
          resourceId: session?.id ?? null,
          correlationId: ctx.correlationId,
          metadata: { ip: ctx.ipAddress }
        },
        tx
      );

      return [session];
    });

    if (!createdSession) {
      throw new Error('Failed to create user session');
    }

    const access = await this.authorizationService.resolveAccessContext(org.id, user.id);
    const { token: accessToken, expiresInSeconds } = await this.tokenService.signAccessToken({
      sub: user.id,
      orgId: org.id,
      sessionId: createdSession.id
    });

    return {
      rawRefreshToken,
      csrfToken,
      sessionResponse: {
        accessToken,
        expiresInSeconds,
        csrfToken,
        user: {
          id: user.id,
          organizationId: org.id,
          email: user.email,
          fullName: user.fullName,
          avatarUrl: user.avatarUrl,
          status: user.status,
          roles: access.roles,
          permissions: access.permissions,
          departmentScopes: access.departmentScopes,
          lastLoginAt: new Date().toISOString()
        }
      }
    };
  }

  async refresh(
    rawRefreshToken: string | undefined,
    ctx: RequestClientContext
  ): Promise<IssuedSessionResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Missing refresh token');
    }

    await this.rateLimiter.consume(`refresh:${ctx.ipAddress}`, 30, 60);
    const presentedHash = this.tokenService.hashToken(rawRefreshToken);

    const [existingSession] = await this.db
      .select()
      .from(userSessions)
      .where(eq(userSessions.refreshTokenHash, presentedHash))
      .limit(1);

    if (!existingSession) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Reuse detection: if token was already revoked, revoke entire family immediately
    if (existingSession.revokedAt !== null) {
      await this.db.transaction(async (tx) => {
        await tx
          .update(userSessions)
          .set({
            revokedAt: new Date(),
            revokedReason: 'TOKEN_REUSE_DETECTED'
          })
          .where(
            and(
              eq(userSessions.tokenFamilyId, existingSession.tokenFamilyId),
              isNull(userSessions.revokedAt)
            )
          );

        await this.auditService.record(
          {
            organizationId: existingSession.organizationId,
            actorUserId: existingSession.userId,
            action: 'AUTH_REFRESH_REUSE_DETECTED',
            resourceType: 'USER_SESSION',
            resourceId: existingSession.id,
            correlationId: ctx.correlationId,
            metadata: {
              tokenFamilyId: existingSession.tokenFamilyId,
              ip: ctx.ipAddress
            }
          },
          tx
        );
      });
      throw new UnauthorizedException('Refresh token reuse detected. Session family revoked.');
    }

    if (existingSession.expiresAt <= new Date()) {
      await this.db
        .update(userSessions)
        .set({ revokedAt: new Date(), revokedReason: 'EXPIRED' })
        .where(eq(userSessions.id, existingSession.id));
      throw new UnauthorizedException('Refresh token expired');
    }

    const [user] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, existingSession.userId), isNull(users.deletedAt)))
      .limit(1);

    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('User account inactive');
    }

    const nextRawRefreshToken = this.tokenService.generateOpaqueToken(48);
    const nextHash = this.tokenService.hashToken(nextRawRefreshToken);
    const csrfToken = this.tokenService.generateOpaqueToken(24);
    const nextExpiresAt = new Date(
      Date.now() + this.envService.env.REFRESH_TOKEN_TTL_SECONDS * 1000
    );

    const [newSession] = await this.db.transaction(async (tx) => {
      await tx
        .update(userSessions)
        .set({
          revokedAt: new Date(),
          revokedReason: 'ROTATED'
        })
        .where(eq(userSessions.id, existingSession.id));

      const [inserted] = await tx
        .insert(userSessions)
        .values({
          organizationId: existingSession.organizationId,
          userId: user.id,
          refreshTokenHash: nextHash,
          tokenFamilyId: existingSession.tokenFamilyId,
          userAgent: ctx.userAgent,
          ipAddress: ctx.ipAddress,
          expiresAt: nextExpiresAt
        })
        .returning();

      return [inserted];
    });

    if (!newSession) {
      throw new Error('Failed to rotate refresh session');
    }

    const access = await this.authorizationService.resolveAccessContext(
      existingSession.organizationId,
      user.id
    );
    const { token: accessToken, expiresInSeconds } = await this.tokenService.signAccessToken({
      sub: user.id,
      orgId: existingSession.organizationId,
      sessionId: newSession.id
    });

    return {
      rawRefreshToken: nextRawRefreshToken,
      csrfToken,
      sessionResponse: {
        accessToken,
        expiresInSeconds,
        csrfToken,
        user: {
          id: user.id,
          organizationId: existingSession.organizationId,
          email: user.email,
          fullName: user.fullName,
          avatarUrl: user.avatarUrl,
          status: user.status,
          roles: access.roles,
          permissions: access.permissions,
          departmentScopes: access.departmentScopes,
          lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null
        }
      }
    };
  }

  async logout(rawRefreshToken: string | undefined, ctx: RequestClientContext): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }

    const hash = this.tokenService.hashToken(rawRefreshToken);
    const [session] = await this.db
      .select()
      .from(userSessions)
      .where(eq(userSessions.refreshTokenHash, hash))
      .limit(1);

    if (!session) {
      return;
    }

    await this.db.transaction(async (tx) => {
      await tx
        .update(userSessions)
        .set({
          revokedAt: new Date(),
          revokedReason: 'LOGOUT'
        })
        .where(and(eq(userSessions.id, session.id), isNull(userSessions.revokedAt)));

      await this.auditService.record(
        {
          organizationId: session.organizationId,
          actorUserId: session.userId,
          action: 'AUTH_LOGOUT',
          resourceType: 'USER_SESSION',
          resourceId: session.id,
          correlationId: ctx.correlationId,
          metadata: { ip: ctx.ipAddress }
        },
        tx
      );
    });
  }

  async getCurrentUser(principal: AuthenticatedPrincipal): Promise<AuthUserProfile> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(
        and(
          eq(users.id, principal.userId),
          eq(users.organizationId, principal.organizationId),
          isNull(users.deletedAt)
        )
      )
      .limit(1);

    if (!user) {
      throw new NotFoundException('Authenticated user not found');
    }

    return {
      id: user.id,
      organizationId: user.organizationId,
      email: user.email,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl,
      status: user.status as AuthUserProfile['status'],
      roles: principal.roles,
      permissions: principal.permissions,
      departmentScopes: principal.departmentScopes,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null
    };
  }
}
