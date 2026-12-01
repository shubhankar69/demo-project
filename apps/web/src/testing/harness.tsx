import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

import { AppProviders } from '../App';
import { AppRoutes } from '../routes';

/** The user the stubbed identity service knows about. */
export const CUSTOMER = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'dana@example.com',
  name: 'Dana Customer',
  role: 'customer' as const,
};

/** A transaction the stubbed payment service knows about. */
export const TRANSACTION = {
  id: '33333333-3333-4333-8333-333333333333',
  userId: CUSTOMER.id,
  amountCents: 2599,
  currency: 'USD',
  status: 'SUCCEEDED' as const,
  cardBrand: 'visa',
  cardLast4: '4242',
  description: 'Monthly premium',
  gateway: 'mock-stripe',
  gatewayRef: 'pi_mock_0001',
  failureCode: null,
  failureMessage: null,
  createdAt: '2026-11-30T09:41:00.000Z',
  updatedAt: '2026-11-30T09:41:00.000Z',
};

const envelope = (data: unknown, partial = false) => ({
  data,
  meta: { requestId: 'a-request-id', durationMs: 5 },
  partial,
  services: partial ? { payment: { ok: false, error: { code: 'UPSTREAM_ERROR', message: 'Down.' } } } : {},
});

/** One answer the stub gives for a route. */
export interface StubRoute {
  status?: number;
  body?: unknown;
}

export interface StubRoutes {
  /**
   * The answer for `METHOD /path`, keyed the way the client calls it.
   *
   * A route may hold a list of answers. They are given in order, and the
   * last one repeats once the list is used up.
   */
  [route: string]: StubRoute | StubRoute[];
}

/** Every request the stub was asked to make. */
export interface RecordedCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/**
 * Stands in for the aggregator and the mock gateway.
 *
 * The client is exercised through the same `fetch` it uses in the browser,
 * so the tests see the real request headers and the real answer shapes.
 */
export function stubApi(routes: StubRoutes) {
  const calls: RecordedCall[] = [];
  const used = new Map<string, number>();

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';

    calls.push({
      url,
      method,
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: init?.body ? (JSON.parse(init.body as string) as unknown) : undefined,
    });

    // The path is taken after the origin and after the version prefix, so
    // the routes are written the way the contract writes them.
    const path = url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/api\/v1/, '');
    const key = `${method} ${path.split('?')[0]}`;

    const configured = routes[key];
    const answers = Array.isArray(configured) ? configured : configured ? [configured] : [];

    const index = used.get(key) ?? 0;
    used.set(key, index + 1);

    const route = answers.length === 0 ? undefined : answers[Math.min(index, answers.length - 1)];

    // A route that exists answers 200 unless it says otherwise. A route
    // that does not exist answers 404.
    const status = route ? (route.status ?? 200) : 404;
    const body = route?.body;

    const text = async () => (body === undefined ? '' : JSON.stringify(body));

    return {
      ok: status >= 200 && status < 300,
      status,
      text,
      json: async () => body,
    } as unknown as Response;
  });

  vi.stubGlobal('fetch', fetchMock);

  return calls;
}

/** The routes a signed-in journey needs. */
export function signedInRoutes(overrides: StubRoutes = {}): StubRoutes {
  return {
    'POST /auth/login': {
      body: envelope({
        accessToken: 'an-access-token',
        refreshToken: 'a-refresh-token',
        expiresIn: 900,
        user: CUSTOMER,
      }),
    },
    'GET /me': {
      body: envelope({
        user: CUSTOMER,
        summary: {
          totalTransactions: 1,
          succeededCount: 1,
          failedCount: 0,
          lastTransactionAt: TRANSACTION.createdAt,
        },
      }),
    },
    'GET /dashboard': {
      body: envelope({ user: CUSTOMER, recentTransactions: [TRANSACTION] }),
    },
    'GET /payments': {
      body: envelope({ items: [TRANSACTION], nextCursor: null }),
    },
    'POST /auth/refresh': {
      body: envelope({
        accessToken: 'an-access-token',
        refreshToken: 'a-refresh-token',
        expiresIn: 900,
      }),
    },
    ...overrides,
  };
}

/** Puts a refresh token in storage, so the session restores itself. */
export function storeSession(): void {
  window.localStorage.setItem('primerica-demo.refreshToken', 'a-refresh-token');
}

/** Renders the app at a route, with the session already restored. */
export function renderApp(route = '/dashboard') {
  return render(
    <AppProviders>
      <MemoryRouter initialEntries={[route]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProviders>,
  );
}

/** Renders a piece of the app on its own. */
export function renderWithProviders(ui: ReactElement) {
  return render(<AppProviders>{ui}</AppProviders>);
}
