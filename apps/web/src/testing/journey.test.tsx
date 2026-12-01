import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CUSTOMER, TRANSACTION, renderApp, signedInRoutes, storeSession, stubApi } from './harness';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('the sign-in journey', () => {
  it('signs in and lands on the dashboard', async () => {
    const calls = stubApi(signedInRoutes());
    const user = userEvent.setup();

    renderApp('/login');

    await user.type(screen.getByLabelText(/email/i), 'dana@example.com');
    await user.type(screen.getByLabelText(/password/i), 'Password123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/hello, dana/i)).toBeInTheDocument();

    const login = calls.find((call) => call.url.includes('/auth/login'));
    expect(login?.body).toEqual({ email: 'dana@example.com', password: 'Password123!' });
  });

  it('says the password is wrong without saying which half was wrong', async () => {
    stubApi({
      'POST /auth/login': {
        status: 401,
        body: {
          error: { code: 'UNAUTHENTICATED', message: 'The email or password is incorrect.' },
          requestId: 'a-request-id',
        },
      },
    });

    const user = userEvent.setup();
    renderApp('/login');

    await user.type(screen.getByLabelText(/email/i), 'dana@example.com');
    await user.type(screen.getByLabelText(/password/i), 'wrong');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/email or password is incorrect/i)).toBeInTheDocument();
  });

  it('sends a signed-in visitor away from the sign-in screen', async () => {
    stubApi(signedInRoutes());
    storeSession();

    renderApp('/login');

    expect(await screen.findByText(/hello, dana/i)).toBeInTheDocument();
  });
});

describe('the dashboard', () => {
  it('shows the summary and the recent transactions', async () => {
    stubApi(signedInRoutes());
    storeSession();

    renderApp('/dashboard');

    expect(await screen.findByText(/account summary/i)).toBeInTheDocument();
    expect(await screen.findByText(/recent activity/i)).toBeInTheDocument();
    expect(await screen.findByText('$25.99')).toBeInTheDocument();
  });

  it('says one panel is incomplete when the aggregator answers partially', async () => {
    stubApi(
      signedInRoutes({
        'GET /dashboard': {
          body: {
            data: { user: CUSTOMER, recentTransactions: [] },
            meta: { requestId: 'a-request-id', durationMs: 5 },
            partial: true,
            services: {
              payment: { ok: false, error: { code: 'UPSTREAM_ERROR', message: 'Down.' } },
            },
          },
        },
      }),
    );

    storeSession();
    renderApp('/dashboard');

    expect(
      await screen.findByText(/recent transactions could not be fetched/i),
    ).toBeInTheDocument();
  });
});

