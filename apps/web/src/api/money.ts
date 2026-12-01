/**
 * The money rules on the client.
 *
 * Amounts are integer minor units everywhere in the platform. `125.50` in the
 * form is `12550` on the wire. No floating point is used anywhere.
 */

/** The currencies the demo supports. */
export const CURRENCIES = ['USD', 'EUR', 'GBP'] as const;

export type Currency = (typeof CURRENCIES)[number];

export interface AmountParse {
  /** The amount in minor units, or null when the text is not an amount. */
  cents: number | null;
  /** Why it is not an amount, when it is not one. */
  error: 'empty' | 'not-a-number' | 'not-positive' | 'too-many-decimals' | 'too-large' | null;
}

/** The largest amount the platform accepts, in minor units. */
const MAX_CENTS = 100_000_000;

/**
 * Reads an amount from the form.
 *
 * At most two decimal places, because a currency has two. The value is
 * parsed as a string and split, never as a float, so `0.1 + 0.2` is not a
 * concern.
 */
export function parseAmount(text: string): AmountParse {
  const trimmed = text.trim();

  if (trimmed.length === 0) {
    return { cents: null, error: 'empty' };
  }

  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return { cents: null, error: 'not-a-number' };
  }

  const [whole, fraction = ''] = trimmed.split('.');

  if (fraction.length > 2) {
    return { cents: null, error: 'too-many-decimals' };
  }

  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));

  if (cents <= 0) {
    return { cents: null, error: 'not-positive' };
  }

  if (cents > MAX_CENTS) {
    return { cents: null, error: 'too-large' };
  }

  return { cents, error: null };
}

/** The message for each way an amount can be wrong. */
export const AMOUNT_MESSAGES: Record<NonNullable<AmountParse['error']>, string> = {
  empty: 'Enter an amount.',
  'not-a-number': 'Enter an amount greater than zero.',
  'not-positive': 'Enter an amount greater than zero.',
  'too-many-decimals': 'Use at most two decimal places.',
  'too-large': 'That amount is too large.',
};

/** The amount as it is shown, in major units. */
export function formatAmount(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(cents / 100);
}
