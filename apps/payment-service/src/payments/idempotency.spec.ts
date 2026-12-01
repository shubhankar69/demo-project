import { fingerprintOf } from './idempotency';

describe('fingerprintOf', () => {
  const payment = { amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_4242' };

  it('is a 64-character hex digest', () => {
    expect(fingerprintOf(payment)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is stable for the same payment', () => {
    expect(fingerprintOf(payment)).toBe(fingerprintOf({ ...payment }));
  });

  it('changes when the amount changes', () => {
    expect(fingerprintOf(payment)).not.toBe(fingerprintOf({ ...payment, amountCents: 2600 }));
  });

  it('changes when the currency changes', () => {
    expect(fingerprintOf(payment)).not.toBe(fingerprintOf({ ...payment, currency: 'EUR' }));
  });

  it('changes when the card changes', () => {
    expect(fingerprintOf(payment)).not.toBe(
      fingerprintOf({ ...payment, cardToken: 'tok_mc_4444' }),
    );
  });

  it('does not change when only the description differs', () => {
    // The description is not part of the fingerprint — it is carried in the
    // payment_started event instead.
    const withDescription = { ...payment, description: 'A different note' };
    expect(fingerprintOf(withDescription as never)).toBe(fingerprintOf(payment));
  });

  it('does not confuse the boundaries between the parts', () => {
    // "1:23" and "12:3" must not produce the same digest.
    expect(fingerprintOf({ amountCents: 1, currency: '2', cardToken: '3' })).not.toBe(
      fingerprintOf({ amountCents: 12, currency: '3', cardToken: '4' }),
    );
  });
});
