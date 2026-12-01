import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';

import { configureApp } from '@demo/platform';

import { AppModule } from './app.module';
import { ConfigService } from './config/config.service';

// Configuration is read from the environment. A .env file beside the service
// is loaded for local development; in a container the environment is already
// set and .env is absent.
dotenv.config({ path: process.env.ENV_FILE ?? '.env' });

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: false });

  // The error envelope and the validation rules are the same in every
  // service, so they are configured in one place.
  configureApp(app);

  const config = app.get(ConfigService);

  // The browser is the only client that calls the aggregator directly, and
  // it is on a different origin to the API.
  app.enableCors({
    origin: config.get('corsOrigins'),
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
  });

  const port = config.get('port');
  await app.listen(port, '0.0.0.0');

  // eslint-disable-next-line no-console
  console.log(`[aggregator-service] listening on http://localhost:${port}`);
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('[aggregator-service] failed to start', error);
  process.exit(1);
});
