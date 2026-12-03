import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors
} from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-node';
import {
  addProjectMemberSchema,
  createProjectSchema,
  paginationQuerySchema,
  projectPrioritySchema,
  projectStatusSchema,
  taskPrioritySchema,
  taskStatusSchema,
  updateProjectSchema,
  type AddProjectMemberDto,
  type CreateProjectDto,
  type UpdateProjectDto
} from '@ch/contracts';
import { z } from 'zod';
import { paginated } from '../../../shared/http/response-envelope.interceptor.js';
import { ZodValidationPipe } from '../../../shared/http/zod-validation.pipe.js';
import { ActivityService } from '../../activity/activity.service.js';
import type { UploadedFilePayload } from '../../files/file-content-validator.js';
import { FilesService } from '../../files/files.service.js';
import {
  AuthGuard,
  CurrentPrincipal,
  PermissionsGuard,
  RequirePermissions,
  type AuthenticatedPrincipal
} from '../../identity-access/index.js';
import { ProjectAccessService } from '../application/project-access.service.js';
import { ProjectsService } from '../application/projects.service.js';
import { ProjectRepository } from '../infrastructure/project.repository.js';

const listProjectsQuerySchema = paginationQuerySchema.extend({
  departmentId: z.string().uuid().optional(),
  status: projectStatusSchema.optional(),
  priority: projectPrioritySchema.optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true')
});

const listProjectTasksQuerySchema = paginationQuerySchema.extend({
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional()
});

@ApiTags('Projects')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'projects', version: '1' })
export class ProjectsController {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly accessService: ProjectAccessService,
    private readonly repository: ProjectRepository,
    private readonly activityService: ActivityService,
    private readonly filesService: FilesService
  ) {}

  @Get()
  @RequirePermissions('projects:read')
  @ApiOperation({ summary: 'List projects within user access scope' })
  async list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(listProjectsQuerySchema))
    query: z.infer<typeof listProjectsQuerySchema>
  ) {
    const { items, totalElements } = await this.projectsService.list(principal, query);
    return paginated(items, {
      page: query.page,
      limit: query.limit,
      totalElements,
      totalPages: Math.ceil(totalElements / query.limit)
    });
  }

  @Post()
  @RequirePermissions('projects:create')
  @ApiOperation({ summary: 'Create a new department project' })
  async create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createProjectSchema)) dto: CreateProjectDto
  ) {
    return this.projectsService.create(principal, dto);
  }

  @Get(':id')
  @RequirePermissions('projects:read')
  @ApiOperation({ summary: 'Get project overview and real task progress stats' })
  async getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.projectsService.getById(principal, id);
  }

  @Patch(':id')
  @RequirePermissions('projects:update')
  @ApiOperation({ summary: 'Update project details with optimistic concurrency version' })
  async update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateProjectSchema)) dto: UpdateProjectDto
  ) {
    return this.projectsService.update(principal, id, dto);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('projects:archive')
  @ApiOperation({ summary: 'Soft-archive project cleanly' })
  async archive(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.projectsService.archive(principal, id);
  }

  @Get(':id/members')
  @RequirePermissions('projects:read')
  @ApiOperation({ summary: 'List active human project team members' })
  async listMembers(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.projectsService.listMembers(principal, id);
  }

  @Post(':id/members')
  @RequirePermissions('projects:members:manage')
  @ApiOperation({ summary: 'Add or update project member role' })
  async addMember(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(addProjectMemberSchema)) dto: AddProjectMemberDto
  ) {
    return this.projectsService.addOrUpdateMember(principal, id, dto);
  }

  @Delete(':id/members/:userId')
  @RequirePermissions('projects:members:manage')
  @ApiOperation({ summary: 'Remove human project member' })
  async removeMember(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('userId', new ParseUUIDPipe()) userId: string
  ) {
    return this.projectsService.removeMember(principal, id, userId);
  }

  @Get(':id/tasks')
  @RequirePermissions('tasks:read')
  @ApiOperation({ summary: 'List project tasks with pagination and filters' })
  async listTasks(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodValidationPipe(listProjectTasksQuerySchema))
    query: z.infer<typeof listProjectTasksQuerySchema>
  ) {
    await this.accessService.assertReadAccess(principal, id);
    const { items, totalElements } = await this.repository.listProjectTasks(
      principal.organizationId,
      id,
      query
    );
    return paginated(items, {
      page: query.page,
      limit: query.limit,
      totalElements,
      totalPages: Math.ceil(totalElements / query.limit)
    });
  }

  @Get(':id/activity')
  @RequirePermissions('activity:read')
  @ApiOperation({ summary: 'List activity timeline scoped to project' })
  async listActivity(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodValidationPipe(paginationQuerySchema))
    query: z.infer<typeof paginationQuerySchema>
  ) {
    await this.accessService.assertReadAccess(principal, id);
    const { items, totalElements } = await this.activityService.list(principal, {
      ...query,
      projectId: id
    });
    return paginated(items, {
      page: query.page,
      limit: query.limit,
      totalElements,
      totalPages: Math.ceil(totalElements / query.limit)
    });
  }

  @Get(':id/files')
  @RequirePermissions('files:read')
  @ApiOperation({ summary: 'List deliverables attached to project' })
  async listFiles(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    await this.accessService.assertReadAccess(principal, id);
    return this.filesService.listByProject(principal.organizationId, id);
  }

  @Post(':id/files')
  @RequirePermissions('files:upload')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Upload deliverable file linked to project' })
  async uploadFile(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: UploadedFilePayload | undefined
  ) {
    const ctx = await this.accessService.assertContributeAccess(principal, id);
    if (ctx.status === 'ARCHIVED') {
      throw new BadRequestException('Cannot upload deliverables to an archived project.');
    }
    return this.filesService.uploadAndLink(principal, {
      file,
      projectId: id,
      departmentId: ctx.departmentId
    });
  }
}
