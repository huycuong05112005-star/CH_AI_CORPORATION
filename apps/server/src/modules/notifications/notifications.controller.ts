import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { paginationQuerySchema } from '@ch/contracts';
import { z } from 'zod';
import { paginated } from '../../shared/http/response-envelope.interceptor.js';
import { ZodValidationPipe } from '../../shared/http/zod-validation.pipe.js';
import {
  AuthGuard,
  CurrentPrincipal,
  type AuthenticatedPrincipal
} from '../identity-access/index.js';
import { NotificationsService } from './notifications.service.js';

const notificationsQuerySchema = paginationQuerySchema.extend({
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true'))
});

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List private notifications for current user' })
  async list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(notificationsQuerySchema))
    query: z.infer<typeof notificationsQuerySchema>
  ) {
    const { items, totalElements } = await this.notificationsService.list(principal, query);
    return paginated(items, {
      page: query.page,
      limit: query.limit,
      totalElements,
      totalPages: Math.ceil(totalElements / query.limit)
    });
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get unread notification count for current user' })
  async unreadCount(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.notificationsService.getUnreadCount(principal);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all unread notifications as read for current user' })
  async readAll(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.notificationsService.markAllRead(principal);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get single private notification by ID' })
  async getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.notificationsService.getById(principal, id);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark single notification as read' })
  async markRead(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.notificationsService.markRead(principal, id);
  }
}
