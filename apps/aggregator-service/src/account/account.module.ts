import { Module } from '@nestjs/common';

import { CommonModule } from '../common/common.module';
import { IdentityModule } from '../identity/identity.module';
import { PaymentsModule } from '../payments/payments.module';
import { TokensModule } from '../tokens/tokens.module';

import { AccountController } from './account.controller';

@Module({
  imports: [CommonModule, IdentityModule, PaymentsModule, TokensModule],
  controllers: [AccountController],
})
export class AccountModule {}
