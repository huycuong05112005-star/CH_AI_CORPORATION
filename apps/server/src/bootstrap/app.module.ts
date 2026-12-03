import { Global, type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { createPinoOptions } from '@ch/observability';
import { LoggerModule } from 'nestjs-pino';
import { DatabaseModule } from '../infrastructure/database/database.module.js';
import { StorageModule } from '../infrastructure/storage/storage.module.js';
import { ValkeyModule } from '../infrastructure/valkey/valkey.module.js';
import { AuditModule } from '../modules/audit/audit.module.js';
import { DepartmentsModule } from '../modules/departments/departments.module.js';
import { HealthModule } from '../modules/health/health.module.js';
import { IdentityAccessModule } from '../modules/identity-access/identity-access.module.js';
import { OrganizationModule } from '../modules/organization/organization.module.js';
import { PreferencesModule } from '../modules/preferences/preferences.module.js';
import { WorkforceModule } from '../modules/workforce/workforce.module.js';
import { CorrelationIdMiddleware } from '../shared/http/correlation-id.middleware.js';
import { ProblemDetailsFilter } from '../shared/http/problem-details.filter.js';
import { ResponseEnvelopeInterceptor } from '../shared/http/response-envelope.interceptor.js';
import { EnvService } from './env.service.js';

@Global()
@Module({
  providers: [EnvService],
  exports: [EnvService]
})
export class EnvModule {}

@Module({
  imports: [
    EnvModule,
    LoggerModule.forRootAsync({
      inject: [EnvService],
      useFactory: (envService: EnvService) => ({
        pinoHttp: createPinoOptions(envService.env.LOG_LEVEL, envService.isDevelopment)
      })
    }),
    DatabaseModule,
    ValkeyModule,
    StorageModule,
    AuditModule,
    IdentityAccessModule,
    PreferencesModule,
    OrganizationModule,
    DepartmentsModule,
    WorkforceModule,
    HealthModule
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: ProblemDetailsFilter
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseEnvelopeInterceptor
    }
  ]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('{*path}');
  }
}
