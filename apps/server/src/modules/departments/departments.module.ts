import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module.js';
import { DepartmentsWorkspaceService } from './application/departments-workspace.service.js';
import { DepartmentsService } from './application/departments.service.js';
import { DepartmentRepository } from './infrastructure/department.repository.js';
import { DepartmentsController } from './presentation/departments.controller.js';

@Module({
  imports: [ActivityModule],
  controllers: [DepartmentsController],
  providers: [DepartmentRepository, DepartmentsService, DepartmentsWorkspaceService],
  exports: [DepartmentRepository, DepartmentsService, DepartmentsWorkspaceService]
})
export class DepartmentsModule {}
