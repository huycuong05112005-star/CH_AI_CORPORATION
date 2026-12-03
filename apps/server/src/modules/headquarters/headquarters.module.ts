import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module.js';
import { DepartmentsModule } from '../departments/departments.module.js';
import { HealthModule } from '../health/health.module.js';
import { HeadquartersController } from './headquarters.controller.js';
import { HeadquartersService } from './headquarters.service.js';

@Module({
  imports: [ActivityModule, DepartmentsModule, HealthModule],
  controllers: [HeadquartersController],
  providers: [HeadquartersService],
  exports: [HeadquartersService]
})
export class HeadquartersModule {}
