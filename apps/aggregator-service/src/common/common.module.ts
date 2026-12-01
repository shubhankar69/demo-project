import { Module } from '@nestjs/common';

import { AccessPolicy } from './access-policy';
import { RateLimitGuard } from './rate-limit.guard';
import { RateLimiter } from './rate-limiter';

@Module({
  providers: [AccessPolicy, RateLimiter, RateLimitGuard],
  exports: [AccessPolicy, RateLimiter, RateLimitGuard],
})
export class CommonModule {}
