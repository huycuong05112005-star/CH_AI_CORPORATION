import { Global, Module } from '@nestjs/common';
import { OutboxMetricsService } from './application/outbox-metrics.service.js';
import { OutboxRelayService } from './application/outbox-relay.service.js';
import { OutboxWriter } from './application/outbox-writer.service.js';

@Global()
@Module({
  providers: [OutboxWriter, OutboxRelayService, OutboxMetricsService],
  exports: [OutboxWriter, OutboxRelayService, OutboxMetricsService]
})
export class OutboxModule {}
