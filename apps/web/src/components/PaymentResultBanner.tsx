import type { TransactionView } from '@demo/contracts';

import { formatAmount } from '../api/money';

import { StatusBadge } from './StatusBadge';
import { formatDate } from './SummaryCard';

/** What the aggregator says about a declined card. */
export interface DeclineDetails {
  message: string;
  failureCode?: string;
  cardBrand?: string;
  cardLast4?: string;
  transactionId?: string;
  requestId?: string;
  /** True when the stored outcome was replayed rather than a fresh attempt. */
  replayed?: boolean;
}

export type PaymentOutcome =
  | { kind: 'succeeded'; transaction: TransactionView; replayed: boolean }
  | { kind: 'declined'; details: DeclineDetails };

export interface PaymentResultBannerProps {
  outcome: PaymentOutcome;
  /** Moves focus to the banner, so the result is read out. */
  bannerRef?: React.RefObject<HTMLDivElement>;
}

/**
 * The outcome of a payment attempt.
 *
 * A replay is not an error. The banner says so in an informational style,
 * because the original result is being shown rather than a new charge.
 */
export function PaymentResultBanner({ outcome, bannerRef }: PaymentResultBannerProps) {
  if (outcome.kind === 'declined') {
    return <DeclinedBanner details={outcome.details} bannerRef={bannerRef} />;
  }

  const { transaction, replayed } = outcome;
  const pending = transaction.status === 'PENDING';

  return (
    <div
      className={`banner banner--${pending || replayed ? 'info' : 'success'}`}
      role="status"
      aria-live="polite"
      ref={bannerRef}
      tabIndex={-1}
    >
      <p className="banner__headline">
        {pending
          ? 'Payment is still being processed'
          : replayed
            ? 'Payment already submitted'
            : 'Payment succeeded'}
      </p>

      {pending ? (
        <p className="banner__note">
          The charge is in flight. It will show as succeeded or declined in the history in a
          moment.
        </p>
      ) : replayed ? (
        <p className="banner__note">
          This payment was already submitted. We are showing the original result rather than
          charging again.
        </p>
      ) : null}

      <dl className="banner__details">
        <div>
          <dt>Amount</dt>
          <dd>{formatAmount(transaction.amountCents, transaction.currency)}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>
            <StatusBadge status={transaction.status} />
          </dd>
        </div>
        <div>
          <dt>Card</dt>
          <dd>
            {transaction.cardBrand ? `${transaction.cardBrand} ····${transaction.cardLast4}` : '—'}
          </dd>
        </div>
        <div>
          <dt>When</dt>
          <dd>{formatDate(transaction.createdAt)}</dd>
        </div>
        <div>
          <dt>Transaction</dt>
          <dd className="banner__id">{transaction.id}</dd>
        </div>
      </dl>
    </div>
  );
}

/** The outcome of a declined card. */
function DeclinedBanner({
  details,
  bannerRef,
}: {
  details: DeclineDetails;
  bannerRef?: React.RefObject<HTMLDivElement>;
}) {
  return (
    <div className="banner banner--error" role="status" aria-live="polite" ref={bannerRef} tabIndex={-1}>
      <p className="banner__headline">Payment declined</p>

      {details.replayed ? (
        <p className="banner__note">
          This is the outcome of the earlier attempt with the same payment key.
        </p>
      ) : null}

      <p className="banner__note">{details.message}</p>

      <dl className="banner__details">
        {details.cardBrand ? (
          <div>
            <dt>Card</dt>
            <dd>
              {details.cardBrand}
              {details.cardLast4 ? ` ····${details.cardLast4}` : ''}
            </dd>
          </div>
        ) : null}

        {details.failureCode ? (
          <div>
            <dt>Reason</dt>
            <dd>{details.failureCode}</dd>
          </div>
        ) : null}

        {details.transactionId ? (
          <div>
            <dt>Transaction</dt>
            <dd className="banner__id">{details.transactionId}</dd>
          </div>
        ) : null}
      </dl>

      <p className="banner__note">Start a new payment to try another card.</p>
    </div>
  );
}
