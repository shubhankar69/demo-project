# 09 — Testing strategy

How the platform is tested, what each layer is for, and what is deliberately left untested.

Related documents: [Idempotency](06-idempotency.md) defines the behaviour the idempotency tests assert. [Frontend](07-frontend.md) defines the client behaviour the end-to-end tests drive. [API contracts](03-api-contracts.md) and [Data model](04-data-model.md) define what the tests assert against, and [Local development](08-local-development.md) covers bringing up the dependencies.

---

## 1. Three layers

| Layer | What it is for | What it is not for |
|---|---|---|
| Unit | Proving a pure rule in isolation: how a fingerprint is computed, which claims a token carries, which state transitions are legal, which decision the idempotency key produces. Fast, deterministic, no I/O. | Proving that the database rejects a duplicate row, or that the browser sends the right headers. A unit test with a mocked repository proves only that the mock behaves as written. |
| Integration | Proving that real components work together against real dependencies: the payment service against a real Postgres 16 and the real mock gateway, the identity service against a real Postgres 16. | Proving the browser experience. HTTP-in-process is not a browser: it does not test CORS, focus order, or the refresh coordinator's behaviour under real concurrency. |
| End to end | Proving the whole path the way the browser uses it: through the aggregator on `:3000` with a real `Authorization: Bearer` header and a real `Idempotency-Key` header, against the running stack. | Proving the internals. A failing end-to-end test localises poorly, so unit and integration tests have to come first. |

The rule of thumb: a behaviour is asserted at the lowest layer that can actually observe it, and at least one higher layer confirms the pieces are wired together.

---

## 2. Tooling

| Layer | Framework | Where it runs | Notes |
|---|---|---|---|
| Unit | Jest with ts-jest | In `packages/contracts`, in `packages/platform`, and in each service's `src` tree. Runs in CI on every push | Pure functions only. No Nest application context, no database. The resilience rules are tested here, against a real local HTTP server. |
| Unit and component | Vitest with Testing Library | In `apps/web/src` | The money rules, the idempotency behaviour and the whole app driven through the journeys a user takes. The aggregator and the gateway are stood in for. |
| Integration | Jest with ts-jest, plus Supertest for HTTP-level calls | In each service's `test` folder. Runs in CI against a Postgres container | Real Postgres 16 and the real mock gateway. No database mock, ever. |
| End to end | Playwright | In `apps/web/e2e`. Runs in CI against the full stack from `infra/docker-compose.yml` | Drives the browser against the whole stack. The web dev server is started by Playwright, and the API is called directly through the aggregator. |
| Contracts | TypeScript types in `packages/contracts` | Checked by `tsc --noEmit` in CI | The same package types the aggregator, the identity service and the payment service use, so a mismatch is a compile error rather than a runtime surprise. |

CI order: unit, then integration (Postgres container up), then end to end (full stack up).

---

## 3. Unit tests

Four units are worth testing on their own. Each has rules that are easy to get subtly wrong and that are cheap to test in isolation.

### 3.1 The fingerprint calculation

`computeFingerprint(amountCents, currency, cardToken)`

| Case | Input | Expected |
|---|---|---|
| Stable output | The same three values, twice | The same 64-character lowercase hex string both times |
| Amount matters | `1000` vs `1001`, everything else equal | Different fingerprints |
| Currency matters | `USD` vs `EUR`, everything else equal | Different fingerprints |
| Currency is canonicalised | `usd` vs `USD` | The same fingerprint |
| Card token matters | `tok_a` vs `tok_b`, everything else equal | Different fingerprints |
| Description is ignored | Same amount, currency and token; different description | The same fingerprint |
| Separator is unambiguous | Amount `1` with currency `23` vs amount `12` with currency `3` | Different fingerprints. The colon separator prevents the two from colliding |
| Amount is hashed as minor units | `12550` vs the string `"125.50"` | The same fingerprint only if the caller passes the integer; the function takes an integer and the caller converts |
| Output shape | Any input | A 64-character lowercase hex string |

### 3.2 The token claims

`signAccessToken` and `verifyAccessToken`

