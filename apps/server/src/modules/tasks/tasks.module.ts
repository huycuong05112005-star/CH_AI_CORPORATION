import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-node';
import { EnvService } from '../../bootstrap/env.service.js';
import { ActivityModule } from '../activity/activity.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { TasksService } from './application/tasks.service.js';
import { TaskRepository } from './infrastructure/task.repository.js';
import { TasksController } from './presentation/tasks.controller.js';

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
    FilesModule,
    NotificationsModule,
    ProjectsModule
  ],
  controllers: [TasksController],
  providers: [TaskRepository, TasksService],
  exports: [TaskRepository, TasksService]
})
export class TasksModule {}
