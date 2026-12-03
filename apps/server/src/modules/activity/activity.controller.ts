import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { paginationQuerySchema } from '@ch/contracts';
import { z } from 'zod';
import { paginated } from '../../shared/http/response-envelope.interceptor.js';
import { ZodValidationPipe } from '../../shared/http/zod-validation.pipe.js';
import {
  AuthGuard,
  CurrentPrincipal,
  PermissionsGuard,
  RequirePermissions,
  type AuthenticatedPrincipal
} from '../identity-access/index.js';
import { ActivityService } from './activity.service.js';

const activityQuerySchema = paginationQuerySchema.extend({
  departmentId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  taskId: z.string().uuid().optional(),
  eventType: z.string().max(64).optional()
});

@ApiTags('Business Activity')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'activity', version: '1' })
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @Get()
  @RequirePermissions('activity:read')
  @ApiOperation({ summary: 'Query user-facing corporate activity timeline within access scope' })
  async list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(activityQuerySchema)) query: z.infer<typeof activityQuerySchema>
  ) {
    const { items, totalElements } = await this.activityService.list(principal, query);
    return paginated(items, {
      page: query.page,
      limit: query.limit,
      totalElements,
      totalPages: Math.ceil(totalElements / query.limit)
    });
  }
}
