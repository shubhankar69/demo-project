import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';

import { SessionProvider } from './auth/session';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppRoutes } from './routes';

/**
 * The providers every screen sits inside.
 *
 * The query client is created per mount, so a test gets a cache of its own
 * and one screen cannot read another's data.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // The demo has a handful of users. One retry is enough to ride
            // out a blip without making a genuine failure feel slow.
            retry: 1,
            refetchOnWindowFocus: true,
          },
        },
      }),
  );

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

/** The whole app. */
export function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProviders>
  );
}
