import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createPinoOptions } from '@ch/observability';
import { Logger, LoggerModule } from 'nestjs-pino';
import { DatabaseModule } from '../infrastructure/database/database.module.js';
import { ValkeyModule } from '../infrastructure/valkey/valkey.module.js';
import { ValkeyService } from '../infrastructure/valkey/valkey.service.js';
import { OutboxRelayService } from '../modules/outbox/application/outbox-relay.service.js';
import { OutboxModule } from '../modules/outbox/outbox.module.js';
import { EnvModule } from './app.module.js';
import { EnvService } from './env.service.js';

@Module({
  imports: [
    EnvModule,
    LoggerModule.forRootAsync({
      inject: [EnvService],
      useFactory: (envService: EnvService) => ({
        pinoHttp: createPinoOptions(envService.env.LOG_LEVEL, envService.isDevelopment)
      })
    }),
    DatabaseModule,
    ValkeyModule,
    OutboxModule
  ]
})
export class OutboxRelayWorkerModule {}

export class OutboxRelayWorkerRunner {
  private stopped = false;
  private loopPromise: Promise<void> | null = null;
  private lastCleanupAt = 0;

  constructor(
    private readonly relayService: OutboxRelayService,
    private readonly valkeyService: ValkeyService,
    private readonly envService: EnvService,
    private readonly logger: Logger
  ) {}

  start(): void {
    if (this.loopPromise) return;
    this.stopped = false;
    this.loopPromise = this.runLoop();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.loopPromise) {
      await this.loopPromise;
      this.loopPromise = null;
    }
    await this.valkeyService.clearWorkerHeartbeat(this.relayService.getDefaultWorkerId());
  }

  private async runLoop(): Promise<void> {
    const workerId = this.relayService.getDefaultWorkerId();
    const basePollMs = this.envService.env.OUTBOX_RELAY_POLL_INTERVAL_MS;
    const cleanupIntervalMs = this.envService.env.OUTBOX_CLEANUP_INTERVAL_SECONDS * 1_000;
    let consecutiveErrors = 0;

    this.logger.log(`Outbox Relay Worker started (workerId=${workerId})`, 'OutboxRelayWorker');

    while (!this.stopped) {
      try {
        await this.valkeyService.recordWorkerHeartbeat(workerId, 15);
        const result = await this.relayService.processBatchOnce({ workerId });

        if (Date.now() - this.lastCleanupAt >= cleanupIntervalMs) {
          this.lastCleanupAt = Date.now();
          const purged = await this.relayService.purgeExpiredPublishedEvents();
          if (purged > 0) {
            this.logger.log(`Purged ${purged} expired outbox events beyond retention window`);
          }
        }

        consecutiveErrors = 0;
        const sleepMs = result.claimedCount > 0 ? 15 : basePollMs;
        await this.sleepInterruptible(sleepMs);
      } catch (error) {
        consecutiveErrors += 1;
        const backoffMs = Math.min(10_000, basePollMs * Math.pow(2, Math.min(consecutiveErrors, 6)));
        this.logger.warn(
          `Outbox Relay loop error (attempt=${consecutiveErrors}, retryInMs=${backoffMs}): ${
            error instanceof Error ? error.message : 'Unknown error'
          }`
        );
        await this.sleepInterruptible(backoffMs);
      }
    }

    this.logger.log(`Outbox Relay Worker stopped cleanly (workerId=${workerId})`);
  }

  private sleepInterruptible(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      const interval = setInterval(() => {
        if (this.stopped) {
          clearTimeout(timer);
          clearInterval(interval);
          resolve();
        }
      }, 25);
      timer.unref();
      interval.unref();
    });
  }
}

async function bootstrapWorker(): Promise<void> {
  const ctx = await NestFactory.createApplicationContext(OutboxRelayWorkerModule, {
    bufferLogs: true
  });
  const logger = ctx.get(Logger);
  ctx.useLogger(logger);
  ctx.enableShutdownHooks();

  const runner = new OutboxRelayWorkerRunner(
    ctx.get(OutboxRelayService),
    ctx.get(ValkeyService),
    ctx.get(EnvService),
    logger
  );

  const handleSignal = async (signal: string) => {
    logger.log(`Received ${signal}; shutting down Outbox Relay Worker gracefully...`);
    await runner.stop();
    await ctx.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void handleSignal('SIGINT'));
  process.on('SIGTERM', () => void handleSignal('SIGTERM'));

  runner.start();
}

const isEntrypoint =
  process.argv[1] &&
  (process.argv[1].endsWith('outbox-relay.worker.ts') ||
    process.argv[1].endsWith('outbox-relay.worker.js'));

if (isEntrypoint) {
  void bootstrapWorker();
}
