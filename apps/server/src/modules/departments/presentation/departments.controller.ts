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
  paginationQuerySchema,
  projectStatusSchema,
  taskPrioritySchema,
  taskStatusSchema,
  updateDepartmentSchema,
  type CreateDepartmentDto,
  type UpdateDepartmentDto
} from '@ch/contracts';
import { z } from 'zod';
import type { RequestWithCorrelation } from '../../../shared/http/correlation-id.middleware.js';
import { paginated } from '../../../shared/http/response-envelope.interceptor.js';
import { ZodValidationPipe } from '../../../shared/http/zod-validation.pipe.js';
import { ActivityService } from '../../activity/activity.service.js';
import {
  AuthGuard,
  CurrentPrincipal,
  PermissionsGuard,
  RequirePermissions,
  type AuthenticatedPrincipal
} from '../../identity-access/index.js';
import { DepartmentsWorkspaceService } from '../application/departments-workspace.service.js';
import { DepartmentsService } from '../application/departments.service.js';

const listDepartmentsQuerySchema = z.object({
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  q: z.string().max(200).optional()
});

const deptProjectsQuerySchema = paginationQuerySchema.extend({
  status: projectStatusSchema.optional()
});

const deptTasksQuerySchema = paginationQuerySchema.extend({
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional()
});

@ApiTags('Departments')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'departments', version: '1' })
export class DepartmentsController {
  constructor(
    private readonly departmentsService: DepartmentsService,
    private readonly workspaceService: DepartmentsWorkspaceService,
    private readonly activityService: ActivityService
  ) {}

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

  @Get(':id/overview')
  @RequirePermissions('departments:read')
  @ApiOperation({ summary: 'Get real operational workspace metrics for department' })
  async getOverview(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.workspaceService.getOverview(principal, id);
  }

  @Get(':id/projects')
  @RequirePermissions('departments:read', 'projects:read')
  @ApiOperation({ summary: 'List department projects accessible to user' })
  async listProjects(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodValidationPipe(deptProjectsQuerySchema))
    query: z.infer<typeof deptProjectsQuerySchema>
  ) {
    const { items, totalElements } = await this.workspaceService.listProjects(principal, id, query);
    return paginated(items, {
      page: query.page,
      limit: query.limit,
      totalElements,
      totalPages: Math.ceil(totalElements / query.limit)
    });
  }

  @Get(':id/tasks')
  @RequirePermissions('departments:read', 'tasks:read')
  @ApiOperation({ summary: 'List department tasks accessible to user' })
  async listTasks(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodValidationPipe(deptTasksQuerySchema))
    query: z.infer<typeof deptTasksQuerySchema>
  ) {
    const { items, totalElements } = await this.workspaceService.listTasks(principal, id, query);
    return paginated(items, {
      page: query.page,
      limit: query.limit,
      totalElements,
      totalPages: Math.ceil(totalElements / query.limit)
    });
  }

  @Get(':id/members')
  @RequirePermissions('departments:read')
  @ApiOperation({ summary: 'List human department members' })
  async listMembers(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.workspaceService.listMembers(principal, id);
  }

  @Get(':id/workforce')
  @RequirePermissions('departments:read', 'workforce:read')
  @ApiOperation({ summary: 'List configured AI workforce profiles in department' })
  async listWorkforce(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.workspaceService.listWorkforce(principal, id);
  }

  @Get(':id/activity')
  @RequirePermissions('departments:read', 'activity:read')
  @ApiOperation({ summary: 'List business activity timeline scoped to department' })
  async listActivity(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodValidationPipe(paginationQuerySchema))
    query: z.infer<typeof paginationQuerySchema>
  ) {
    await this.departmentsService.getById(principal, id);
    const { items, totalElements } = await this.activityService.list(principal, {
      ...query,
      departmentId: id
    });
    return paginated(items, {
      page: query.page,
      limit: query.limit,
      totalElements,
      totalPages: Math.ceil(totalElements / query.limit)
    });
  }
}
