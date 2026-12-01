#!/usr/bin/env node
/**
 * Exercises every endpoint of the payment service and prints the result.
 *
 *   node scripts/smoke.mjs [baseUrl]
 *
 * Needs the identity service (for a token), the mock gateway (to charge a
 * card) and the payment service all running. Exits non-zero if anything does
 * not behave as documented.
 */
const BASE = (
  process.argv[2] ?? process.env.PAYMENT_BASE_URL ?? 'http://localhost:3002'
).replace(/\/$/, '');

const IDENTITY = (
  process.env.IDENTITY_BASE_URL ?? 'http://localhost:3001'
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
  console.log(`\nPayment service smoke test — ${BASE}\n`);

  // 1. health
  const health = await call(BASE, 'GET', '/health');
  record(
    'GET /health returns ok',
    health.status === 200 && health.body?.status === 'ok',
    `status ${health.status}`,
  );

  // 2. a customer token from the identity service
  const login = await call(IDENTITY, 'POST', '/internal/v1/auth/token', {
    body: { email: 'dana@example.com', password: 'Password123!' },
  });
  if (login.status !== 200) {
    record('the identity service issued a token', false, `status ${login.status}`);
    console.error('\nIs the identity service running?');
    process.exit(1);
  }
  const { accessToken, user } = login.body;
  record('the identity service issued a token', true, user.email);

  // 3. a card token from the gateway
  const tokenised = await call(GATEWAY, 'POST', '/v1/tokens', {
    body: { cardNumber: '4242424242424242' },
  });
  const cardToken = tokenised.body?.id;
  record('the gateway issued a card token', !!cardToken, cardToken);

  // 4. charge the card
  const key = `smoke-${Date.now()}`;
  const payment = await call(BASE, 'POST', '/internal/v1/payments', {
    body: {
      amountCents: 2599,
      currency: 'USD',
      cardToken,
      description: 'Smoke test',
    },
    token: accessToken,
    key,
  });
  record(
    'POST /internal/v1/payments charges the card',
    payment.status === 200 &&
      payment.body?.transaction?.status === 'SUCCEEDED' &&
      payment.body?.replayed === false,
    `status ${payment.status}`,
  );

  // 5. the same key replays
  const replay = await call(BASE, 'POST', '/internal/v1/payments', {
    body: { amountCents: 2599, currency: 'USD', cardToken, description: 'Smoke test' },
    token: accessToken,
    key,
  });
  record(
    'the same key replays instead of charging again',
    replay.status === 200 &&
      replay.body?.replayed === true &&
      replay.body?.transaction?.id === payment.body?.transaction?.id,
    `status ${replay.status}`,
  );

  // 6. the same key with a different amount is refused
  const reused = await call(BASE, 'POST', '/internal/v1/payments', {
    body: { amountCents: 9999, currency: 'USD', cardToken },
    token: accessToken,
    key,
  });
  record(
    'the same key with a different amount is refused',
    reused.status === 409 && reused.body?.error?.code === 'IDEMPOTENCY_KEY_REUSED',
    `status ${reused.status}`,
  );

  // 7. a declined card
  const declined = await call(GATEWAY, 'POST', '/v1/tokens', {
    body: { cardNumber: '4000000000000002' },
  });
  const decline = await call(BASE, 'POST', '/internal/v1/payments', {
    body: { amountCents: 1000, currency: 'USD', cardToken: declined.body?.id },
    token: accessToken,
    key: `smoke-decline-${Date.now()}`,
  });
  record(
    'a declined card answers 402',
    decline.status === 402 && decline.body?.error?.code === 'PAYMENT_DECLINED',
    `status ${decline.status}`,
  );

  // 8. no one-time key
  const noKey = await call(BASE, 'POST', '/internal/v1/payments', {
    body: { amountCents: 1000, currency: 'USD', cardToken },
    token: accessToken,
  });
  record(
    'a request with no one-time key is refused',
    noKey.status === 400,
    `status ${noKey.status}`,
  );

  // 9. no token
  const noToken = await call(BASE, 'POST', '/internal/v1/payments', {
    body: { amountCents: 1000, currency: 'USD', cardToken },
    key: 'smoke-no-token',
  });
  record(
    'a request with no token is refused',
    noToken.status === 401,
    `status ${noToken.status}`,
  );

  // 10. the history
  const history = await call(BASE, 'GET', `/internal/v1/payments?userId=${user.id}`, {
    token: accessToken,
  });
  record(
    'GET /internal/v1/payments lists the history',
    history.status === 200 && Array.isArray(history.body?.items),
    `${history.body?.items?.length ?? 0} transactions`,
  );

  // 11. one transaction and its trail
  const detail = await call(BASE, 'GET', `/internal/v1/payments/${payment.body.transaction.id}`, {
    token: accessToken,
  });
  record(
    'GET /internal/v1/payments/:id returns the trail',
    detail.status === 200 && detail.body?.events?.length >= 2,
    `${detail.body?.events?.length ?? 0} events`,
  );

  const failed = results.filter((r) => !r.passed);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.\n`);

  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('\nSmoke test could not run:', error.message);
  console.error(`Is the payment service running on ${BASE}?`);
  process.exit(1);
});