| Case | Input | Expected |
|---|---|---|
| Valid token | Signed with the shared secret | Verifies. Claims are `sub`, `email`, `name`, `role`, `iat`, `exp`, `jti` |
| Access token lifetime | A freshly signed token | `exp - iat` is 900 seconds (15 minutes) |
| Refresh token lifetime | A freshly signed refresh token | `exp - iat` is 604800 seconds (7 days) |
| Expired token | Signed with an `iat` in the past beyond the TTL | Rejected with `TOKEN_EXPIRED` |
| Tampered signature | One character of the signature changed | Rejected with `UNAUTHENTICATED` |
| Wrong secret | Signed with a different secret | Rejected with `UNAUTHENTICATED` |
| Wrong algorithm | A token whose header claims `alg` other than HS256 | Rejected. `alg: none` is rejected outright |
| Missing claim | A token without `role` | Rejected with `UNAUTHENTICATED` |
| Role values | Each of `customer`, `agent`, `admin` | Accepted; any other role value is rejected |
| `jti` uniqueness | Two tokens signed in the same second | Different `jti` values |

### 3.3 The state machine transitions

`assertTransition(from, to)`

| Case | From | To | Expected |
|---|---|---|---|
| Success | `PENDING` | `SUCCEEDED` | Allowed |
| Failure | `PENDING` | `FAILED` | Allowed |
| Terminal success | `SUCCEEDED` | `FAILED` | Rejected |
| Terminal failure | `FAILED` | `SUCCEEDED` | Rejected |
| No resurrection | `FAILED` | `PENDING` | Rejected |
| No second success | `SUCCEEDED` | `SUCCEEDED` | Rejected |
| Unknown state | `UNKNOWN` | `SUCCEEDED` | Rejected |

### 3.4 The key-reuse decision table

`decideIdempotency(existingRow, requestFingerprint)`

| Case | Existing row | Fingerprint | Decision |
|---|---|---|---|
| New key | none | any | `CREATE`. Insert a `PENDING` row and charge |
| Replay a success | `SUCCEEDED` | matches | `REPLAY`. Return the stored transaction, `replayed: true`, no gateway call |
| Replay a failure | `FAILED` | matches | `REPLAY`. Return the stored transaction, `replayed: true`, no gateway call |
| Replay an in-flight row | `PENDING` | matches | `REPLAY`. Return the stored transaction, `replayed: true`, no gateway call |
| Key reuse with a different amount | any | differs | `CONFLICT`. 409 `IDEMPOTENCY_KEY_REUSED`, no row written, no gateway call |
| Key reuse with a different currency | any | differs | `CONFLICT`. 409 `IDEMPOTENCY_KEY_REUSED` |
| Key reuse with a different card | any | differs | `CONFLICT`. 409 `IDEMPOTENCY_KEY_REUSED` |

### 3.5 The resilience rules

The shared adapter in `@demo/platform`, which every outbound call goes through.

| Case | Expected |
|---|---|
| A call that succeeds | One attempt, the answer returned |
| A server error | Retried, and the second answer returned |
| A rejected request | Not retried. One attempt, and the rejection returned |
| Every attempt fails | The last failure is returned, after the maximum number of attempts |
| The backoff | Doubles each attempt, and is capped |
| The budget is spent | No further attempt is made |
| A run of failures | The circuit opens, and the next call is refused without being made |
| A rejected request | The circuit does not open |
| The reset time has passed | One probe goes through, and it decides whether the circuit closes |

These four units are the cheapest place to hold the rules in place. Every case in the matrix in [Idempotency](06-idempotency.md) that can be decided without a database appears here.

---

## 4. Integration tests

### 4.1 Against a real Postgres 16, never a mock

The behaviour under test is a unique constraint on `(user_id, idempotency_key)`. A mocked repository does not have unique constraints. It has whatever the mock author decided to write, and it will always accept the second insert. The test would pass while the production code would fail. So the integration suite runs against the real database, started from `infra/docker-compose.yml`.

