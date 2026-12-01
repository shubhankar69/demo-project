import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import type { TransactionPage } from '@demo/contracts';

import { useSession } from '../auth/session';

import { CursorPagination } from '../components/CursorPagination';
import { ErrorMessage } from '../components/ErrorMessage';
import { Spinner } from '../components/Spinner';
import { TransactionTable } from '../components/TransactionTable';

const PAGE_SIZE = 20;

/**
 * The transaction history.
 *
 * The list is cursor-paginated. The cursor is opaque and comes from the
 * server; the client only ever moves back and forth.
 */
export function PaymentHistoryPage() {
  const { client } = useSession();

  // The stack of cursors, so "Previous" can go back.
  const [cursors, setCursors] = useState<string[]>([]);
  const [page, setPage] = useState(0);

  const cursor = page > 0 ? cursors[page - 1] : undefined;

  const query = useQuery({
    queryKey: ['payments', cursor ?? 'first'],
    queryFn: () =>
      client.requestEnvelope<TransactionPage>(`/payments?limit=${PAGE_SIZE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`),
  });

  const onNext = () => {
    const next = query.data?.data.nextCursor;
    if (!next) return;

    setCursors((current) => {
      const updated = current.slice(0, page);
      updated.push(next);
      return updated;
    });
    setPage((current) => current + 1);
  };

  const onPrevious = () => {
    setPage((current) => Math.max(0, current - 1));
  };

  return (
    <div className="page">
      <h1 className="page__heading">Payment history</h1>

      {query.isLoading ? <Spinner label="Loading the history" large /> : null}

      {query.isError ? (
        <ErrorMessage>
          {query.error instanceof Error
            ? query.error.message
            : 'The history could not be loaded.'}
        </ErrorMessage>
      ) : null}

      {query.data ? (
        <section className="panel" aria-labelledby="history-heading">
          <h2 id="history-heading" className="panel__heading">
            Transactions
          </h2>

          <TransactionTable
            transactions={query.data.data.items}
            incomplete={query.data.partial}
          />

          <CursorPagination
            nextCursor={query.data.data.nextCursor}
            isFetching={query.isFetching}
            onNext={onNext}
            onPrevious={onPrevious}
            page={page + 1}
          />
        </section>
      ) : null}
    </div>
  );
}
