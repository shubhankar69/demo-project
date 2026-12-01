import { Injectable } from '@nestjs/common';

import { ApiException } from '@demo/platform';

import { ConfigService } from '../config/config.service';
import { GatewayHttpClient } from './gateway-http.client';
import { RawGatewayAnswer, toChargeResult } from './gateway-result.mapper';
import { GatewayChargeRequest, PaymentGateway } from './payment-gateway';

const STRIPE_API = 'https://api.stripe.com';

/**
 * Charges cards through the real Stripe API.
 *
 * This is the production implementation behind the same interface as the
 * mock. It is selected with `GATEWAY_MODE=stripe` and a `STRIPE_SECRET_KEY`.
 *
 * It has not been run against the live API in this demo — the demo never
 * leaves mock mode — so it is written to the published PaymentIntents shape
 * and should be exercised against a Stripe test key before it is trusted.
 *
 * It shares the bounded call with the mock, so the timeout, the retry and
 * the circuit breaker behave the same way in both modes.
 */
@Injectable()
export class StripeGateway implements PaymentGateway {
  constructor(
    private readonly config: ConfigService,
    private readonly http: GatewayHttpClient,
  ) {}

  async charge(request: GatewayChargeRequest) {
    const secretKey = this.config.get('stripeSecretKey');
    if (!secretKey) {
      throw ApiException.internal('STRIPE_SECRET_KEY is not set, so Stripe cannot be used.');
    }

    const body = new URLSearchParams({
      amount: String(request.amountCents),
      currency: request.currency.toLowerCase(),
      payment_method: request.cardToken,
      confirm: 'true',
    });

    const answer = await this.http.post<RawGatewayAnswer>(
      `${STRIPE_API}/v1/payment_intents`,
      body,
      {
        authorization: `Bearer ${secretKey}`,
        'content-type': 'application/x-www-form-urlencoded',
        'idempotency-key': request.idempotencyKey,
      },
    );

    return toChargeResult(answer, {
      amountCents: request.amountCents,
      currency: request.currency,
    });
  }
}
