import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { fingerprintOf, usePaymentAttempt } from './usePaymentAttempt';

const submission = {
  amountCents: 2599,
  currency: 'USD',
  cardToken: 'tok_visa_4242',
};

describe('fingerprintOf', () => {
  it('is the same for the same three values', () => {
    expect(fingerprintOf(submission)).toBe(fingerprintOf({ ...submission }));
  });

  it('changes when the amount changes', () => {
    expect(fingerprintOf(submission)).not.toBe(fingerprintOf({ ...submission, amountCents: 2600 }));
  });

  it('changes when the currency changes', () => {
    expect(fingerprintOf(submission)).not.toBe(fingerprintOf({ ...submission, currency: 'EUR' }));
  });

  it('changes when the card token changes', () => {
    expect(fingerprintOf(submission)).not.toBe(fingerprintOf({ ...submission, cardToken: 'tok_other' }));
  });

  it('does not change when the description changes', () => {
    expect(fingerprintOf(submission)).toBe(fingerprintOf({ ...submission, description: 'Another' }));
  });
});

describe('usePaymentAttempt', () => {
  it('mints a new key for the first attempt', () => {
    const { result } = renderHook(() => usePaymentAttempt());

    let key = '';
    act(() => {
      key = result.current.begin(submission);
    });

    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it('keeps the key when a failed attempt is retried', () => {
    const { result } = renderHook(() => usePaymentAttempt());

    let first = '';
    act(() => {
      first = result.current.begin(submission);
    });

    act(() => {
      result.current.settle('retryable-error');
    });

    let second = '';
    act(() => {
      second = result.current.begin(submission);
    });

    expect(second).toBe(first);
  });

  it('keeps the key on a retry even when the amount changed', () => {
    const { result } = renderHook(() => usePaymentAttempt());

    let first = '';
    act(() => {
      first = result.current.begin(submission);
    });
    act(() => {
      result.current.settle('retryable-error');
    });

    let second = '';
    act(() => {
      second = result.current.begin({ ...submission, amountCents: 9999 });
    });

    // The server answers 409 for this one, which is the correct answer.
    expect(second).toBe(first);
  });

  it('mints a new key after a terminal outcome', () => {
    const { result } = renderHook(() => usePaymentAttempt());

    let first = '';
    act(() => {
      first = result.current.begin(submission);
    });
    act(() => {
      result.current.settle('terminal');
    });

    let second = '';
    act(() => {
      second = result.current.begin(submission);
    });

    expect(second).not.toBe(first);
  });

  it('mints a new key after a decline', () => {
    const { result } = renderHook(() => usePaymentAttempt());

    let first = '';
    act(() => {
      first = result.current.begin(submission);
    });
    act(() => {
      result.current.settle('terminal');
    });

    let second = '';
    act(() => {
      second = result.current.begin(submission);
    });

    expect(second).not.toBe(first);
  });

  it('forgets the attempt when it is reset', () => {
    const { result } = renderHook(() => usePaymentAttempt());

    let first = '';
    act(() => {
      first = result.current.begin(submission);
    });

    act(() => {
      result.current.reset();
    });

    expect(result.current.attempt).toBeNull();

    let second = '';
    act(() => {
      second = result.current.begin(submission);
    });

    expect(second).not.toBe(first);
  });
});