| Requirement | Approach |
|---|---|
| Database | The Postgres 16 container from `infra/docker-compose.yml`, with the two databases `identity_db` and `payment_db` created by `infra/postgres/init/` |
| Isolation between the two databases | `identity_db` belongs to the identity service and `payment_db` belongs to the payment service. Each suite truncates only the tables of the database it owns. The identity suite never touches `payment_db` and the payment suite never touches `identity_db`, so the suites can run in parallel |
| Isolation between tests in a suite | Before each test the suite truncates the tables it uses (`TRUNCATE ... RESTART IDENTITY CASCADE`) and re-seeds its fixtures. No test depends on state left by another |
| Transactions | Each test runs in its own transaction or against a truncated schema, so a failed test cannot poison the next one |
| Assertions about constraints | The tests assert on the raised error, not on the error message text |

### 4.2 Against the real mock gateway

The payment service reaches the gateway through the `PaymentGateway` interface, with `MockStripeGateway` talking to `:3003`. The integration suite starts the mock gateway and exercises the adapter over HTTP, so the mapping from the gateway's response to `card_brand`, `card_last4`, `gateway_ref` and `failure_code` is really tested. A stub gateway is used only in the unit-level adapter tests, where the adapter's own request mapping is the subject.

The `MockStripeGateway` is selected with `GATEWAY_MODE=mock`. The `StripeGateway` implementation is not exercised in the demo, because `STRIPE_SECRET_KEY` is unset.

### 4.3 What the integration suite covers

| Area | Cases |
|---|---|
| Unique constraint | A second insert with the same `(user_id, idempotency_key)` is rejected by Postgres. A second insert with the same key but a different user id is accepted |
| Replay path | The second request with the same key and fingerprint returns the stored transaction, `replayed: true`, and the gateway receives no second call |
| Conflict path | The second request with the same key and a different fingerprint returns 409 `IDEMPOTENCY_KEY_REUSED` and writes no row |
| Concurrency at the database | Two parallel inserts with the same key produce exactly one row. The loser's insert raises the unique violation and it replays |
| Event trail | `payment_started`, `payment_succeeded`, `payment_failed` and `payment_replayed` are written in the right order. `transaction_events` is append-only: the service exposes no update or delete path |
| Gateway decline | Card `4000000000000002` produces a `FAILED` row with `failure_code` `card_declined`, and a `payment_failed` event |
| Gateway expiry | Card `4000000000000069` produces a `FAILED` row with the expiry failure code |
| Password storage | `users.password_hash` is a bcrypt hash with cost 12 (`$2b$12$` prefix). The plain password never appears in the database |
| Refresh token storage | `refresh_tokens.token_hash` holds the sha256 hex of the token, never the token itself. A revoked token (`revoked_at` set) fails to refresh. Deleting a user cascades to their refresh tokens |
| Token verification | Each service verifies a Bearer token locally and rejects an expired or tampered token with `UNAUTHENTICATED` |
| Timeouts | A gateway that does not answer within `GATEWAY_TIMEOUT_MS` is retried at most `GATEWAY_MAX_RETRIES` times and then fails. Three consecutive failures open the circuit, which closes again after 30 seconds |

---

## 5. End-to-end tests

Playwright drives the real stack. Every request goes to the aggregator at `http://localhost:3000/api/v1` with a real `Authorization: Bearer` header, exactly as the browser sends it. The browser itself is used for the client-facing journeys, and the API is called directly for the cases where the point is the HTTP contract rather than the DOM.

