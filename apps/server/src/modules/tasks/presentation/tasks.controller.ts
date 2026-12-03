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
  changeTaskStatusSchema,
  createTaskCommentSchema,
  createTaskSchema,
  paginationQuerySchema,
  reopenTaskSchema,
  taskPrioritySchema,
  taskStatusSchema,
  updateTaskCommentSchema,
  updateTaskSchema,
  type ChangeTaskStatusDto,
  type CreateTaskCommentDto,
  type CreateTaskDto,
  type ReopenTaskDto,
  type UpdateTaskCommentDto,
  type UpdateTaskDto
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
import { ProjectAccessService } from '../../projects/application/project-access.service.js';
import { TasksService } from '../application/tasks.service.js';

const listTasksQuerySchema = paginationQuerySchema.extend({
  projectId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  parentTaskId: z.string().uuid().optional(),
  assigneeUserId: z.string().uuid().optional(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  overdueOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true')
});

@ApiTags('Tasks')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'tasks', version: '1' })
export class TasksController {
  constructor(
    private readonly tasksService: TasksService,
    private readonly projectAccessService: ProjectAccessService,
    private readonly activityService: ActivityService,
    private readonly filesService: FilesService
  ) {}

  @Get()
  @RequirePermissions('tasks:read')
  @ApiOperation({ summary: 'List business tasks within access scope' })
  async list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(listTasksQuerySchema))
    query: z.infer<typeof listTasksQuerySchema>
  ) {
    const { items, totalElements } = await this.tasksService.list(principal, query);
    return paginated(items, {
      page: query.page,
      limit: query.limit,
      totalElements,
      totalPages: Math.ceil(totalElements / query.limit)
    });
  }

  @Post()
  @RequirePermissions('tasks:create')
  @ApiOperation({ summary: 'Create a human-managed business task or subtask' })
  async create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(createTaskSchema)) dto: CreateTaskDto
  ) {
    return this.tasksService.create(principal, dto);
  }

  @Get(':id')
  @RequirePermissions('tasks:read')
  @ApiOperation({ summary: 'Get task details' })
  async getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.tasksService.getById(principal, id);
  }

  @Patch(':id')
  @RequirePermissions('tasks:update')
  @ApiOperation({ summary: 'Update task fields, priority, due date, or assignee' })
  async update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateTaskSchema)) dto: UpdateTaskDto
  ) {
    return this.tasksService.update(principal, id, dto);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('tasks:update')
  @ApiOperation({ summary: 'Transition task status following formal state policy' })
  async changeStatus(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(changeTaskStatusSchema)) dto: ChangeTaskStatusDto
  ) {
    return this.tasksService.changeStatus(principal, id, dto);
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('tasks:update')
  @ApiOperation({ summary: 'Reopen a completed (DONE) task with required reason' })
  async reopen(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(reopenTaskSchema)) dto: ReopenTaskDto
  ) {
    return this.tasksService.reopen(principal, id, dto);
  }

  @Get(':id/comments')
  @RequirePermissions('tasks:read')
  @ApiOperation({ summary: 'List comments on task' })
  async listComments(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.tasksService.listComments(principal, id);
  }

  @Post(':id/comments')
  @RequirePermissions('tasks:comment')
  @ApiOperation({ summary: 'Add comment to business task' })
  async addComment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(createTaskCommentSchema)) dto: CreateTaskCommentDto
  ) {
    return this.tasksService.addComment(principal, id, dto);
  }

  @Patch(':id/comments/:commentId')
  @RequirePermissions('tasks:comment')
  @ApiOperation({ summary: 'Edit task comment (author only)' })
  async updateComment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('commentId', new ParseUUIDPipe()) commentId: string,
    @Body(new ZodValidationPipe(updateTaskCommentSchema)) dto: UpdateTaskCommentDto
  ) {
    return this.tasksService.updateComment(principal, id, commentId, dto);
  }

  @Delete(':id/comments/:commentId')
  @RequirePermissions('tasks:comment')
  @ApiOperation({ summary: 'Delete task comment' })
  async deleteComment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('commentId', new ParseUUIDPipe()) commentId: string
  ) {
    return this.tasksService.deleteComment(principal, id, commentId);
  }

  @Get(':id/activity')
  @RequirePermissions('activity:read')
  @ApiOperation({ summary: 'List activity timeline scoped to task' })
  async listActivity(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodValidationPipe(paginationQuerySchema))
    query: z.infer<typeof paginationQuerySchema>
  ) {
    await this.tasksService.getById(principal, id);
    const { items, totalElements } = await this.activityService.list(principal, {
      ...query,
      taskId: id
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
  @ApiOperation({ summary: 'List deliverables attached to task' })
  async listFiles(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    await this.tasksService.getById(principal, id);
    return this.filesService.listByTask(principal.organizationId, id);
  }

  @Post(':id/files')
  @RequirePermissions('files:upload')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Upload deliverable file attached to task' })
  async uploadFile(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: UploadedFilePayload | undefined
  ) {
    const task = await this.tasksService.getById(principal, id);
    const projCtx = await this.projectAccessService.assertContributeAccess(principal, task.projectId);
    if (projCtx.status === 'ARCHIVED') {
      throw new BadRequestException('Cannot upload deliverables to an archived project.');
    }
    return this.filesService.uploadAndLink(principal, {
      file,
      projectId: task.projectId,
      departmentId: task.departmentId,
      taskId: task.id
    });
  }
}
