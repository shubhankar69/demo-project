import { useMemo, useRef, useState } from 'react';

import type { CreatePaymentResult } from '@demo/contracts';

import { ApiError } from '../api/api-error';
import { passesLuhn, tokeniseCard } from '../api/card-tokenize';
import { parseAmount } from '../api/money';
import { useSession } from '../auth/session';
import { usePaymentAttempt } from '../hooks/usePaymentAttempt';

import { AmountField } from './AmountField';
import { CardField } from './CardField';
import { CurrencySelect } from './CurrencySelect';
import { ErrorMessage } from './ErrorMessage';
import { PaymentResultBanner } from './PaymentResultBanner';
import type { PaymentOutcome } from './PaymentResultBanner';
import { Spinner } from './Spinner';
import { TextField } from './TextField';

interface FieldErrors {
  amount?: string;
  card?: string;
  description?: string;
  form?: string;
}

/**
 * The payment form.
 *
 * The one-time key is minted here, when a valid form is submitted, and it
 * belongs to this attempt until the attempt reaches a terminal outcome. A
 * retry after a failure reuses it; a new payment mints a new one.
 */
export function PaymentForm() {
  const { client } = useSession();

  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [cardNumber, setCardNumber] = useState('');
  const [description, setDescription] = useState('');

  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<PaymentOutcome | null>(null);

  // The card token for the card number that is currently in the form. It is
  // kept across attempts, because the token is part of the fingerprint: a
  // retry with the same card must carry the same token, or the server would
  // see a different payment.
  const [cardToken, setCardToken] = useState<{ number: string; token: string } | null>(null);

  const summaryRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);

  const { attempt, begin, settle, reset } = usePaymentAttempt();

  const parsedAmount = useMemo(() => parseAmount(amount), [amount]);

  const validate = (): { amountCents: number; cardToken: string } | null => {
    const next: FieldErrors = {};

    if (parsedAmount.cents === null) {
      next.amount = 'Enter an amount greater than zero.';
    }

    if (!passesLuhn(cardNumber)) {
      next.card = 'Enter a valid card number.';
    }

    if (description.length > 280) {
      next.description = 'Keep the description to 280 characters or fewer.';
    }

    setErrors(next);

    if (Object.keys(next).length > 0) {
      // The summary takes the focus, so a keyboard user is taken to the
      // problem instead of hunting for it.
      window.setTimeout(() => summaryRef.current?.focus(), 0);
      return null;
    }

    return { amountCents: parsedAmount.cents as number, cardToken: '' };
  };

  const submit = async () => {
    const valid = validate();
    if (!valid) return;

    setSubmitting(true);
    setOutcome(null);

    try {
      // The card is exchanged for a token once per card number. The token is
      // part of the fingerprint, so it has to survive a retry.
      let token = cardToken?.number === cardNumber ? cardToken.token : null;

      if (!token) {
        const issued = await tokeniseCard(cardNumber);
        token = issued.id;
        setCardToken({ number: cardNumber, token });
      }

      const submission = {
        amountCents: valid.amountCents,
        currency,
        cardToken: token,
        description: description.trim() || undefined,
      };

      // The key is minted here, once per attempt.
      const key = begin(submission);

      const result = await client.request<CreatePaymentResult>('/payments', {
        method: 'POST',
        body: submission,
        idempotencyKey: key,
      });

      settle('terminal');
      setOutcome({ kind: 'succeeded', transaction: result.transaction, replayed: result.replayed });
      window.setTimeout(() => bannerRef.current?.focus(), 0);
    } catch (error) {
      if (error instanceof ApiError && error.status === 402) {
        // A decline is a completed attempt, not a failure to retry with the
        // same key. The next attempt is a new one.
        settle('terminal');
        setOutcome({
          kind: 'declined',
          details: {
            message: error.message,
            failureCode: error.details?.failureCode as string | undefined,
            cardBrand: error.details?.cardBrand as string | undefined,
            cardLast4: error.details?.cardLast4 as string | undefined,
            transactionId: error.details?.transactionId as string | undefined,
            requestId: error.requestId,
          },
        });
        window.setTimeout(() => bannerRef.current?.focus(), 0);
        return;
      }

      if (error instanceof ApiError && error.isRetryable) {
        // The key is kept, so a retry cannot charge twice.
        settle('retryable-error');
      } else if (error instanceof ApiError && error.status === 409) {
        // The key was used for a different payment. A new attempt needs a
        // new key.
        settle('terminal');
      }

      setErrors({
        form:
          error instanceof ApiError
            ? error.message
            : 'Something went wrong. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const startAnother = () => {
    reset();
    setOutcome(null);
    setErrors({});
  };

  const canSubmit = !submitting && attempt?.outcome !== 'submitting';

  return (
    <div className="payment">
      {errors.form ? (
        <div
          className="panel panel--error"
          role="alert"
          tabIndex={-1}
          ref={summaryRef}
        >
          <ErrorMessage requestId={undefined}>{errors.form}</ErrorMessage>
        </div>
      ) : null}

      {outcome ? <PaymentResultBanner outcome={outcome} bannerRef={bannerRef} /> : null}

      <form
        className="panel"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        noValidate
      >
        <h2 className="panel__heading">Take a payment</h2>

        <div className="form__grid">
          <AmountField
            value={amount}
            onChange={setAmount}
            parsed={parsedAmount}
            disabled={submitting}
          />

          <CurrencySelect
            value={currency}
            onChange={setCurrency}
            disabled={submitting}
            error={errors.form ? undefined : undefined}
          />

          <CardField
            value={cardNumber}
            onChange={setCardNumber}
            error={errors.card}
            disabled={submitting}
          />

          <TextField
            label="Description"
            value={description}
            onChange={setDescription}
            autoComplete="off"
            disabled={submitting}
            error={errors.description}
            hint="Optional. Up to 280 characters."
          />
        </div>

        <div className="form__actions">
          <button type="submit" className="button" disabled={!canSubmit} aria-busy={submitting}>
            {submitting ? <Spinner label="Charging the card" /> : 'Pay'}
          </button>

          {outcome ? (
            <button type="button" className="button button--secondary" onClick={startAnother}>
              Start another payment
            </button>
          ) : null}

          {attempt?.outcome === 'retryable-error' ? (
            <button type="submit" className="button button--secondary" disabled={submitting}>
              Try again
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
