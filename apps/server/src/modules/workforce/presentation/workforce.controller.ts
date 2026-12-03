import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  agentConfigStatusSchema,
  agentTierSchema,
  createAgentSchema,
  paginationQuerySchema,
  updateAgentSchema,
  type CreateAgentDto,
  type UpdateAgentDto
} from '@ch/contracts';
import { z } from 'zod';
import type { RequestWithCorrelation } from '../../../shared/http/correlation-id.middleware.js';
import { paginated } from '../../../shared/http/response-envelope.interceptor.js';
import { ZodValidationPipe } from '../../../shared/http/zod-validation.pipe.js';
import {
  AuthGuard,
  CurrentPrincipal,
  PermissionsGuard,
  RequirePermissions,
  type AuthenticatedPrincipal
} from '../../identity-access/index.js';
import { WorkforceService } from '../application/workforce.service.js';

const listAgentsQuerySchema = paginationQuerySchema.extend({
  departmentId: z.string().uuid().optional(),
  agentTier: agentTierSchema.optional(),
  configStatus: agentConfigStatusSchema.optional()
});

@ApiTags('AI Workforce Registry')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'agents', version: '1' })
export class WorkforceController {
  constructor(private readonly workforceService: WorkforceService) {}

  @Get()
  @RequirePermissions('workforce:read')
  @ApiOperation({ summary: 'List registered AI employee configuration profiles' })
  async list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(listAgentsQuerySchema))
    query: z.infer<typeof listAgentsQuerySchema>
  ) {
    const { items, totalElements } = await this.workforceService.list(principal, query);
    return paginated(items, {
      page: query.page,
      limit: query.limit,
      totalElements,
      totalPages: Math.ceil(totalElements / query.limit)
    });
  }

  @Get(':id')
  @RequirePermissions('workforce:read')
  @ApiOperation({ summary: 'Get AI employee profile and version history' })
  async getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.workforceService.getById(principal, id);
  }

  @Post()
  @RequirePermissions('workforce:create')
  @ApiOperation({ summary: 'Register a new AI employee configuration profile' })
  async create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createAgentSchema)) dto: CreateAgentDto,
    @Req() req: RequestWithCorrelation
  ) {
    return this.workforceService.create(principal, dto, req.correlationId ?? 'unknown');
  }

  @Patch(':id')
  @RequirePermissions('workforce:update')
  @ApiOperation({ summary: 'Update AI employee configuration and record new version snapshot' })
  async update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateAgentSchema)) dto: UpdateAgentDto,
    @Req() req: RequestWithCorrelation
  ) {
    return this.workforceService.update(principal, id, dto, req.correlationId ?? 'unknown');
  }

  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('workforce:activate')
  @ApiOperation({ summary: 'Mark AI agent configuration as CONFIGURED' })
  async activate(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithCorrelation
  ) {
    return this.workforceService.setConfigStatus(
      principal,
      id,
      'CONFIGURED',
      req.correlationId ?? 'unknown'
    );
  }

  @Post(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('workforce:deactivate')
  @ApiOperation({ summary: 'Disable AI agent configuration' })
  async deactivate(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithCorrelation
  ) {
    return this.workforceService.setConfigStatus(
      principal,
      id,
      'DISABLED',
      req.correlationId ?? 'unknown'
    );
  }
}
