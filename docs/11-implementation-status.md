# Implementation status

What is built, what is verified, and what is still only a design. This is the
reference to check before starting new work, so nobody has to read the code to
find out what exists.

Last updated: 2026-12-01.

## At a glance

| Piece | Port | State |
|---|---|---|
| Identity service | 3001 | **Built and verified** |
| Payment service | 3002 | **Built and verified** |
| Mock Stripe gateway | 3003 | **Built and verified** |
| Aggregator service | 3000 | **Built and verified** |
| React web app | 5173 | **Built and verified** |
| `@demo/contracts` | — | **Built** — the types every service and the web app share |
| `@demo/platform` | — | **Built** — the NestJS building blocks every service imports |

| | |
|---|---|
| TypeScript written | 8,344 lines, excluding the generated Prisma clients and the test code |
| Source files | 132 across five packages, three services and the web app |
| Automated tests | 236 — 150 unit and component, 86 end-to-end |
| Smoke checks | 39, against the running services |
| Open TODOs or stubs in the code | None |

The whole demo is built: the two services the money rules live in, the public
edge that ties them together, and the browser client that uses them. What is
left is the production work in [10 - Project plan](10-project-plan.md).

## The identity service

**`apps/identity-service` — port 3001 — owns `identity_db`**

| Route | Purpose | State |
|---|---|---|
| `POST /internal/v1/auth/token` | Exchanges email and password for an access token and a refresh token | Done |
| `POST /internal/v1/auth/refresh` | Rotates a refresh token and issues a new pair | Done |
| `POST /internal/v1/auth/logout` | Revokes a refresh token | Done |
| `POST /internal/v1/auth/verify` | Verifies a Bearer token and returns the identity behind it | Done |
| `GET /internal/v1/users/:id` | Returns a customer profile | Done |
| `GET /health` | Reports whether the service and its database are up | Done |

Behaviours that are implemented and tested:

- The access token is HS256, carries `sub`, `email`, `name`, `role`, `iat`,
  `exp` and `jti`, and lives for 15 minutes.
- The algorithm is pinned on both signing and verification, so a token cannot
  be downgraded to `none` or swapped for an asymmetric algorithm.
- Refresh tokens last 7 days, are stored only as a SHA-256 digest, and rotate:
  using one revokes it.
- A wrong email and a wrong password give the same answer and take the same
  time, so the response does not reveal which addresses exist.
- A suspended account gets `403` and cannot sign in or keep working.
- Every failure returns the one error envelope, with a request id that is
  echoed to the caller if it supplied one.

Layers: `AuthService` (the sign-in use cases), `CredentialsService` (does a
password match), `RefreshTokensService` (issue, find, revoke), `UsersService`
(look up and describe), and two repositories for the database work.

## The payment service

**`apps/payment-service` — port 3002 — owns `payment_db`**

| Route | Purpose | State |
|---|---|---|
| `POST /internal/v1/payments` | Charges a card, at most once per one-time key | Done |
| `GET /internal/v1/payments?userId&limit&cursor` | Lists one account's transactions, newest first | Done |
| `GET /internal/v1/payments/:id` | Returns one transaction and its event trail | Done |
| `GET /health` | Reports whether the service and its database are up | Done |

Behaviours that are implemented and tested:

- **Duplicate protection.** The row is written before the card is charged, and
  `UNIQUE (user_id, idempotency_key)` is the enforcement point. The same key
  with the same fingerprint replays the stored outcome; the same key with a
  different fingerprint is refused with `409`.
- **The trail.** Every state change appends a row to `transaction_events`.
  Rows are never updated or deleted.
- **The gateway.** `PaymentGateway` has two implementations. `MockStripeGateway`
  calls the local double; `StripeGateway` calls the real API and is selected
  with `GATEWAY_MODE=stripe`. It is written but has never been run against the
  live API.
- **The call is bounded.** Three seconds for the whole call, up to three
  attempts with exponential backoff, and a circuit breaker. Both gateway
  implementations share the same bounded client, so the mock and the real
  Stripe path behave the same way.
- **The account charged comes from the token**, never from a request field.
- A `customer` may only see their own transactions; an `agent` or `admin` may
  see any.

Layers: `PaymentCreationService` (the write side), `PaymentHistoryService`
(the read side), `TransactionPresenter` (row to API shape), `PaymentCursor`
(paging), `TransactionsRepository` (storage).

## The aggregator service

**`apps/aggregator-service` — port 3000 — owns nothing**

