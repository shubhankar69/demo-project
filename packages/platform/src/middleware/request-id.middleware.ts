import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/** The property the request id is stored under on the request object. */
export const REQUEST_ID = Symbol('requestId');

/**
 * Gives every request an id, so one call can be traced across the services.
 * An id supplied by the caller is kept, which lets the aggregator pass its own
 * id down the chain.
 */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request & { [REQUEST_ID]?: string }, res: Response, next: NextFunction): void {
    const incoming = req.headers['x-request-id'];
    const requestId =
      typeof incoming === 'string' && incoming.length > 0 && incoming.length <= 128
        ? incoming
        : randomUUID();

    req[REQUEST_ID] = requestId;
    res.setHeader('x-request-id', requestId);
    next();
  }
}
