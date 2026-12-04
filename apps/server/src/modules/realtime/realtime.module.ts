import { Module } from '@nestjs/common';
import { EventsService } from './application/events.service.js';
import { RealtimeHubService } from './application/realtime-hub.service.js';
import { RealtimeVisibilityService } from './application/realtime-visibility.service.js';
import { CursorService } from './domain/cursor.service.js';
import { EventsController } from './presentation/events.controller.js';

@Module({
  controllers: [EventsController],
  providers: [CursorService, RealtimeVisibilityService, RealtimeHubService, EventsService],
  exports: [CursorService, RealtimeVisibilityService, RealtimeHubService, EventsService]
})
export class RealtimeModule {}
