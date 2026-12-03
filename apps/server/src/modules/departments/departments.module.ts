import { Module } from '@nestjs/common';
import { DepartmentsService } from './application/departments.service.js';
import { DepartmentRepository } from './infrastructure/department.repository.js';
import { DepartmentsController } from './presentation/departments.controller.js';

@Module({
  controllers: [DepartmentsController],
  providers: [DepartmentRepository, DepartmentsService],
  exports: [DepartmentRepository, DepartmentsService]
})
export class DepartmentsModule {}
