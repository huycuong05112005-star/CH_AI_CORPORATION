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
  createDepartmentSchema,
  updateDepartmentSchema,
  type CreateDepartmentDto,
  type UpdateDepartmentDto
} from '@ch/contracts';
import { z } from 'zod';
import type { RequestWithCorrelation } from '../../../shared/http/correlation-id.middleware.js';
import { ZodValidationPipe } from '../../../shared/http/zod-validation.pipe.js';
import {
  AuthGuard,
  CurrentPrincipal,
  PermissionsGuard,
  RequirePermissions,
  type AuthenticatedPrincipal
} from '../../identity-access/index.js';
import { DepartmentsService } from '../application/departments.service.js';

const listDepartmentsQuerySchema = z.object({
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  q: z.string().max(200).optional()
});

@ApiTags('Departments')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'departments', version: '1' })
export class DepartmentsController {
  constructor(private readonly departmentsService: DepartmentsService) {}

  @Get()
  @RequirePermissions('departments:read')
  @ApiOperation({ summary: 'List all corporate departments ordered by floor' })
  async list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(listDepartmentsQuerySchema))
    query: z.infer<typeof listDepartmentsQuerySchema>
  ) {
    return this.departmentsService.list(principal, query);
  }

  @Get(':id')
  @RequirePermissions('departments:read')
  @ApiOperation({ summary: 'Get department details by ID' })
  async getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.departmentsService.getById(principal, id);
  }

  @Post()
  @RequirePermissions('departments:create')
  @ApiOperation({ summary: 'Create a new configurable department' })
  async create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createDepartmentSchema)) dto: CreateDepartmentDto,
    @Req() req: RequestWithCorrelation
  ) {
    return this.departmentsService.create(principal, dto, req.correlationId ?? 'unknown');
  }

  @Patch(':id')
  @RequirePermissions('departments:update')
  @ApiOperation({ summary: 'Update department details or configuration' })
  async update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateDepartmentSchema)) dto: UpdateDepartmentDto,
    @Req() req: RequestWithCorrelation
  ) {
    return this.departmentsService.update(principal, id, dto, req.correlationId ?? 'unknown');
  }

  @Post(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('departments:manage')
  @ApiOperation({ summary: 'Safely deactivate department without deleting historical records' })
  async deactivate(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithCorrelation
  ) {
    return this.departmentsService.deactivate(principal, id, req.correlationId ?? 'unknown');
  }
}
