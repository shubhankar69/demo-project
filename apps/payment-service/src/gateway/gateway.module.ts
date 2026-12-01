import { Module } from '@nestjs/common';

import { ConfigService } from '../config/config.service';
import { GatewayHttpClient } from './gateway-http.client';
import { MockStripeGateway } from './mock-stripe.gateway';
import { PAYMENT_GATEWAY } from './payment-gateway';
import { StripeGateway } from './stripe.gateway';

/**
 * Chooses the gateway implementation from `GATEWAY_MODE`. The rest of the
 * service only ever sees the `PaymentGateway` interface.
 */
@Module({
  providers: [
    GatewayHttpClient,
    MockStripeGateway,
    StripeGateway,
    {
      provide: PAYMENT_GATEWAY,
      inject: [ConfigService, MockStripeGateway, StripeGateway],
      useFactory: (
        config: ConfigService,
        mock: MockStripeGateway,
        stripe: StripeGateway,
      ) => (config.get('gatewayMode') === 'stripe' ? stripe : mock),
    },
  ],
  exports: [PAYMENT_GATEWAY],
})
export class GatewayModule {}
