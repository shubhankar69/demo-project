import { Module } from '@nestjs/common';

import { UpstreamModule } from '../upstream/upstream.module';

import { IdentityClient } from './identity.client';

@Module({
  imports: [UpstreamModule],
  providers: [IdentityClient],
  exports: [IdentityClient],
})
export class IdentityModule {}
