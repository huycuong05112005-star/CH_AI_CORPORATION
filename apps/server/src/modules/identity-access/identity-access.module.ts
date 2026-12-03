import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthGuard, OriginCsrfGuard, PermissionsGuard } from './auth.guards.js';
import { AuthRateLimiterService } from './auth-rate-limiter.service.js';
import { AuthService } from './auth.service.js';
import { AuthorizationService } from './authorization.service.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Global()
@Module({
  controllers: [AuthController, UsersController],
  providers: [
    PasswordService,
    TokenService,
    AuthRateLimiterService,
    AuthorizationService,
    AuthGuard,
    PermissionsGuard,
    OriginCsrfGuard,
    AuthService,
    UsersService
  ],
  exports: [
    PasswordService,
    TokenService,
    AuthRateLimiterService,
    AuthorizationService,
    AuthGuard,
    PermissionsGuard,
    OriginCsrfGuard,
    AuthService,
    UsersService
  ]
})
export class IdentityAccessModule {}
