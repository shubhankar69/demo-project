import { GatewayChargeResult } from './payment-gateway';

/**
 * The shape a gateway answers with, before it is normalised.
 *
 * The mock and the real Stripe API both answer with roughly these fields,
 * and both are normalised into the same result below.
 */
export interface RawGatewayAnswer {
  id: string;
  status: string;
  amount?: number;
  currency?: string;
  last4?: string;
  brand?: string;
  failureCode?: string;
}

/** What to fall back on when the gateway leaves something out. */
export interface ChargeDefaults {
  amountCents: number;
  currency: string;
  brand?: string;
  last4?: string;
}

/**
 * Normalises a gateway's answer into the shape the service works with.
 *
 * Both gateway implementations go through here, so a decline looks the same
 * whichever gateway produced it.
 */
export function toChargeResult(
  answer: RawGatewayAnswer,
  defaults: ChargeDefaults,
): GatewayChargeResult {
  const result: GatewayChargeResult = {
    reference: answer.id,
    status: answer.status === 'succeeded' ? 'succeeded' : 'failed',
    amountCents: answer.amount ?? defaults.amountCents,
    currency: (answer.currency ?? defaults.currency).toUpperCase(),
    cardBrand: answer.brand ?? defaults.brand ?? 'unknown',
    cardLast4: answer.last4 ?? defaults.last4 ?? '0000',
  };

  if (result.status === 'failed') {
    result.failureCode = answer.failureCode ?? 'card_declined';
    result.failureMessage = 'The card was declined.';
  }

  return result;
}
