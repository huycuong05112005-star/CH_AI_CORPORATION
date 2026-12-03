import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module.js';
import { DepartmentsModule } from '../departments/departments.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ProjectAccessService } from './application/project-access.service.js';
import { ProjectsService } from './application/projects.service.js';
import { ProjectRepository } from './infrastructure/project.repository.js';
import { ProjectsController } from './presentation/projects.controller.js';

@Module({
  imports: [ActivityModule, DepartmentsModule, FilesModule, NotificationsModule],
  controllers: [ProjectsController],
  providers: [ProjectRepository, ProjectAccessService, ProjectsService],
  exports: [ProjectRepository, ProjectAccessService, ProjectsService]
})
export class ProjectsModule {}
