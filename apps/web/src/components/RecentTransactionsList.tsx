import type { TransactionView } from '@demo/contracts';

import { formatAmount } from '../api/money';

import { StatusBadge } from './StatusBadge';
import { formatDate } from './SummaryCard';

export interface RecentTransactionsListProps {
  transactions: TransactionView[];
  /** True when the list could not be fetched. */
  incomplete?: boolean;
}

/** The most recent transactions, newest first. */
export function RecentTransactionsList({
  transactions,
  incomplete = false,
}: RecentTransactionsListProps) {
  return (
    <section className="panel" aria-labelledby="recent-heading">
      <h2 id="recent-heading" className="panel__heading">
        Recent activity
      </h2>

      {incomplete ? (
        <p className="panel__note" role="status">
          The recent transactions could not be fetched. The rest of the page is up to date.
        </p>
      ) : null}

      {transactions.length === 0 && !incomplete ? (
        <p className="panel__empty">No transactions yet.</p>
      ) : (
        <ul className="recent-list">
          {transactions.map((transaction) => (
            <li key={transaction.id} className="recent-list__item">
              <span className="recent-list__amount">
                {formatAmount(transaction.amountCents, transaction.currency)}
              </span>
              <StatusBadge status={transaction.status} />
              <span className="recent-list__date">{formatDate(transaction.createdAt)}</span>
              <span className="recent-list__reference">
                {transaction.cardBrand ? `${transaction.cardBrand} ····${transaction.cardLast4}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