describe('taking a payment', () => {
  const paymentRoutes = {
    'POST /v1/tokens': {
      body: { id: 'tok_visa_4242', brand: 'visa', last4: '4242' },
    },
    'POST /payments': {
      body: {
        data: { transaction: TRANSACTION, replayed: false },
        meta: { requestId: 'a-request-id', durationMs: 5 },
        partial: false,
        services: { identity: { ok: true }, payment: { ok: true } },
      },
    },
  };

  it('charges the card and shows the result', async () => {
    const calls = stubApi(signedInRoutes(paymentRoutes));
    storeSession();

    const user = userEvent.setup();
    renderApp('/payments/new');

    await user.type(await screen.findByLabelText(/amount/i), '25.99');
    await user.type(screen.getByLabelText(/card number/i), '4242424242424242');
    await user.click(screen.getByRole('button', { name: /^pay$/i }));

    expect(await screen.findByText(/payment succeeded/i)).toBeInTheDocument();

    const charge = calls.find((call) => call.url.includes('/payments') && call.method === 'POST');
    expect(charge?.headers['idempotency-key']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(charge?.body).toMatchObject({
      amountCents: 2599,
      currency: 'USD',
      cardToken: 'tok_visa_4242',
    });
  });

  it('refuses a card number that fails the check and never calls the network', async () => {
    const calls = stubApi(signedInRoutes(paymentRoutes));
    storeSession();

    const user = userEvent.setup();
    renderApp('/payments/new');

    await user.type(await screen.findByLabelText(/amount/i), '25.99');
    await user.type(screen.getByLabelText(/card number/i), '1234');
    await user.click(screen.getByRole('button', { name: /^pay$/i }));

    expect(await screen.findByText(/valid card number/i)).toBeInTheDocument();
    expect(calls.some((call) => call.url.includes('/payments') && call.method === 'POST')).toBe(false);
  });

  it('refuses an amount that is not one', async () => {
    const calls = stubApi(signedInRoutes(paymentRoutes));
    storeSession();

    const user = userEvent.setup();
    renderApp('/payments/new');

    await user.type(await screen.findByLabelText(/amount/i), '25.999');
    await user.type(screen.getByLabelText(/card number/i), '4242424242424242');
    await user.click(screen.getByRole('button', { name: /^pay$/i }));

    expect(await screen.findByText(/two decimal places/i)).toBeInTheDocument();
    expect(calls.some((call) => call.url.includes('/payments') && call.method === 'POST')).toBe(false);
  });

  it('shows the decline when the card is refused', async () => {
    stubApi(
      signedInRoutes({
        ...paymentRoutes,
        'POST /payments': {
          status: 402,
          body: {
            error: {
              code: 'PAYMENT_DECLINED',
              message: 'The card was declined.',
              details: { failureCode: 'card_declined', cardBrand: 'visa', cardLast4: '0002' },
            },
            requestId: 'a-request-id',
          },
        },
      }),
    );

    storeSession();

    const user = userEvent.setup();
    renderApp('/payments/new');

    await user.type(await screen.findByLabelText(/amount/i), '25.99');
    await user.type(screen.getByLabelText(/card number/i), '4000000000000002');
    await user.click(screen.getByRole('button', { name: /^pay$/i }));

    expect(await screen.findByText(/payment declined/i)).toBeInTheDocument();
    expect(await screen.findByText(/card was declined/i)).toBeInTheDocument();
  });

  it('reuses the one-time key when a failed attempt is retried', async () => {
    const calls = stubApi(
      signedInRoutes({
        ...paymentRoutes,
        // The first attempt fails. The second one succeeds.
        'POST /payments': [
          {
            status: 502,
            body: {
              error: {
                code: 'UPSTREAM_ERROR',
                message: 'The payment provider could not be reached.',
              },
            },
          },
          paymentRoutes['POST /payments'],
        ],
      }),
    );

    storeSession();

    const user = userEvent.setup();
    renderApp('/payments/new');

    await user.type(await screen.findByLabelText(/amount/i), '25.99');
    await user.type(screen.getByLabelText(/card number/i), '4242424242424242');
    await user.click(screen.getByRole('button', { name: /^pay$/i }));

    expect(await screen.findByText(/could not be reached/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /try again/i }));

    expect(await screen.findByText(/payment succeeded/i)).toBeInTheDocument();

    const keys = calls
      .filter((call) => call.url.includes('/payments') && call.method === 'POST')
      .map((call) => call.headers['idempotency-key']);

    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('mints a new one-time key for a new payment', async () => {
    const calls = stubApi(signedInRoutes(paymentRoutes));

    storeSession();

    const user = userEvent.setup();
    renderApp('/payments/new');

    await user.type(await screen.findByLabelText(/amount/i), '25.99');
    await user.type(screen.getByLabelText(/card number/i), '4242424242424242');
    await user.click(screen.getByRole('button', { name: /^pay$/i }));

    expect(await screen.findByText(/payment succeeded/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /start another payment/i }));

    // The form keeps what was typed, so the amount is cleared and typed again.
    await user.clear(screen.getByLabelText(/amount/i));
    await user.type(screen.getByLabelText(/amount/i), '10.00');
    await user.click(screen.getByRole('button', { name: /^pay$/i }));

    await waitFor(() => {
      const keys = calls
        .filter((call) => call.url.includes('/payments') && call.method === 'POST')
        .map((call) => call.headers['idempotency-key']);

      expect(keys).toHaveLength(2);
      expect(keys[0]).not.toBe(keys[1]);
    });
  });
});

describe('the transaction history', () => {
  it('lists the transactions', async () => {
    stubApi(signedInRoutes());
    storeSession();

    renderApp('/payments');

    expect(await screen.findByText(/transactions, newest first/i)).toBeInTheDocument();
    expect(await screen.findByText('Monthly premium')).toBeInTheDocument();
  });

  it('opens the detail panel for a transaction', async () => {
    stubApi(
      signedInRoutes({
        'GET /payments/33333333-3333-4333-8333-333333333333': {
          body: {
            data: {
              transaction: TRANSACTION,
              events: [
                {
                  id: 'e1',
                  transactionId: TRANSACTION.id,
                  type: 'payment_started',
                  payload: {},
                  createdAt: '2026-11-30T09:41:00.000Z',
                },
              ],
            },
            meta: { requestId: 'a-request-id', durationMs: 5 },
            partial: false,
            services: {},
          },
        },
      }),
    );

    storeSession();

    const user = userEvent.setup();
    renderApp('/payments');

    await user.click(await screen.findByRole('button', { name: /detail/i }));

    expect(await screen.findByText(/transaction detail/i)).toBeInTheDocument();
    expect(await screen.findByText('payment_started')).toBeInTheDocument();
  });
});

describe('the route guard', () => {
  it('sends a visitor with no session to the sign-in screen', async () => {
    stubApi(signedInRoutes());

    renderApp('/dashboard');

    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
  });

  it('waits for the session restore to settle before it decides', async () => {
    stubApi(signedInRoutes());
    storeSession();

    renderApp('/dashboard');

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /^sign in$/i })).not.toBeInTheDocument();
    });
  });
});
