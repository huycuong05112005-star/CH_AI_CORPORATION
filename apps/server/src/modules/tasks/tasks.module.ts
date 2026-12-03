import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { TasksService } from './application/tasks.service.js';
import { TaskRepository } from './infrastructure/task.repository.js';
import { TasksController } from './presentation/tasks.controller.js';

@Module({
  imports: [ActivityModule, FilesModule, NotificationsModule, ProjectsModule],
  controllers: [TasksController],
  providers: [TaskRepository, TasksService],
  exports: [TaskRepository, TasksService]
})
export class TasksModule {}
