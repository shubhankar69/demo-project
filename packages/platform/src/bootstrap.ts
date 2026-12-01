import { INestApplication, ValidationPipe } from '@nestjs/common';

import { ApiExceptionFilter } from './filters/api-exception.filter';

/**
 * The parts of starting a service that are the same in every service.
 *
 * One place decides how requests are validated and how errors are turned into
 * the response envelope, so every service behaves the same way at the edge.
 */
export function configureApp(app: INestApplication): void {
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
}
