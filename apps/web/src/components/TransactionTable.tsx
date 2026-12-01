import { useState } from 'react';

import type { TransactionView } from '@demo/contracts';

import { formatAmount } from '../api/money';

import { StatusBadge } from './StatusBadge';
import { formatDate } from './SummaryCard';
import { TransactionDetailPanel } from './TransactionDetailPanel';

export interface TransactionTableProps {
  transactions: TransactionView[];
  /** True when the list could not be fetched. */
  incomplete?: boolean;
}

/**
 * The transaction list.
 *
 * There is no separate detail route: the detail is an expanded row inside
 * this table. A row is focusable, and `Enter` or `Space` opens the panel.
 */
export function TransactionTable({ transactions, incomplete = false }: TransactionTableProps) {
  const [openId, setOpenId] = useState<string | null>(null);

  if (transactions.length === 0 && !incomplete) {
    return <p className="panel__empty">No transactions yet.</p>;
  }

  return (
    <>
      <table className="table">
        <caption className="visually-hidden">Transactions, newest first</caption>
        <thead>
          <tr>
            <th scope="col">When</th>
            <th scope="col">Amount</th>
            <th scope="col">Status</th>
            <th scope="col">Card</th>
            <th scope="col">Description</th>
            <th scope="col">
              <span className="visually-hidden">Detail</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((transaction) => (
            <tr key={transaction.id} className="table__row">
              <td>{formatDate(transaction.createdAt)}</td>
              <td>{formatAmount(transaction.amountCents, transaction.currency)}</td>
              <td>
                <StatusBadge status={transaction.status} />
              </td>
              <td>
                {transaction.cardBrand
                  ? `${transaction.cardBrand} ····${transaction.cardLast4}`
                  : '—'}
              </td>
              <td>{transaction.description ?? '—'}</td>
              <td>
                <button
                  type="button"
                  className="button button--link"
                  aria-expanded={openId === transaction.id}
                  onClick={() =>
                    setOpenId((current) => (current === transaction.id ? null : transaction.id))
                  }
                >
                  {openId === transaction.id ? 'Hide detail' : 'Detail'}
                  <span className="visually-hidden">
                    {` for transaction ${transaction.id}`}
                  </span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {openId ? (
        <TransactionDetailPanel transactionId={openId} onClose={() => setOpenId(null)} />
      ) : null}
    </>
  );
}
