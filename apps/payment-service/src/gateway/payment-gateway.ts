/**
 * The gateway the payment service charges cards through.
 *
 * Two implementations sit behind this interface: the mock used by the demo,
 * and the real Stripe one. The payment service does not know which it has —
 * swapping between them is a configuration change, not a code change.
 */
export interface GatewayChargeRequest {
  /** The one-time key, forwarded so the gateway can dedupe as well. */
  idempotencyKey: string;
  amountCents: number;
  currency: string;
  /** An opaque token the gateway issued. Never a card number. */
  cardToken: string;
}

export interface GatewayChargeResult {
  /** The gateway's own id for the charge, e.g. `pi_mock_0001`. */
  reference: string;
  status: 'succeeded' | 'failed';
  amountCents: number;
  currency: string;
  cardBrand: string;
  cardLast4: string;
  failureCode?: string;
  failureMessage?: string;
}

export interface PaymentGateway {
  charge(request: GatewayChargeRequest): Promise<GatewayChargeResult>;
}

/** The token used to pick the implementation at runtime. */
export const PAYMENT_GATEWAY = 'PAYMENT_GATEWAY';