| Scenario | Steps | Assertion |
|---|---|---|
| Happy path | Log in as `dana@example.com`. `POST /api/v1/payments` with `{amountCents: 12550, currency: "USD", cardToken: <token for 4242424242424242>}` and an `Idempotency-Key` header | 200. `replayed` is `false`. The transaction is `SUCCEEDED`. Exactly one `transactions` row and one gateway call. The response carries `meta.requestId` and a `services.payment.ok` of `true` |
| Sign in and the dashboard | Fill the form, sign in | The dashboard shows the account summary and the recent activity |
| A wrong password | Fill the form with a wrong password | The message does not say which half was wrong |
| A suspended account | Sign in as `suspended@example.com` | The screen says the account is suspended |
| A declined card | Pay with `4000000000000002` | The decline banner, with the reason and the card |
| A bad card number | Pay with a number that fails the Luhn check | The field error, and no request to the gateway |
| The history | Open the history, expand a row | The transaction and its event trail |
| Paging | Move to the next page | The cursor moves on, and the position updates |
| The detail panel | Open it and press `Escape` | It closes, and the focus goes back to the row |
| Declined card | Same request with the token for `4000000000000002` | 402. Error code `PAYMENT_DECLINED`. One `FAILED` row with `failure_code` `card_declined` and no successful charge |
| Double submit | Fire two `POST /api/v1/payments` requests with the same `Idempotency-Key` at the same time | One returns `replayed: false`, the other `replayed: true`. Both carry the same transaction id. Exactly one transaction row exists. Exactly one charge reaches the gateway |
| Same key, different amount | Send key K with amount 12550, then key K with amount 99900 | The first returns 200. The second returns 409 with code `IDEMPOTENCY_KEY_REUSED`. One transaction row. One gateway call |
| Expired token | Sign in, wait for or force an expired access token, then call `GET /api/v1/me` | 401 with code `TOKEN_EXPIRED`. A refresh with the stored refresh token returns a new access token, and the original call then succeeds. The web client performs the refresh silently and retries once, without a second refresh |
| Identity unavailable | Stop the identity service, then call `GET /api/v1/me` | The aggregator returns 401, because the auth gate fails before any payment is attempted. `POST /api/v1/payments` in the same condition returns 401 and creates no transaction row and no gateway call |
| Login and refresh | `POST /api/v1/auth/login` as `dana@example.com`, then `POST /api/v1/auth/refresh` with the returned refresh token | The login returns an access token, a refresh token, `expiresIn` and the user. The refresh returns a new access token. The old refresh token is revoked |
| Logout | `POST /api/v1/auth/logout` with the refresh token, then try to refresh | The logout returns 204. The refresh fails |
| Role separation | Log in as `sam@example.com` (agent) and call `POST /api/v1/payments` for another user's account | 403 `FORBIDDEN`. As `admin@example.com` the same call succeeds |
| History and detail | `GET /api/v1/payments?limit=10` then `GET /api/v1/payments/:id` for one row | The list returns `items` and `nextCursor`. The detail returns the transaction and its events, including `payment_started` and the terminal event |

### 5.1 The concurrency test

This is the case that the whole idempotency design exists for, so it has its own test.

| Step | Action | Assertion |
|---|---|---|
| 1 | Seed a user with no transactions. Mint one `Idempotency-Key` and one amount, currency and card token | The fixture is in place |
| 2 | Start two `POST /api/v1/payments` requests with the same key, sent in parallel rather than one after the other | Both are in flight at the same time |
| 3 | Count the charges that reached the gateway | **Exactly one.** The mock gateway counts the payment intents it created, and the count is 1 |
| 4 | Count the rows in `payment_db.transactions` for that user | **Exactly one** |
| 5 | Inspect the two responses | Both carry the same transaction id. One has `replayed: false`, the other `replayed: true`. Both are 200 |
| 6 | Inspect `payment_db.transaction_events` for that transaction | One `payment_started` and one `payment_succeeded`. Exactly one `payment_replayed` |

Step 3 needs the mock gateway to expose how many intents it created. That counter is a test-only affordance of the mock, not part of the Stripe-shaped contract. If it is not available, the assertion falls back to counting `payment_started` events, which is one per gateway call.

---

## 6. Test data

The seeded users from `infra/postgres/init/`:

| User | Role | Password | Used for |
|---|---|---|---|
| `dana@example.com` | `customer` | `Password123!` | The main journey. Logs in, sees a long history, makes a new payment, and is the subject of the idempotency and double-submit tests |
| `sam@example.com` | `agent` | `Password123!` | Role separation. Reads another account's history, where an agent is allowed and a customer is refused. For `POST /api/v1/payments` an agent is limited to its own account, so the same user also covers that 403 case |
| `admin@example.com` | `admin` | `Password123!` | The happy path for an account that is not the caller's own. Confirms the admin bypass in the RBAC table |
| `suspended@example.com` | `customer`, suspended | `Password123!` | The suspended-account path. Signing in answers `403` |

Seeded cards:

| Card | Gateway behaviour | Used for |
|---|---|---|
| `4242424242424242` | Succeeds | The default card in every successful payment test |
| `4000000000000002` | Declines with `card_declined` | The declined-card scenario and the failed-transaction replay case |
| `4000000000000069` | Expired card | The expired-card path and the `failure_code` mapping |

Fixture rules:

