import { Module } from '@nestjs/common';

import { CommonModule } from '../common/common.module';
import { IdentityModule } from '../identity/identity.module';
import { TokensModule } from '../tokens/tokens.module';
import { UpstreamModule } from '../upstream/upstream.module';

import { PaymentsClient } from './payments.client';
import { PaymentsController } from './payments.controller';

@Module({
  imports: [CommonModule, IdentityModule, TokensModule, UpstreamModule],
  controllers: [PaymentsController],
  providers: [PaymentsClient],
  exports: [PaymentsClient],
})
export class PaymentsModule {}