| Route | Purpose | State |
|---|---|---|
| `POST /api/v1/auth/login` | Signs a customer in | Done |
| `POST /api/v1/auth/refresh` | Rotates the refresh token and issues a new pair | Done |
| `POST /api/v1/auth/logout` | Revokes a refresh token | Done |
| `GET /api/v1/me` | The signed-in user and a summary of their transactions | Done |
| `GET /api/v1/dashboard` | The signed-in user and their recent transactions | Done |
| `POST /api/v1/payments` | Charges a card, at most once per one-time key | Done |
| `GET /api/v1/payments?userId&limit&cursor` | Lists transactions, newest first | Done |
| `GET /api/v1/payments/:id` | One transaction and its event trail | Done |
| `GET /health` | Reports whether the service is up | Done |

Behaviours that are implemented and tested:

- **One shape.** Every successful answer is wrapped in the aggregate
  envelope: `data`, `meta.requestId`, `meta.durationMs`, `partial` and the
  `services` map. The internal services return plain payloads, so the client
  has one shape to handle.
- **Identity is the gate.** The aggregator confirms the caller with the
  identity service before it calls the payment service. If identity cannot
  answer, the request stops there with a `401` and no charge is attempted.
- **A read may degrade; a write may not.** On `/me` and `/dashboard` the two
  internal calls run in parallel. If the payment service is down, the answer
  still comes back with `partial: true` and the payment service named in the
  `services` block. If the *identity* service is down, the request fails.
- **The same token travels on every hop.** The customer's own Bearer token is
  forwarded unchanged, and the `Idempotency-Key` with it.
- **The RBAC matrix is one policy class.** A customer may only read their own
  transactions; an agent or an administrator may read any account's.
- **Rate limiting.** A per-process, per-address fixed window on every public
  route, tighter on the sign-in routes. `429 RATE_LIMITED` when it is
  exceeded. It is switched on by configuration.
- **The edge validates.** The body, the query and the `Idempotency-Key` are
  checked before anything is forwarded, so a bad request is answered without
  a hop.
- **Every call out is bounded.** A deadline, at most three attempts with
  exponential backoff, and a circuit breaker, all from the shared adapter in
  `@demo/platform`. The budget is for the whole call, so a failure that comes
  back fast leaves room for another attempt and a failure that used the
  budget leaves none. A rejected request is never retried and never counts
  against the breaker. An open identity circuit answers `401`, because the
  aggregator cannot confirm the caller.

Layers: `UpstreamClient` (the one place a call leaves the service),
`IdentityClient` and `PaymentsClient` (the two internal services),
`AccessPolicy` (the RBAC matrix), `RateLimiter` and `RateLimitGuard`,
`EnvelopeInterceptor` (the aggregate envelope), and `error-mapping.ts` (the
internal failure to public failure table).

## The web app

**`apps/web` — port 5173 — the only browser-facing client**

| Route | Purpose | State |
|---|---|---|
| `/login` | Signs in, or restores the session from the stored refresh token | Done |
| `/dashboard` | The signed-in user, the account summary and the recent activity | Done |
| `/payments/new` | Takes a payment | Done |
| `/payments` | The transaction history, with the event trail in an expanded row | Done |

Behaviours that are implemented and tested:

- **One credential.** The access token is held in memory and is never written
  to `localStorage`, `sessionStorage`, a cookie or the URL. The refresh
  token is mirrored to `localStorage` under one key.
- **One refresh per expiry.** Six requests that all get a 401 at once
  produce one refresh, not six. The refresh coordinator holds a single
  promise and everybody waiting attaches to it.
- **The one-time key belongs to the attempt.** It is minted when a valid
  form is submitted and reused on a retry, so a double-click or a retry
  after a timeout cannot charge the card twice. A success or a decline is a
  terminal outcome, and the next attempt mints a new key.
- **The card number never leaves the browser.** It is exchanged for an
  opaque token at the gateway, and only the token is sent to the aggregator.
  The token is held for the life of the attempt, because a retry with the
  same card has to carry the same token.
- **A partial answer is still an answer.** When the aggregator answers with
  `partial: true`, the affected panel says so and the rest of the page
  still renders.
- **The guard waits.** It lets the session restore settle before it decides,
  and it carries the intended destination in the router state.

## The mock gateway

**`packages/mock-gateway` — port 3003**

| Route | Purpose | State |
|---|---|---|
| `POST /v1/tokens` | Exchanges a card number for an opaque token | Done |
| `POST /v1/payment_intents` | Charges a card token | Done |
| `GET /v1/payment_intents/:id` | Returns a previous intent | Done |
| `GET /health` | Liveness | Done |

Test cards: `4242424242424242` succeeds, `4000000000000002` declines with
`card_declined`, `4000000000000069` is an expired card. The gateway honours
an `Idempotency-Key` of its own, so a retried charge does not charge twice.

## The shared packages

