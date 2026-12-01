#!/usr/bin/env node
/**
 * Exercises every endpoint of the identity service and prints the result.
 *
 *   node scripts/smoke.mjs [baseUrl]
 *
 * Exits non-zero if anything does not behave as documented, so it can be used
 * as a check after a change or as part of the demo.
 */
const BASE = (process.argv[2] ?? process.env.IDENTITY_BASE_URL ?? 'http://localhost:3001').replace(
  /\/$/,
  '',
);

const results = [];

function record(name, passed, detail) {
  results.push({ name, passed, detail });
  const mark = passed ? 'PASS' : 'FAIL';
  console.log(`${mark.padEnd(5)} ${name}${detail ? `  ${detail}` : ''}`);
}

async function call(method, path, { body, token, key } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (key) headers['idempotency-key'] = key;

  const response = await fetch(`${BASE}${path}`, {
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
  console.log(`\nIdentity service smoke test — ${BASE}\n`);

  // 1. health
  const health = await call('GET', '/health');
  record('GET /health returns ok', health.status === 200 && health.body?.status === 'ok', `status ${health.status}`);

  // 2. login
  const login = await call('POST', '/internal/v1/auth/token', {
    body: { email: 'dana@example.com', password: 'Password123!' },
  });
  record(
    'POST /internal/v1/auth/token issues a token',
    login.status === 200 && !!login.body?.accessToken && !!login.body?.refreshToken,
    `status ${login.status}`,
  );
  if (login.status !== 200) {
    console.error('\nCannot continue without a token.');
    process.exit(1);
  }

  const { accessToken, refreshToken, expiresIn, user } = login.body;

  // 3. the claims in the token
  const claims = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString('utf8'));
  record(
    'the token carries sub, role, iat, exp and jti',
    claims.sub === user.id &&
      claims.role === user.role &&
      typeof claims.iat === 'number' &&
      claims.exp > claims.iat &&
      typeof claims.jti === 'string',
    `exp - iat = ${claims.exp - claims.iat}s`,
  );

  // 4. verify
  const verify = await call('POST', '/internal/v1/auth/verify', { token: accessToken });
  record(
    'POST /internal/v1/auth/verify returns the identity',
    verify.status === 200 && verify.body?.userId === user.id && verify.body?.role === user.role,
    `status ${verify.status}`,
  );

  // 5. the customer profile
  const profile = await call('GET', `/internal/v1/users/${user.id}`, { token: accessToken });
  record(
    'GET /internal/v1/users/:id returns the profile',
    profile.status === 200 && profile.body?.email === user.email && profile.body?.status === 'active',
    `status ${profile.status}`,
  );

  // 6. refresh rotates
  const refreshed = await call('POST', '/internal/v1/auth/refresh', { body: { refreshToken } });
  record(
    'POST /internal/v1/auth/refresh rotates the refresh token',
    refreshed.status === 200 && refreshed.body?.refreshToken !== refreshToken,
    `status ${refreshed.status}`,
  );

  // 7. the old refresh token no longer works
  const replay = await call('POST', '/internal/v1/auth/refresh', { body: { refreshToken } });
  record(
    'the rotated refresh token is refused',
    replay.status === 401 && replay.body?.error?.code === 'UNAUTHENTICATED',
    `status ${replay.status}`,
  );

  // 8. logout
  const logout = await call('POST', '/internal/v1/auth/logout', {
    body: { refreshToken: refreshed.body.refreshToken },
  });
  record('POST /internal/v1/auth/logout returns 204', logout.status === 204, `status ${logout.status}`);

  // 9. wrong password
  const wrong = await call('POST', '/internal/v1/auth/token', {
    body: { email: 'dana@example.com', password: 'wrong' },
  });
  record(
    'a wrong password is refused with 401',
    wrong.status === 401 && wrong.body?.error?.code === 'UNAUTHENTICATED',
    `status ${wrong.status}`,
  );

  // 10. no token
  const noToken = await call('POST', '/internal/v1/auth/verify');
  record(
    'a request with no token is refused with 401',
    noToken.status === 401 && !!noToken.body?.requestId,
    `status ${noToken.status}`,
  );

  // 11. the error envelope
  const envelope = wrong.body?.error;
  record(
    'the error envelope carries a code, a message and a request id',
    !!envelope?.code && !!envelope?.message && !!wrong.body?.requestId,
    `code ${envelope?.code}`,
  );

  const failed = results.filter((r) => !r.passed);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.\n`);

  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('\nSmoke test could not run:', error.message);
  console.error(`Is the identity service running on ${BASE}?`);
  process.exit(1);
});
