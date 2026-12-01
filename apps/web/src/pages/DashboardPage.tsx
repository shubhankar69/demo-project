import { useQuery } from '@tanstack/react-query';

import type { DashboardResponse, MeResponse } from '@demo/contracts';

import { useSession } from '../auth/session';

import { ErrorMessage } from '../components/ErrorMessage';
import { RecentTransactionsList } from '../components/RecentTransactionsList';
import { Spinner } from '../components/Spinner';
import { SummaryCard } from '../components/SummaryCard';

/**
 * The dashboard.
 *
 * It shows who is signed in, the account summary and the recent activity.
 * Both calls may come back partial, and the page says so on the panel that
 * is affected. The page never goes blank because one of them failed.
 */
export function DashboardPage() {
  const { client, user } = useSession();

  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => client.requestEnvelope<MeResponse>('/me'),
  });

  const dashboard = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => client.requestEnvelope<DashboardResponse>('/dashboard'),
  });

  const loading = me.isLoading || dashboard.isLoading;

  return (
    <div className="page">
      <h1 className="page__heading">
        {user ? `Hello, ${user.name}` : 'Dashboard'}
      </h1>

      {loading ? <Spinner label="Loading the dashboard" large /> : null}

      {me.isError ? (
        <ErrorMessage>{me.error instanceof Error ? me.error.message : 'The dashboard failed to load.'}</ErrorMessage>
      ) : null}

      {me.data ? (
        <SummaryCard summary={me.data.data.summary} incomplete={me.data.partial} />
      ) : null}

      {dashboard.isError ? (
        <ErrorMessage>
          {dashboard.error instanceof Error
            ? dashboard.error.message
            : 'The recent transactions failed to load.'}
        </ErrorMessage>
      ) : null}

      {dashboard.data ? (
        <RecentTransactionsList
          transactions={dashboard.data.data.recentTransactions}
          incomplete={dashboard.data.partial}
        />
      ) : null}
    </div>
  );
}
