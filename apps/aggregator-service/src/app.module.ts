import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';

import { RequestIdMiddleware } from '@demo/platform';

import { AccountModule } from './account/account.module';
import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';
import { ConfigModule } from './config/config.module';
import { HealthController } from './health/health.controller';
import { IdentityModule } from './identity/identity.module';
import { PaymentsModule } from './payments/payments.module';
import { TokensModule } from './tokens/tokens.module';
import { UpstreamModule } from './upstream/upstream.module';

/**
 * The aggregator holds no database and no session store. Every request
 * carries its own credentials, so the service can be restarted at any moment
 * without logging anyone out.
 */
@Module({
  imports: [
    ConfigModule,
    CommonModule,
    TokensModule,
    UpstreamModule,
    IdentityModule,
    PaymentsModule,
    AuthModule,
    AccountModule,
  ],
  controllers: [HealthController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
