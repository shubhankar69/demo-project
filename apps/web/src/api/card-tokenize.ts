/**
 * The card rule.
 *
 * A raw card number never enters the platform. The browser exchanges it for
 * an opaque token through the mock gateway, and only that token is sent to
 * `POST /api/v1/payments` as `cardToken`.
 *
 * This is the one call the web app makes that does not go to the aggregator.
 * In a real deployment the same step is performed by the card network's
 * client-side SDK, and the raw number never reaches the platform at all.
 */

/**
 * The base URL of the mock gateway.
 *
 * It is empty by default, so the tokenisation call goes to the same origin
 * as the app and the Vite server proxies it through to the gateway. That
 * means there is no second origin to allow and no CORS to get wrong,
 * whichever port the app is served on — `:5173` for the dev server, `:4173`
 * for the preview server, or anything else.
 *
 * Set `VITE_GATEWAY_BASE_URL` to an absolute URL for a static deployment
 * that does not proxy `/v1`. The gateway has to allow the app's origin then.
 */
export const GATEWAY_BASE_URL = import.meta.env.VITE_GATEWAY_BASE_URL ?? '';

export interface CardToken {
  /** The opaque token. This is what is sent to the aggregator. */
  id: string;
  brand: string;
  last4: string;
}

/**
 * The Luhn check.
 *
 * The card number is validated before it is sent anywhere, so an obviously
 * wrong number is caught in the browser rather than at the gateway.
 */
export function passesLuhn(cardNumber: string): boolean {
  const digits = cardNumber.replace(/[\s-]/g, '');

  if (!/^\d{12,19}$/.test(digits)) return false;

  let sum = 0;
  let double = false;

  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);

    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }

    sum += digit;
    double = !double;
  }

  return sum % 10 === 0;
}

/** Exchanges a card number for an opaque token. */
export async function tokeniseCard(cardNumber: string): Promise<CardToken> {
  const response = await fetch(`${GATEWAY_BASE_URL}/v1/tokens`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cardNumber: cardNumber.replace(/[\s-]/g, '') }),
  });

  if (!response.ok) {
    throw new Error('That card number was not accepted.');
  }

  const body = (await response.json()) as CardToken;

  if (!body?.id) {
    throw new Error('The gateway did not issue a card token.');
  }

  return body;
}
