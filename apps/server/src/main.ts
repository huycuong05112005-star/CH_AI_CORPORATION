import 'reflect-metadata';
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter, type NestNodeApplication } from '@nestjs/platform-node';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './bootstrap/app.module.js';
import { EnvService } from './bootstrap/env.service.js';

export async function createServerApp(): Promise<NestNodeApplication> {
  const app = await NestFactory.create<NestNodeApplication>(AppModule, new NodeAdapter(), {
    bufferLogs: true
  });

  const envService = app.get(EnvService);
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();

  app.use(helmet());
  app.use(cookieParser());

  app.enableCors({
    origin: envService.env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    credentials: true
  });

  app.setGlobalPrefix('api');
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1'
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle(envService.env.APP_NAME)
    .setDescription('CH AI CORPORATION — Enterprise API v1')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  return app;
}

async function bootstrap(): Promise<void> {
  const app = await createServerApp();
  const envService = app.get(EnvService);
  await app.listen(envService.env.PORT, envService.env.HOST);
  const logger = app.get(Logger);
  logger.log(
    `Server listening on http://${envService.env.HOST}:${envService.env.PORT}/api/v1`,
    'Bootstrap'
  );
}

const isEntrypoint =
  process.argv[1] &&
  (process.argv[1].endsWith('main.ts') || process.argv[1].endsWith('main.js'));

if (isEntrypoint) {
  void bootstrap();
}
