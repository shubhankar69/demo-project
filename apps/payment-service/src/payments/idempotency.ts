import { createHash } from 'node:crypto';

/**
 * The fingerprint of a payment request.
 *
 * It covers the fields that decide what is being paid and with what: the
 * amount, the currency and the card token. The same key with the same
 * fingerprint is the same payment and may be replayed. The same key with a
 * different fingerprint is a different payment and is refused.
 *
 * Fields that may legitimately change between attempts — the description, for
 * example — are deliberately left out.
 */
export function fingerprintOf(input: {
  amountCents: number;
  currency: string;
  cardToken: string;
}): string {
  return createHash('sha256')
    .update(`${input.amountCents}:${input.currency}:${input.cardToken}`)
    .digest('hex');
}
