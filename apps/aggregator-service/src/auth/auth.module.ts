import { Module } from '@nestjs/common';

import { CommonModule } from '../common/common.module';
import { IdentityModule } from '../identity/identity.module';

import { AuthController } from './auth.controller';

@Module({
  imports: [CommonModule, IdentityModule],
  controllers: [AuthController],
})
export class AuthModule {}
