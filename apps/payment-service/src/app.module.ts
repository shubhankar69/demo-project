import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';

import { RequestIdMiddleware } from '@demo/platform';

import { ConfigModule } from './config/config.module';
import { PrismaModule } from './database/prisma.module';
import { GatewayModule } from './gateway/gateway.module';
import { HealthController } from './health/health.controller';
import { PaymentsModule } from './payments/payments.module';

@Module({
  imports: [ConfigModule, PrismaModule, GatewayModule, PaymentsModule],
  controllers: [HealthController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
