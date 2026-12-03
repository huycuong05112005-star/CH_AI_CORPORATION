import { Controller, Get, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthService } from './health.service.js';

@ApiTags('Health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness check' })
  getLive() {
    return this.healthService.getLiveness();
  }

  @Get('ready')
  @ApiOperation({
    summary: 'Readiness check (requires PostgreSQL + pgvector; reports Valkey separately)'
  })
  async getReady() {
    const readiness = await this.healthService.getReadiness();
    if (!readiness.ready) {
      throw new ServiceUnavailableException({
        code: 'DEPENDENCY_NOT_READY',
        message: 'Required backend dependencies (PostgreSQL/pgvector or storage) are not ready.',
        status: HttpStatus.SERVICE_UNAVAILABLE,
        errors: [
          {
            field: 'databaseReady',
            message: String(readiness.databaseReady)
          },
          {
            field: 'pgvectorEnabled',
            message: String(readiness.pgvectorEnabled)
          },
          {
            field: 'valkeyStatus',
            message: readiness.valkeyStatus
          }
        ]
      });
    }
    return readiness;
  }

  @Get()
  @ApiOperation({ summary: 'Detailed system health status' })
  async getHealth() {
    return this.healthService.getSystemHealth();
  }
}
