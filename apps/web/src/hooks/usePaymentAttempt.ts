import { useCallback, useRef, useState } from 'react';

/** What one payment attempt is. */
export interface PaymentSubmission {
  amountCents: number;
  currency: string;
  cardToken: string;
  description?: string;
}

/**
 * The fingerprint of an attempt.
 *
 * It covers the three fields that decide what is being paid and with what:
 * the amount, the currency and the card token. The description is left out
 * on purpose — it may change between attempts without the payment being a
 * different one.
 */
export function fingerprintOf(submission: PaymentSubmission): string {
  return `${submission.amountCents}:${submission.currency}:${submission.cardToken}`;
}

export type AttemptOutcome = 'submitting' | 'retryable-error' | 'terminal';

export interface Attempt {
  /** The one-time key. It belongs to this attempt and to nothing else. */
  key: string;
  fingerprint: string;
  outcome: AttemptOutcome;
}

/**
 * The one-time key for the attempt in progress.
 *
 * The server can make a repeated *key* safe; it cannot make a repeated
 * *intent* safe if the client invents a new key each time. The rules the
 * client follows are:
 *
 * | Situation | Key |
 * |---|---|
 * | The first submit of an attempt | A new one |
 * | A failure worth retrying, pressed again | The same one |
 * | The form edited after a failure | The same one. If the amount or the card changed, the fingerprint changed and the server answers `409`, which is the correct answer |
 * | A success or a decline | A new one. A decline is a terminal outcome, and the server replays a stored failure under the same key |
 */
export function usePaymentAttempt() {
  const [attempt, setAttempt] = useState<Attempt | null>(null);

  // The ref holds the current attempt, so the callbacks below always read the
  // latest one without being rebuilt.
  const attemptRef = useRef<Attempt | null>(null);

  /** Starts an attempt and returns the key to send with it. */
  const begin = useCallback((submission: PaymentSubmission): string => {
    const fingerprint = fingerprintOf(submission);
    const current = attemptRef.current;

    const key =
      current && current.outcome === 'retryable-error'
        ? current.key
        : crypto.randomUUID();

    const next: Attempt = { key, fingerprint, outcome: 'submitting' };
    attemptRef.current = next;
    setAttempt(next);

    return key;
  }, []);

  /** Records how an attempt ended. */
  const settle = useCallback((outcome: Exclude<AttemptOutcome, 'submitting'>) => {
    const current = attemptRef.current;
    if (!current) return;

    const next: Attempt = { ...current, outcome };
    attemptRef.current = next;
    setAttempt(next);
  }, []);

  /** Forgets the attempt. The next submit starts a new one. */
  const reset = useCallback(() => {
    attemptRef.current = null;
    setAttempt(null);
  }, []);

  return { attempt, begin, settle, reset };
}
