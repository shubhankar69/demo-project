#!/usr/bin/env node
/**
 * Exercises every endpoint of the aggregator and prints the result.
 *
 *   node scripts/smoke.mjs [baseUrl]
 *
 * Needs the identity service, the payment service, the mock gateway and the
 * aggregator all running. Exits non-zero if anything does not behave as
 * documented.
 */
const BASE = (
  process.argv[2] ?? process.env.AGGREGATOR_BASE_URL ?? 'http://localhost:3000'
).replace(/\/$/, '');

const GATEWAY = (process.env.GATEWAY_BASE_URL ?? 'http://localhost:3003').replace(/\/$/, '');

const results = [];

function record(name, passed, detail) {
  results.push({ name, passed, detail });
  console.log(`${(passed ? 'PASS' : 'FAIL').padEnd(5)} ${name}${detail ? `  ${detail}` : ''}`);
}

async function call(base, method, path, { body, token, key } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (key) headers['idempotency-key'] = key;

  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  return { status: response.status, body: parsed };
}

async function main() {
  console.log(`\nAggregator service smoke test — ${BASE}\n`);

  // 1. health
  const health = await call(BASE, 'GET', '/health');
  record(
    'GET /health returns ok',
    health.status === 200 && health.body?.status === 'ok',
    `status ${health.status}`,
  );

  // 2. signing in through the public API
  const login = await call(BASE, 'POST', '/api/v1/auth/login', {
    body: { email: 'dana@example.com', password: 'Password123!' },
  });
  if (login.status !== 200) {
    record('the aggregator signs a customer in', false, `status ${login.status}`);
    console.error('\nIs the identity service running?');
    process.exit(1);
  }

  const { accessToken, refreshToken } = login.body.data;
  record(
    'the aggregator signs a customer in',
    !!accessToken && !!refreshToken,
    login.body.data.user?.email,
  );

  record(
    'the answer carries the aggregate envelope',
    !!login.body.meta?.requestId &&
      typeof login.body.meta?.durationMs === 'number' &&
      login.body.partial === false &&
      login.body.services?.identity?.ok === true,
    `requestId ${login.body.meta?.requestId}`,
  );

  // 3. the aggregated read
  const me = await call(BASE, 'GET', '/api/v1/me', { token: accessToken });
  record(
    'GET /api/v1/me returns the user and the summary',
    me.status === 200 &&
      me.body?.data?.user?.email === 'dana@example.com' &&
      typeof me.body?.data?.summary?.totalTransactions === 'number',
    `${me.body?.data?.summary?.totalTransactions ?? 0} transactions`,
  );

  // 4. the dashboard
  const dashboard = await call(BASE, 'GET', '/api/v1/dashboard', { token: accessToken });
  record(
    'GET /api/v1/dashboard returns the recent transactions',
    dashboard.status === 200 && Array.isArray(dashboard.body?.data?.recentTransactions),
    `${dashboard.body?.data?.recentTransactions?.length ?? 0} transactions`,
  );

  // 5. a card token from the gateway
  const tokenised = await call(GATEWAY, 'POST', '/v1/tokens', {
    body: { cardNumber: '4242424242424242' },
  });
  const cardToken = tokenised.body?.id;
  record('the gateway issued a card token', !!cardToken, cardToken);

  // 6. charging the card through the public API
  // The public edge requires a UUID for the one-time key.
  const key = crypto.randomUUID();
  const payment = await call(BASE, 'POST', '/api/v1/payments', {
    body: { amountCents: 2599, currency: 'USD', cardToken, description: 'Smoke test' },
    token: accessToken,
    key,
  });
  record(
    'POST /api/v1/payments charges the card',
    payment.status === 200 &&
      payment.body?.data?.transaction?.status === 'SUCCEEDED' &&
      payment.body?.data?.replayed === false,
    `status ${payment.status}`,
  );

  // 7. the same key replays
  const replay = await call(BASE, 'POST', '/api/v1/payments', {
    body: { amountCents: 2599, currency: 'USD', cardToken, description: 'Smoke test' },
    token: accessToken,
    key,
  });
  record(
    'the same key replays instead of charging again',
    replay.status === 200 &&
      replay.body?.data?.replayed === true &&
      replay.body?.data?.transaction?.id === payment.body?.data?.transaction?.id,
    `status ${replay.status}`,
  );

  // 8. the same key with a different amount is refused
  const reused = await call(BASE, 'POST', '/api/v1/payments', {
    body: { amountCents: 9999, currency: 'USD', cardToken },
    token: accessToken,
    key,
  });
  record(
    'the same key with a different amount is refused',
    reused.status === 409 && reused.body?.error?.code === 'IDEMPOTENCY_KEY_REUSED',
    `status ${reused.status}`,
  );

  // 9. a declined card
  const declined = await call(GATEWAY, 'POST', '/v1/tokens', {
    body: { cardNumber: '4000000000000002' },
  });
  const decline = await call(BASE, 'POST', '/api/v1/payments', {
    body: { amountCents: 1000, currency: 'USD', cardToken: declined.body?.id },
    token: accessToken,
    key: crypto.randomUUID(),
  });
  record(
    'a declined card answers 402',
    decline.status === 402 && decline.body?.error?.code === 'PAYMENT_DECLINED',
    `status ${decline.status}`,
  );

  // 10. no one-time key
  const noKey = await call(BASE, 'POST', '/api/v1/payments', {
    body: { amountCents: 1000, currency: 'USD', cardToken },
    token: accessToken,
  });
  record(
    'a request with no one-time key is refused',
    noKey.status === 400,
    `status ${noKey.status}`,
  );

  // 11. no token
  const noToken = await call(BASE, 'GET', '/api/v1/me');
  record(
    'a request with no token is refused',
    noToken.status === 401 && noToken.body?.error?.code === 'UNAUTHENTICATED',
    `status ${noToken.status}`,
  );

  // 12. a customer reading another account
  const otherAccount = await call(BASE, 'GET', '/api/v1/payments?userId=22222222-2222-4222-8222-222222222222', {
    token: accessToken,
  });
  record(
    'a customer reading another account is refused',
    otherAccount.status === 403 && otherAccount.body?.error?.code === 'FORBIDDEN',
    `status ${otherAccount.status}`,
  );

  // 13. the history
  const history = await call(BASE, 'GET', '/api/v1/payments?limit=10', { token: accessToken });
  record(
    'GET /api/v1/payments lists the history',
    history.status === 200 && Array.isArray(history.body?.data?.items),
    `${history.body?.data?.items?.length ?? 0} transactions`,
  );

  // 14. one transaction and its trail
  const detail = await call(BASE, 'GET', `/api/v1/payments/${payment.body.data.transaction.id}`, {
    token: accessToken,
  });
  record(
    'GET /api/v1/payments/:id returns the trail',
    detail.status === 200 && detail.body?.data?.events?.length >= 2,
    `${detail.body?.data?.events?.length ?? 0} events`,
  );

  // 15. refreshing the session
  const refresh = await call(BASE, 'POST', '/api/v1/auth/refresh', {
    body: { refreshToken },
  });
  record(
    'the refresh token buys a new access token',
    refresh.status === 200 && !!refresh.body?.data?.accessToken,
    `status ${refresh.status}`,
  );

  // 16. signing out
  const logout = await call(BASE, 'POST', '/api/v1/auth/logout', {
    body: { refreshToken: refresh.body?.data?.refreshToken },
  });
  record('POST /api/v1/auth/logout answers 204', logout.status === 204, `status ${logout.status}`);

  const failed = results.filter((r) => !r.passed);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.\n`);

  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('\nSmoke test could not run:', error.message);
  console.error(`Is the aggregator running on ${BASE}?`);
  process.exit(1);
});
