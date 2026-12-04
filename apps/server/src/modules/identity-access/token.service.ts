import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { EnvService } from '../../bootstrap/env.service.js';

export interface AccessTokenPayload {
  sub: string;
  orgId: string;
  sessionId: string;
  exp?: number;
}

@Injectable()
export class TokenService {
  private readonly encoder = new TextEncoder();

  constructor(private readonly envService: EnvService) {}

  private getAccessSecret(): Uint8Array {
    const secret =
      this.envService.env.JWT_ACCESS_SECRET ??
      (this.envService.env.NODE_ENV === 'production'
        ? undefined
        : 'dev_only_fallback_secret_must_be_overridden_in_env_32chars');

    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET is not configured');
    }
    return this.encoder.encode(secret);
  }

  async signAccessToken(payload: AccessTokenPayload): Promise<{
    token: string;
    expiresInSeconds: number;
  }> {
    const ttl = this.envService.env.JWT_ACCESS_TTL_SECONDS;
    const token = await new SignJWT({
      orgId: payload.orgId,
      sessionId: payload.sessionId,
      type: 'access'
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(payload.sub)
      .setIssuedAt()
      .setExpirationTime(`${ttl}s`)
      .sign(this.getAccessSecret());

    return { token, expiresInSeconds: ttl };
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    try {
      const { payload } = await jwtVerify(token, this.getAccessSecret());
      if (
        payload.type !== 'access' ||
        typeof payload.sub !== 'string' ||
        typeof payload.orgId !== 'string' ||
        typeof payload.sessionId !== 'string'
      ) {
        throw new UnauthorizedException('Invalid access token claims');
      }
      return {
        sub: payload.sub,
        orgId: payload.orgId,
        sessionId: payload.sessionId,
        ...(typeof payload.exp === 'number' ? { exp: payload.exp * 1000 } : {})
      };
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  generateOpaqueToken(bytes = 48): string {
    return randomBytes(bytes).toString('base64url');
  }

  hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }
}
