import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { ErrorCode } from '@demo/contracts';
import { ApiException } from '@demo/platform';

import { ConfigService } from '../config/config.service';
import { RateLimiter } from './rate-limiter';

/** Which limit applies to a route. */
export type RateLimitScope = 'auth' | 'default';

export const RATE_LIMIT_METADATA = 'rateLimitScope';

/**
 * Marks a route as rate limited.
 *
 * The limit itself comes from the configuration, so it can be changed
 * without touching the routes.
 */
export const RateLimit = (scope: RateLimitScope) => SetMetadata(RATE_LIMIT_METADATA, scope);

/**
 * Refuses a caller that has gone past the limit for the route.
 *
 * The count is per client address and held in this process only. It is a
 * coarse limit, sized for the demo.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimiter,
    private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const scope = this.reflector.get<RateLimitScope | undefined>(
      RATE_LIMIT_METADATA,
      context.getHandler(),
    );

    if (!scope || !this.config.get('rateLimitEnabled')) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const limit =
      scope === 'auth' ? this.config.get('authRateLimitMax') : this.config.get('rateLimitMax');

    const outcome = this.limiter.hit(
      this.keyOf(request, scope),
      limit,
      this.config.get('rateLimitWindowMs'),
    );

    if (!outcome.allowed) {
      throw new ApiException(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCode.RATE_LIMITED,
        'Too many requests. Try again in a moment.',
        { retryAfterMs: outcome.retryAfterMs },
      );
    }

    return true;
  }

  /** The address the limit is counted against. */
  private keyOf(request: Request, scope: RateLimitScope): string {
    return `${request.ip ?? 'unknown'}|${scope}`;
  }
}
