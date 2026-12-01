import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';

import type { TransactionEventView, TransactionView } from '@demo/contracts';

import { formatAmount } from '../api/money';
import { useSession } from '../auth/session';
import { useFocusTrap } from '../hooks/useFocusTrap';

import { ErrorMessage } from './ErrorMessage';
import { Spinner } from './Spinner';
import { StatusBadge } from './StatusBadge';
import { formatDate } from './SummaryCard';

export interface TransactionDetailPanelProps {
  transactionId: string;
  onClose(): void;
}

/**
 * One transaction and its trail.
 *
 * The panel is opened from a row in the history table. It keeps the focus
 * while it is open, closes on `Escape`, and returns the focus to the row
 * that opened it.
 */
export function TransactionDetailPanel({ transactionId, onClose }: TransactionDetailPanelProps) {
  const { client } = useSession();
  const panelRef = useRef<HTMLDivElement>(null);

  useFocusTrap(panelRef, onClose);

  const query = useQuery({
    queryKey: ['payment', transactionId],
    queryFn: () =>
      client.request<{ transaction: TransactionView; events: TransactionEventView[] }>(
        `/payments/${transactionId}`,
      ),
    staleTime: 10_000,
  });

  return (
    <div
      className="panel panel--detail"
      role="dialog"
      aria-modal="false"
      aria-labelledby="detail-heading"
      tabIndex={-1}
      ref={panelRef}
    >
      <div className="panel__header">
        <h3 id="detail-heading" className="panel__heading">
          Transaction detail
        </h3>
        <button type="button" className="button button--secondary" onClick={onClose}>
          Close
        </button>
      </div>

      {query.isLoading ? <Spinner label="Loading the transaction" large /> : null}

      {query.isError ? (
        <ErrorMessage requestId={query.error instanceof Error ? undefined : undefined}>
          {query.error instanceof Error ? query.error.message : 'The transaction could not be loaded.'}
        </ErrorMessage>
      ) : null}

      {query.data ? (
        <>
          <dl className="banner__details">
            <div>
              <dt>Amount</dt>
              <dd>{formatAmount(query.data.transaction.amountCents, query.data.transaction.currency)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusBadge status={query.data.transaction.status} />
              </dd>
            </div>
            <div>
              <dt>Card</dt>
              <dd>
                {query.data.transaction.cardBrand
                  ? `${query.data.transaction.cardBrand} ····${query.data.transaction.cardLast4}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Description</dt>
              <dd>{query.data.transaction.description ?? '—'}</dd>
            </div>
            <div>
              <dt>Gateway</dt>
              <dd>
                {query.data.transaction.gateway}
                {query.data.transaction.gatewayRef ? ` · ${query.data.transaction.gatewayRef}` : ''}
              </dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDate(query.data.transaction.createdAt)}</dd>
            </div>
            {query.data.transaction.failureCode ? (
              <div>
                <dt>Failure</dt>
                <dd>
                  {query.data.transaction.failureCode}
                  {query.data.transaction.failureMessage
                    ? ` — ${query.data.transaction.failureMessage}`
                    : ''}
                </dd>
              </div>
            ) : null}
          </dl>

          <h4 className="panel__subheading">Event trail</h4>

          <ol className="trail">
            {query.data.events.map((event) => (
              <li key={event.id} className="trail__item">
                <span className="trail__type">{event.type}</span>
                <span className="trail__date">{formatDate(event.createdAt)}</span>
                {Object.keys(event.payload ?? {}).length > 0 ? (
                  <code className="trail__payload">{JSON.stringify(event.payload)}</code>
                ) : null}
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}