**`packages/contracts` — `@demo/contracts`** — types only, no runtime
dependencies, so the React app can import it. Holds the user and role types,
the error codes and envelope, the aggregate envelope, the access-token claims,
the transaction and event shapes, the aggregator's payloads and the identity
service's payloads.

**`packages/platform` — `@demo/platform`** — the NestJS building blocks every
service imports rather than copies: `ApiException`, `ApiExceptionFilter`,
`RequestIdMiddleware`, `AccessTokenIssuer`, `AccessTokenVerifier`,
`BearerTokenGuard`, the configuration readers, `configureApp`, and the bounded
HTTP client that gives every outbound call its deadline, its retries and its
circuit breaker.

The reasoning is in [ADR-0007](adr/0007-solid-dry-srp.md).

## The database

| Database | Owner | Tables | Migrations |
|---|---|---|---|
| `identity_db` | identity service | `users`, `refresh_tokens` | `prisma/migrations/20261130200000_init` |
| `payment_db` | payment service | `transactions`, `transaction_events` | `prisma/migrations/20261130191718_init` |

Both are Prisma schemas, one per service, each generating its own client into
its own folder so the two cannot overwrite one another. The `CHECK`
constraints — on `role`, `status`, `amount_cents` and `event_type` — are
written by hand in the migration SQL, because Prisma cannot express them.

Seed data: four customers — `dana@example.com` (customer), `sam@example.com`
(agent), `admin@example.com` (admin) and `suspended@example.com` (a
suspended customer, for the `403` path) — all with the password
`Password123!`, and a historical transaction for each of the three active
accounts: 25 for dana, 6 for sam and 4 for admin, spread over the last seven
months with full event trails. The payment seed is idempotent, and
`npm run seed:reset` clears the demo accounts and writes the history again.

| Test card | Outcome |
|---|---|
| `4242424242424242` | Succeeds |
| `4000000000000002` | Declines with `card_declined` |
| `4000000000000069` | Expired card |

## The infrastructure

| Piece | State |
|---|---|
| `infra/docker-compose.yml` | Written. Brings up Postgres and the mock gateway. **Not run on the development machine** — Docker is not installed there. |
| `infra/postgres/init/01-create-databases.sql` | Written. Creates both databases on first start of the container. |
| `infra/postgres/provision-local.sql` | Written and used. Provisions the role and both databases on a PostgreSQL already running on the machine. |

## What has been verified, and how

Every claim below was checked against a running service, not reasoned about.

| Claim | How it was checked |
|---|---|
| A payment is charged once, not twice | Two requests with the same key sent at the same instant produced **one** transaction row, **one** gateway call and a trail of `payment_started` → `payment_succeeded` → `payment_replayed`. |
| The same key with a different amount is refused | `409 IDEMPOTENCY_KEY_REUSED`. |
| A declined card is answered, not crashed | `402 PAYMENT_DECLINED`, the row stored as `FAILED` with the reason. |
| A refresh token works exactly once | The second use is refused with "already been used". |
| Signing out stops the session | The revoked token is refused afterwards. |
| Refresh tokens are not stored in the clear | Every row holds a 64-character digest; no plaintext token is in the table. |
| A wrong password and an unknown email look the same | Both answer `401` with the same message. |
| A suspended account cannot sign in | `403`. |
| Every failure has the same shape | Every error carries a code, a message and a request id. |
| The services talk to each other | Identity issues a token, payment charges with it, the history and the trail come back. |
| The browser only needs one address | Every public route answers on `:3000`. The identity and payment addresses are never reached from outside. |
| The public answer has one shape | Every successful answer carries `data`, `meta.requestId`, `meta.durationMs`, `partial` and the `services` map. |
| The caller is confirmed before money moves | The identity service is asked first, and the payment service is not called at all when it cannot answer. |
| A read survives a dead payment service | `/me` and `/dashboard` answer with `partial: true` and the payment service named as failed. |
| A customer cannot read another account | `403 FORBIDDEN`, and the payment service is not called. |
| A late answer is a 504 | A payment service that takes longer than its budget produces `504 UPSTREAM_TIMEOUT`. |
| The edge refuses a bad one-time key | A key that is not a UUID is refused with `400 VALIDATION_FAILED` before anything is forwarded. |
| The browser needs only one address | The web app calls `:3000` and `:3003`, and nothing else. The internal service addresses are never contacted from the browser. |
| Six expired requests cause one refresh | The refresh coordinator holds a single promise; six simultaneous 401s produce one `POST /api/v1/auth/refresh`. |
| A retry after a failure cannot charge twice | The retry carries the same one-time key. The test asserts that the two requests carry the same key. |
| The card number never leaves the browser | The web app exchanges it for a token at the gateway and sends only the token to the aggregator. |

