import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { loginRequestSchema, type LoginRequestDto } from '@ch/contracts';
import { EnvService } from '../../bootstrap/env.service.js';
import type { RequestWithCorrelation } from '../../shared/http/correlation-id.middleware.js';
import { ZodValidationPipe } from '../../shared/http/zod-validation.pipe.js';
import {
  type AuthenticatedPrincipal,
  CurrentPrincipal
} from './auth.decorators.js';
import {
  AuthGuard,
  CSRF_COOKIE_NAME,
  OriginCsrfGuard,
  REFRESH_COOKIE_NAME
} from './auth.guards.js';
import { AuthService } from './auth.service.js';

interface RequestWithCookies extends RequestWithCorrelation {
  cookies?: Record<string, string | undefined>;
  socket: IncomingMessage['socket'];
}

function formatCookie(
  name: string,
  value: string,
  opts: {
    httpOnly: boolean;
    secure: boolean;
    sameSite: 'Lax' | 'Strict';
    path: string;
    maxAgeSeconds: number;
  }
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${opts.path}`,
    `Max-Age=${opts.maxAgeSeconds}`,
    `SameSite=${opts.sameSite}`
  ];
  if (opts.httpOnly) parts.push('HttpOnly');
  if (opts.secure) parts.push('Secure');
  return parts.join('; ');
}

@ApiTags('Authentication')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly envService: EnvService
  ) {}

  private extractClientContext(req: RequestWithCookies) {
    return {
      ipAddress: req.socket?.remoteAddress ?? 'unknown',
      userAgent: req.headers['user-agent'] ?? 'unknown',
      correlationId: req.correlationId ?? 'unknown'
    };
  }

  private setSessionCookies(res: ServerResponse, refreshToken: string, csrfToken: string): void {
    const isSecure = this.envService.env.COOKIE_SECURE;
    const maxAge = this.envService.env.REFRESH_TOKEN_TTL_SECONDS;

    res.setHeader('Set-Cookie', [
      formatCookie(REFRESH_COOKIE_NAME, refreshToken, {
        httpOnly: true,
        secure: isSecure,
        sameSite: 'Lax',
        path: '/api/v1/auth',
        maxAgeSeconds: maxAge
      }),
      formatCookie(CSRF_COOKIE_NAME, csrfToken, {
        httpOnly: false,
        secure: isSecure,
        sameSite: 'Lax',
        path: '/',
        maxAgeSeconds: maxAge
      })
    ]);
  }

  private clearSessionCookies(res: ServerResponse): void {
    const isSecure = this.envService.env.COOKIE_SECURE;
    res.setHeader('Set-Cookie', [
      formatCookie(REFRESH_COOKIE_NAME, '', {
        httpOnly: true,
        secure: isSecure,
        sameSite: 'Lax',
        path: '/api/v1/auth',
        maxAgeSeconds: 0
      }),
      formatCookie(CSRF_COOKIE_NAME, '', {
        httpOnly: false,
        secure: isSecure,
        sameSite: 'Lax',
        path: '/',
        maxAgeSeconds: 0
      })
    ]);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with email and password' })
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema)) dto: LoginRequestDto,
    @Req() req: RequestWithCookies,
    @Res({ passthrough: true }) res: ServerResponse
  ) {
    const issued = await this.authService.login(dto, this.extractClientContext(req));
    this.setSessionCookies(res, issued.rawRefreshToken, issued.csrfToken);
    return issued.sessionResponse;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(OriginCsrfGuard)
  @ApiOperation({ summary: 'Rotate refresh token and issue new access credentials' })
  async refresh(
    @Req() req: RequestWithCookies,
    @Res({ passthrough: true }) res: ServerResponse
  ) {
    try {
      const issued = await this.authService.refresh(
        req.cookies?.[REFRESH_COOKIE_NAME],
        this.extractClientContext(req)
      );
      this.setSessionCookies(res, issued.rawRefreshToken, issued.csrfToken);
      return issued.sessionResponse;
    } catch (error) {
      this.clearSessionCookies(res);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(OriginCsrfGuard)
  @ApiOperation({ summary: 'Revoke current session and clear cookies' })
  async logout(
    @Req() req: RequestWithCookies,
    @Res({ passthrough: true }) res: ServerResponse
  ) {
    await this.authService.logout(
      req.cookies?.[REFRESH_COOKIE_NAME],
      this.extractClientContext(req)
    );
    this.clearSessionCookies(res);
    return { loggedOut: true };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get authenticated user profile and effective permissions' })
  async me(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.authService.getCurrentUser(principal);
  }
}
