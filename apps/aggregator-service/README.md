# Aggregator service

The public edge of the platform. It is the only service a browser can reach,
and the only way into the identity and payment services.

- **Port:** 3000
- **Prefix:** `/api/v1`
- **Framework:** NestJS on TypeScript
- **Database:** none — it stores nothing and holds no session
- **Design record:** [architecture](../../docs/01-architecture.md),
  [API contracts](../../docs/03-api-contracts.md),
  [workflows](../../docs/02-workflows.md),
  [security](../../docs/05-security.md)

## What it does

| Route | Purpose |
|---|---|
| `POST /api/v1/auth/login` | Signs a customer in |
| `POST /api/v1/auth/refresh` | Rotates the refresh token and issues a new pair |
| `POST /api/v1/auth/logout` | Revokes a refresh token |
| `GET /api/v1/me` | The signed-in user and a summary of their transactions |
| `GET /api/v1/dashboard` | The signed-in user and their recent transactions |
| `POST /api/v1/payments` | Charges a card, at most once per one-time key |
| `GET /api/v1/payments` | Lists transactions, newest first |
| `GET /api/v1/payments/:id` | One transaction and its event trail |
| `GET /health` | Reports whether the service is up |

Every successful response uses the aggregate envelope, so the client has one
shape to handle:

```json
{
  "data": {},
  "meta": { "requestId": "uuid", "durationMs": 42 },
  "partial": false,
  "services": { "identity": { "ok": true }, "payment": { "ok": true } }
}
```

## Running it

```bash
# From the repo root, once.
npm install

# Start it.
npm run start:aggregator
```

The identity service (`:3001`), the payment service (`:3002`) and the mock
gateway (`:3003`) have to be running as well. Configuration is read from the
environment — see `.env.example`. Copy it to `.env` for local development.
`JWT_SECRET` must be byte-for-byte identical in all three services.

## Tests

```bash
npm test --workspace @demo/aggregator-service      # unit
npm run test:e2e --workspace @demo/aggregator-service   # integration
node apps/aggregator-service/scripts/smoke.mjs     # against a running stack
```

The integration suite starts two stand-in internal services on real sockets
and drives the aggregator through them, so the wire contract, the fan-out and
the failure paths are exercised without needing a database.

## The parts worth knowing

**One shape.** The internal services return plain payloads. The aggregator is
the only service that wraps a response, so `data`, `meta`, `partial` and
`services` are the same on every route.

**Identity is the gate; payment may degrade.** The two calls in a fan-out are
not equal. If the identity service cannot answer, the aggregator cannot
confirm who the caller is, so the request fails with `401` and nothing
downstream happens — no charge is attempted. If the *payment* service cannot
answer on a read, the answer still comes back, marked `partial: true`, with
the payment service named in the `services` block. A write never degrades: a
charge that did not happen is reported as a failure.

**The same token travels on every hop.** The customer's own Bearer token is
forwarded to the internal services unchanged, and each of them verifies the
signature and the expiry itself. There is no second credential anywhere in
the system.

**The one-time key is the client's to keep.** The browser generates a UUIDv4
before the first attempt and reuses it on a retry. The aggregator forwards it
unchanged; the payment service owns the duplicate protection.

**The RBAC matrix is one policy class.** `AccessPolicy` holds the matrix
from the security document. Every row of it is really a question about which
*account* the caller may act on rather than about the route alone, so it
lives in one place instead of being split between a route decorator and a
check inside a handler.

**Rate limiting is per process.** `429 RATE_LIMITED` is part of the published
contract. The count is per client address, held in this process only, and it
is sized for the demo. A limiter shared across aggregator instances is a
production item.

**Every call out is bounded.** A deadline, at most three attempts with
exponential backoff, and a circuit breaker — the rules are in
[ADR-0008](../../docs/adr/0008-retry-backoff-circuit-breaker.md) and the
implementation is the shared adapter in `@demo/platform`. The budget is for
the whole call, so a failure that comes back fast leaves room for another
attempt and a failure that used the budget leaves none. A rejected request is
never retried, and an open circuit on the identity service answers `401`,
because the aggregator cannot confirm the caller.

**The aggregator is not a security boundary.** It is a router and a policy
point. If it said "trust me, this is customer 42", a compromised aggregator
would be able to charge any account. The check is made again in the payment
service, which is the one that writes the rows.

## How the code is arranged

| Layer | Job |
|---|---|
| Controller | Turns HTTP into a call and the result back into HTTP. Holds no rules. |
| Client | The one place a call to an internal service is made. |
| Policy | The RBAC matrix. |
| Guard | The bearer token, and the rate limit. |
| Interceptor | The aggregate envelope. |

The pieces that are the same in every service — the error type, the error
envelope filter, the request id, the access-token verifier, the bearer-token
guard, the configuration helpers — live in
[`@demo/platform`](../../packages/platform) and are imported, not copied.

Inside this service:

| Class | Responsibility |
|---|---|
| `UpstreamClient` | The one place an HTTP call leaves this service. Every call has a deadline, is retried with exponential backoff, and is refused while the dependency's circuit is open. |
| `IdentityClient` | The identity service, as the aggregator sees it. |
| `PaymentsClient` | The payment service, as the aggregator sees it. |
| `AccessPolicy` | The RBAC matrix. |
| `RateLimiter`, `RateLimitGuard` | The per-process limit and the guard that applies it. |
| `EnvelopeInterceptor` | Puts the aggregate envelope around a successful answer. |
| `error-mapping.ts` | Turns an internal service's failure into the public error. |
