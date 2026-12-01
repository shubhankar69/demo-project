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

  const port = app.get(ConfigService).get('port');
  await app.listen(port, '0.0.0.0');

  // eslint-disable-next-line no-console
  console.log(`[identity-service] listening on http://localhost:${port}`);
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('[identity-service] failed to start', error);
  process.exit(1);
});
