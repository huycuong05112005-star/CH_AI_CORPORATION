import { Module } from '@nestjs/common';
import { DepartmentsModule } from '../departments/departments.module.js';
import { WorkforceService } from './application/workforce.service.js';
import { WorkforceRepository } from './infrastructure/workforce.repository.js';
import { WorkforceController } from './presentation/workforce.controller.js';

@Module({
  imports: [DepartmentsModule],
  controllers: [WorkforceController],
  providers: [WorkforceRepository, WorkforceService],
  exports: [WorkforceRepository, WorkforceService]
})
export class WorkforceModule {}
