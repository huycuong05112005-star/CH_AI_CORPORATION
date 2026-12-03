import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-node';
import { EnvService } from '../../bootstrap/env.service.js';
import { ActivityModule } from '../activity/activity.module.js';
import { DepartmentsModule } from '../departments/departments.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ProjectAccessService } from './application/project-access.service.js';
import { ProjectsService } from './application/projects.service.js';
import { ProjectRepository } from './infrastructure/project.repository.js';
import { ProjectsController } from './presentation/projects.controller.js';

@Module({
  imports: [
    MulterModule.registerAsync({
      inject: [EnvService],
      useFactory: (envService: EnvService) => ({
        limits: {
          fileSize: envService.env.STORAGE_MAX_FILE_SIZE_BYTES,
          files: 1,
          parts: 10
        }
      })
    }),
    ActivityModule,
    DepartmentsModule,
    FilesModule,
    NotificationsModule
  ],
  controllers: [ProjectsController],
  providers: [ProjectRepository, ProjectAccessService, ProjectsService],
  exports: [ProjectRepository, ProjectAccessService, ProjectsService]
})
export class ProjectsModule {}
