import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { Observable, map } from 'rxjs';

import { AggregateEnvelope } from '@demo/contracts';
import { REQUEST_ID } from '@demo/platform';

import { Aggregate } from './aggregate';

/**
 * Puts the aggregate envelope around every successful response.
 *
 * The internal services return plain payloads. The aggregator is the only
 * service that wraps a response, so the client has exactly one shape to
 * handle. A handler that returns something that is not an `Aggregate` — the
 * health check, the `204` from logout — is passed through untouched.
 */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const startedAt = Date.now();
    const request = context.switchToHttp().getRequest<Request & { [REQUEST_ID]?: string }>();

    return next.handle().pipe(
      map((result) => {
        if (!(result instanceof Aggregate)) {
          return result;
        }

        const body: AggregateEnvelope<unknown> = {
          data: result.data,
          meta: {
            requestId: request[REQUEST_ID] ?? 'unknown',
            durationMs: Date.now() - startedAt,
          },
          partial: result.partial,
          services: result.services,
        };

        return body;
      }),
    );
  }
}
