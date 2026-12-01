import type { PaymentSummary } from '@demo/contracts';

export interface SummaryCardProps {
  summary: PaymentSummary;
  /** True when the summary could not be fetched. */
  incomplete?: boolean;
}

/** The account summary: the counters over the caller's transactions. */
export function SummaryCard({ summary, incomplete = false }: SummaryCardProps) {
  return (
    <section className="panel" aria-labelledby="summary-heading">
      <h2 id="summary-heading" className="panel__heading">
        Account summary
      </h2>

      {incomplete ? (
        <p className="panel__note" role="status">
          These counters could not be fetched. The rest of the page is up to date.
        </p>
      ) : null}

      <dl className="summary">
        <div className="summary__item">
          <dt>Transactions</dt>
          <dd>{summary.totalTransactions}</dd>
        </div>
        <div className="summary__item">
          <dt>Succeeded</dt>
          <dd>{summary.succeededCount}</dd>
        </div>
        <div className="summary__item">
          <dt>Declined</dt>
          <dd>{summary.failedCount}</dd>
        </div>
        <div className="summary__item">
          <dt>Last transaction</dt>
          <dd>{summary.lastTransactionAt ? formatDate(summary.lastTransactionAt) : 'None yet'}</dd>
        </div>
      </dl>
    </section>
  );
}

/** A timestamp, in the reader's own time zone. */
export function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
