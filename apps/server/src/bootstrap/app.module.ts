import { Global, type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { createPinoOptions } from '@ch/observability';
import { LoggerModule } from 'nestjs-pino';
import { DatabaseModule } from '../infrastructure/database/database.module.js';
import { StorageModule } from '../infrastructure/storage/storage.module.js';
import { ValkeyModule } from '../infrastructure/valkey/valkey.module.js';
import { AuditModule } from '../modules/audit/audit.module.js';
import { ActivityModule } from '../modules/activity/activity.module.js';
import { DashboardModule } from '../modules/dashboard/dashboard.module.js';
import { DepartmentsModule } from '../modules/departments/departments.module.js';
import { FilesModule } from '../modules/files/files.module.js';
import { HeadquartersModule } from '../modules/headquarters/headquarters.module.js';
import { HealthModule } from '../modules/health/health.module.js';
import { IdentityAccessModule } from '../modules/identity-access/identity-access.module.js';
import { NotificationsModule } from '../modules/notifications/notifications.module.js';
import { OrganizationModule } from '../modules/organization/organization.module.js';
import { OutboxModule } from '../modules/outbox/outbox.module.js';
import { PreferencesModule } from '../modules/preferences/preferences.module.js';
import { ProjectsModule } from '../modules/projects/projects.module.js';
import { RealtimeModule } from '../modules/realtime/realtime.module.js';
import { TasksModule } from '../modules/tasks/tasks.module.js';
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
    OutboxModule,
    AuditModule,
    ActivityModule,
    NotificationsModule,
    FilesModule,
    IdentityAccessModule,
    PreferencesModule,
    OrganizationModule,
    DepartmentsModule,
    WorkforceModule,
    ProjectsModule,
    TasksModule,
    DashboardModule,
    HeadquartersModule,
    RealtimeModule,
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
