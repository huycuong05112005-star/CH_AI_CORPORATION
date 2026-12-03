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
import { AuditService } from './audit.service.js';

const auditQuerySchema = paginationQuerySchema.extend({
  action: z.string().max(96).optional(),
  resourceType: z.string().max(64).optional()
});

@ApiTags('Audit Logs')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'audit-logs', version: '1' })
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions('audit:read')
  @ApiOperation({ summary: 'Query immutable organization audit logs' })
  async list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(auditQuerySchema)) query: z.infer<typeof auditQuerySchema>
  ) {
    const { items, totalElements } = await this.auditService.list({
      organizationId: principal.organizationId,
      page: query.page,
      limit: query.limit,
      action: query.action,
      resourceType: query.resourceType,
      q: query.q
    });

    return paginated(items, {
      page: query.page,
      limit: query.limit,
      totalElements,
      totalPages: Math.ceil(totalElements / query.limit)
    });
  }
}