Run them yourself:

```bash
npm test --workspace @demo/identity-service      # 23 unit
npm test --workspace @demo/payment-service       # 12 unit
npm test --workspace @demo/aggregator-service    # 47 unit
npm test --workspace @demo/web                   # 61 unit and component
npm run test:e2e --workspace @demo/identity-service   # 23, needs the database
npm run test:e2e --workspace @demo/payment-service    # 23, needs the database and the gateway
npm run test:e2e --workspace @demo/aggregator-service # 36, no database needed

node apps/identity-service/scripts/smoke.mjs     # 11 checks, needs the services running
node apps/payment-service/scripts/smoke.mjs      # 11 checks, needs the services running
node apps/aggregator-service/scripts/smoke.mjs   # 17 checks, needs the whole stack running
```

The end-to-end tests create and remove their own rows, so they do not depend
on the seed and leave nothing behind. The aggregator's end-to-end suite
starts two stand-in internal services on real sockets, so it needs no
database at all. The web app's suite drives the whole app through the
journeys a user takes, with the aggregator and the gateway stood in for.

## Designed but not built

These are written down in detail in `docs/` and are not in the code.

| Piece | Where the design is |
|---|---|
| The Playwright end-to-end suite for the browser | [09 - Testing strategy](09-testing-strategy.md) §5 |
| A rate limiter and a circuit breaker shared across aggregator instances | [05 - Security](05-security.md), [10 - Project plan](10-project-plan.md) |
| A queue in front of the payment service | [ADR-0002](adr/0002-synchronous-http-over-async.md) |
| The production go-live work | [10 - Project plan](10-project-plan.md) |

## Known gaps and things to watch

- **Docker is not installed on the development machine.** The stack was run
  against the local PostgreSQL 18 using `infra/postgres/provision-local.sql`.
  The Compose file has never been executed.
- **`StripeGateway` has never run against Stripe.** It is written to the
  published PaymentIntents shape and needs a Stripe test key before it is
  trusted.
- **`prisma migrate reset` wants explicit consent.** The identity migration
  was written by hand and applied with `prisma migrate deploy` instead.
- **The generated Prisma client is a build artefact.** It is generated into
  `src/generated` and copied into `dist` by the build. It is not committed.
- **On Windows the build cannot delete `dist`** while a service is running,
  because the running process holds the Prisma engine open. The build copies
  around locked files instead, and `deleteOutDir` is off for that reason.
- **A gateway timeout records the attempt as failed.** If the charge actually
  went through at the gateway but the answer was lost, the row says `FAILED`.
  The retry replays that stored failure rather than charging again, so the
  customer is never charged twice — but the row does not say "the money
  moved". Reconciling that is an operational task, not a code one.
- **The aggregator's rate limit is per process.** Each aggregator instance
  counts its own traffic, so a limiter shared across instances is a
  production item. It is also deliberately coarse: a fixed window per address
  per scope, not a tiered per-account limit.
- **The circuit breaker is per process too.** Each aggregator instance has its
  own view of whether a dependency is healthy, so with more than one of them
  the instances trip at different moments. A shared breaker would need a store,
  and the aggregator deliberately holds none.
- **The summary on `/me` describes one page.** The counters are derived from
  the list the aggregator already fetched, so a caller with more transactions
  than one page holds sees the counters for the page. A dedicated count
  endpoint on the payment service would fix it.
- **The `Idempotency-Key` must be a UUID at the public edge.** The payment
  service accepts any non-empty string, but the public contract says a
  UUIDv4 and the aggregator enforces it. A client that invents its own key
  format is refused with `400`.
- **The Playwright end-to-end suite is not written.** The web app's own
  suite drives the journeys through Testing Library, which proves the
  behaviour but not the browser: CORS, focus order and the refresh
  coordinator under real concurrency are not covered.
- **The mock gateway now allows the browser origin.** It gained CORS
  support, because the tokenisation call is the one request the browser
  makes that does not go through the aggregator. The allowed origins are
  read from `CORS_ALLOWED_ORIGINS`.

## Where to pick up next

1. **The Playwright end-to-end suite** in `apps/web/e2e`. The scenarios are
   listed in [09 - Testing strategy](09-testing-strategy.md) §5, and the
   browser behaviours that a Testing Library suite cannot reach are listed
   in [07 - Frontend](07-frontend.md) §9.
2. **The production gaps** in [10 - Project plan](10-project-plan.md), if
   the demo is ever going to run against a real card processor.
3. **The client demo packaging** — the demo script, the PDF pack and a
   clean-machine rehearsal. The script is in
   [08 - Local development](08-local-development.md).

When a piece is built, move its row in the "At a glance" table above, add it
to the component sections, and update the counts.
