import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Query,
  Req,
  Res,
  UseGuards
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { eventsSinceQuerySchema } from '@ch/contracts';
import {
  AuthGuard,
  AuthorizationService,
  CurrentPrincipal,
  PermissionsGuard,
  RequirePermissions,
  type AuthenticatedPrincipal
} from '../../identity-access/index.js';
import { OutboxMetricsService } from '../../outbox/application/outbox-metrics.service.js';
import { ZodValidationPipe } from '../../../shared/http/zod-validation.pipe.js';
import { EventsService } from '../application/events.service.js';

@ApiTags('Realtime Events & Outbox')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'events', version: '1' })
export class EventsController {
  constructor(
    private readonly eventsService: EventsService,
    private readonly metricsService: OutboxMetricsService,
    private readonly authorizationService: AuthorizationService
  ) {}

  @Get('stream')
  @ApiOperation({ summary: 'Authenticated SSE stream for authorized organization realtime updates' })
  async stream(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Req() req: IncomingMessage,
    @Res() res: ServerResponse,
    @Query('cursor') cursorQuery?: string,
    @Query('token') queryToken?: string,
    @Query('access_token') queryAccessToken?: string
  ): Promise<void> {
    if (queryToken || queryAccessToken) {
      this.metricsService.recordUnauthorizedStreamAttempt();
      throw new BadRequestException({
        code: 'QUERY_TOKEN_FORBIDDEN',
        message: 'Access tokens must never be supplied in URL query parameters.'
      });
    }

    const lastEventIdHeader = req.headers['last-event-id'];
    const lastEventId = Array.isArray(lastEventIdHeader)
      ? lastEventIdHeader[0]
      : lastEventIdHeader;
    const rawCursor = lastEventId?.trim() || cursorQuery?.trim() || undefined;

    await this.eventsService.streamEvents(principal, req, res, rawCursor);
  }

  @Get('since')
  @ApiOperation({ summary: 'Retrieve authorized durable outbox events since cursor (catch-up replay)' })
  async since(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(eventsSinceQuerySchema))
    query: { cursor?: string; limit: number }
  ) {
    return this.eventsService.getEventsSince(principal, query.cursor, query.limit);
  }

  @Get('metrics')
  @RequirePermissions('organization:read')
  @ApiOperation({ summary: 'Authorized operational telemetry for Outbox Relay & SSE hub' })
  async getMetrics(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    if (!this.authorizationService.isOrgAdmin(principal)) {
      throw new ForbiddenException({
        code: 'REALTIME_METRICS_FORBIDDEN',
        message: 'Operational outbox telemetry is restricted to Company Owner and Organization Administrators.'
      });
    }
    return this.metricsService.getOrganizationMetrics(principal.organizationId);
  }
}