- The seeded history is large enough to page through: `dana` has 25 transactions, `sam` has 6 and `admin` has 4. A test that asserts on counts uses a freshly created user instead, so it does not depend on seed state.
- Tests that write rows create their own users and their own keys, so they never collide with a seeded row.
- The seed keys are derived from the account and the position, so re-running the seed replaces the history rather than adding to it. `npm run seed:reset` clears the demo accounts completely, which is how the demo is put back to a known state after a manual run through the browser.
- No test asserts on an exact timestamp. Assertions use the transaction id, status, amount and event types.

---

## 7. What is not tested, and what would be added before launch

| Not tested | Why | Added before launch |
|---|---|---|
| Load and performance | The demo runs on a laptop with a handful of users. A load test would measure the machine, not the design | A k6 scenario against `POST /api/v1/payments` at the expected peak, plus a soak test on the payment path |
| Browser compatibility | Playwright runs Chromium in the demo. The frontend is plain React with no browser-specific APIs beyond `crypto.randomUUID` | A Playwright matrix over Chromium, Firefox, WebKit and Edge, plus mobile Safari on a real device |
| Accessibility auditing | The frontend document specifies the rules, but an automated audit is not run in CI | axe-core in the Playwright suite on every screen, plus a manual screen-reader pass with VoiceOver and NVDA |
| Chaos and failure injection | The demo can stop a service by hand, which is enough to cover the identity outage case | A fault-injecting proxy that can fail the gateway and the identity service at chosen points, and a run that asserts the circuit breaker opens and closes as designed |
| Data protection and encryption at rest | The demo has no encryption layer | A review of encryption at rest and in transit, and a secrets management plan for `JWT_SECRET` and `DATABASE_URL` |
| Real gateway behaviour | `STRIPE_SECRET_KEY` is unset, so `StripeGateway` is never exercised | A contract test against the Stripe test environment, and a switch of `GATEWAY_MODE` in CI |
| Upgrade to RS256 and JWKS | The demo uses HS256 with a shared `JWT_SECRET` | A test that verifies a token signed by the published key and rejects one that is not, run before the production switch |
| Multi-tenant data separation | The demo has one account per role and no tenant column | A test that every query is scoped by `user_id`, run against each service's repository |

---

## 8. Where the tests live and how to run them

```
primerica-demo-project/
├─ packages/
│  ├─ contracts/
│  │  └─ src/__tests__/          # fingerprint, token claims, state machine, key-reuse decision
│  └─ mock-gateway/
│     └─ test/                   # the mock's own behaviour
├─ apps/
│  ├─ aggregator-service/
│  │  ├─ src/**/*.spec.ts        # unit tests
│  │  └─ test/                   # integration tests
│  ├─ identity-service/
│  │  ├─ src/**/*.spec.ts
│  │  └─ test/
│  ├─ payment-service/
│  │  ├─ src/**/*.spec.ts
│  │  └─ test/                   # the idempotency integration suite
│  └─ web/
│     ├─ src/**/*.test.tsx       # component and hook tests
│     └─ e2e/                    # Playwright end-to-end suite
└─ infra/
   └─ docker-compose.yml         # Postgres 16, the mock gateway, the services
```

The repository uses npm workspaces, so the root `package.json` holds the shared scripts and each app holds its own.

| Command | Runs |
|---|---|
| `npm run test:unit` | Every unit suite in every workspace. No database needed |
| `npm run test:integration` | The integration suites. Needs Postgres 16 and the mock gateway |
| `npm run test:e2e` | The Playwright suite. Needs the full stack |
| `npm test -w apps/payment-service` | One workspace's tests only |
| `docker compose -f infra/docker-compose.yml up -d postgres` | Starts the database on `:5432` with `identity_db` and `payment_db` |
| `docker compose -f infra/docker-compose.yml up -d` | Starts the whole stack, for the end-to-end suite |

Local setup before the integration and end-to-end suites:

1. `docker compose -f infra/docker-compose.yml up -d postgres`
2. Apply the schema and seed data from `infra/postgres/init/`.
3. `npm run test:integration`, then `npm run test:e2e`.

The integration suite truncates and re-seeds as it goes, so it can be run repeatedly against the same container. The end-to-end suite expects the seeded users from section 6 to be present.
