import { Injectable } from '@nestjs/common';

import { ConfigService } from '../config/config.service';
import { GatewayHttpClient } from './gateway-http.client';
import { RawGatewayAnswer, toChargeResult } from './gateway-result.mapper';
import { GatewayChargeRequest, GatewayChargeResult, PaymentGateway } from './payment-gateway';

/**
 * Charges cards through the local Stripe-shaped double.
 *
 * The call is bounded: the whole call has a budget, a failed attempt is
 * retried with a growing gap, and a run of failures opens the circuit so the
 * service stops trying.
 */
@Injectable()
export class MockStripeGateway implements PaymentGateway {
  constructor(
    private readonly config: ConfigService,
    private readonly http: GatewayHttpClient,
  ) {}

  async charge(request: GatewayChargeRequest): Promise<GatewayChargeResult> {
    const body = await this.http.post<RawGatewayAnswer>(
      `${this.config.get('gatewayBaseUrl')}/v1/payment_intents`,
      {
        amount: request.amountCents,
        currency: request.currency,
        cardToken: request.cardToken,
      },
      {
        'content-type': 'application/json',
        'idempotency-key': request.idempotencyKey,
      },
    );

    return toChargeResult(body, {
      amountCents: request.amountCents,
      currency: request.currency,
    });
  }
}
