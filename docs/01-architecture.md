# 01 - Architecture

## System context

The browser talks to one service. Everything else is behind it.

```mermaid
flowchart TB
    Customer["Customer<br/>browser"]
    Agent["Agent"]
    Admin["Admin"]
    Web["Web app<br/>React + Vite :5173"]
    Agg["Aggregator service :3000<br/>public entry point"]
    Idn["Identity service :3001<br/>internal"]
    Pay["Payment service :3002<br/>internal"]
    GW["Mock gateway :3003<br/>Stripe-shaped test double"]
    IDB[("identity_db<br/>PostgreSQL :5432")]
    PDB[("payment_db<br/>PostgreSQL :5432")]

    Customer -->|"HTTPS :5173"| Web
    Agent -->|"HTTPS :5173"| Web
    Admin -->|"HTTPS :5173"| Web
    Web -->|"HTTP/JSON :3000<br/>Bearer JWT"| Agg
    Agg -->|"HTTP/JSON :3001<br/>Bearer JWT"| Idn
    Agg -->|"HTTP/JSON :3002<br/>Bearer JWT"| Pay
    Pay -->|"HTTP/JSON :3003<br/>Idempotency-Key"| GW
    Idn -->|"SQL :5432"| IDB
    Pay -->|"SQL :5432"| PDB

    classDef public fill:#e6f0ff,stroke:#1a56db,stroke-width:2px
    class Agg public
```

The aggregator is the only service a browser can address. Identity and payment are
not routable from the browser; the aggregator is the only way in. That is a network
boundary, not a credential - the same JWT travels on the internal calls.

Each service owns its own database. Identity writes only `identity_db`, payment
writes only `payment_db`, and the aggregator writes nothing at all.

## Containers

Same system, with the deployable units and the wire details.

```mermaid
flowchart LR
    subgraph Edge["Browser"]
        Web["apps/web<br/>React + Vite + TypeScript<br/>:5173"]
    end

    subgraph Public["Public"]
        Agg["apps/aggregator-service<br/>NestJS + TypeScript<br/>:3000<br/>/api/v1"]
    end

    subgraph Internal["Internal network"]
        Idn["apps/identity-service<br/>NestJS + TypeScript<br/>:3001<br/>/internal/v1"]
        Pay["apps/payment-service<br/>NestJS + TypeScript<br/>:3002<br/>/internal/v1"]
    end

    subgraph Third["Processor"]
        GW["packages/mock-gateway<br/>:3003<br/>/v1"]
    end

    subgraph Data["Storage"]
        PG[("PostgreSQL 16 :5432<br/>identity_db + payment_db")]
    end

    Web -->|"HTTP/JSON :5173 → :3000<br/>Authorization: Bearer"| Agg
    Agg -->|"HTTP/JSON :3000 → :3001<br/>Authorization: Bearer"| Idn
    Agg -->|"HTTP/JSON :3000 → :3002<br/>Authorization: Bearer + Idempotency-Key"| Pay
    Pay -->|"HTTP/JSON :3002 → :3003<br/>Idempotency-Key"| GW
    Idn -->|"SQL/TCP :5432<br/>identity_db only"| PG
    Pay -->|"SQL/TCP :5432<br/>payment_db only"| PG
```

Port map:

| Unit | Port | Exposure | Prefix |
|---|---|---|---|
| `apps/web` | 5173 | public | - |
| `apps/aggregator-service` | 3000 | public | `/api/v1` |
| `apps/identity-service` | 3001 | internal | `/internal/v1` |
| `apps/payment-service` | 3002 | internal | `/internal/v1` |
| `packages/mock-gateway` | 3003 | internal | `/v1` |
| PostgreSQL 16 | 5432 | internal | - |

One container, two databases: `identity_db` and `payment_db` in the same Postgres
instance. Splitting them into separate instances would not change the design.

## Service responsibility matrix

| Service | Port | Public or internal | Job | Reads / writes | Never touches |
|---|---|---|---|---|---|
| `web` | 5173 | public | Renders the app, holds the access token in memory, generates the one-time key and keeps it across a Retry, sends `Authorization: Bearer` to the aggregator. | Its own browser state only. | Any database. Any internal service. It never calls `:3001` or `:3002`. |
| `aggregator-service` | 3000 | public | Terminates the public API. Verifies the JWT locally. Enforces RBAC. Fans out to identity and payment, merges results, shapes the response envelope and error envelope. | Nothing. It holds no database and no session store. | PostgreSQL. Card data. Any business rule about money. |
| `identity-service` | 3001 | internal | Owns users and credentials. Issues, refreshes and revokes tokens. Verifies a presented access token. | `identity_db`: `users`, `refresh_tokens`. | `payment_db`. Card data. Transaction state. |
| `payment-service` | 3002 | internal | Owns transactions and their event trail. Enforces duplicate protection. Calls the gateway and records the outcome. | `payment_db`: `transactions`, `transaction_events`. | `identity_db`. User records. The users table is never joined from here. |
| `mock-gateway` | 3003 | internal | Stands in for Stripe. Accepts a payment intent, decides success or decline from the card number. | Its own in-memory state only. | Every database. It has no idea a user exists. |
| PostgreSQL 16 | 5432 | internal | Stores the two databases and enforces the unique constraint that stops a double charge. | `identity_db`, `payment_db`. | Anything outside its own databases. |

## Communication style

Every call in the system is synchronous JSON over HTTP. A request goes out, a
response comes back, and the caller decides what to do with it.

**Why, in a demo:**

| Reason | Effect |
|---|---|
| One request, one response, one error code | The demo can show a failure path end to end: a decline becomes a `402` in the browser, not an event that arrives later. |
| Ordering is visible | The auth gate, the duplicate check and the charge appear in the order they actually run, in a sequence diagram. |
| No broker to run | The demo starts with one compose file. |
| Timeouts and breakers are the resilience mechanism | 3 seconds to identity, 5 seconds to payment, 10 seconds from the browser, 3 seconds to the gateway. Each becomes a specific error code, and a dependency that is down is refused in a millisecond rather than waited for. |

**Where a queue would be the right answer instead:**

| Situation | Why a queue wins |
|---|---|
| Webhook processing | A processor that calls back must not be able to slow down or fail the request that triggered it. Retries and ordering live in the broker. |
| Long-running settlement or reconciliation | Work that takes minutes should return `202` and finish later. A synchronous 10 second budget cannot carry it. |
| Burst traffic | A queue absorbs spikes and applies backpressure to the producer. |
| Multiple consumers of one event | A ledger, an email sender and an analytics pipeline all need the same event. Publishing it once and subscribing many times is the point of a broker. |
| Retrying a failed charge | Queueing the charge for a background worker removes the gateway retry policy from the request path. |

The demo deliberately does none of these. Every gap listed in
[what is deliberately not in this demo](#what-is-deliberately-not-in-this-demo) is
a place where a queue would earn its place.

## Request flow overview

A write - charging a card - moves through six stages:

1. **Browser.** The web app sends `POST /api/v1/payments` with the body
   `{amountCents, currency, cardToken, description?}` and the header
   `Idempotency-Key`, plus `Authorization: Bearer <accessToken>`. The key is a
   UUIDv4 held in UI state.
2. **Aggregator, auth gate.** The aggregator verifies the access token locally -
   signature and expiry - and reads `sub`, `email`, `name` and `role` from the
   claims. No call to identity is needed to trust the token. It then applies the
   RBAC rule for the route.
3. **Aggregator, fan-out.** The aggregator forwards the *same* Bearer token to the
   internal services. Each one verifies the token locally rather than trusting the
   caller.
4. **Identity.** `POST /internal/v1/auth/verify` returns `{userId, email, name, role}`.
   This confirms the customer exists and is active. If identity does not answer,
   the request stops here with a `401` and no charge is attempted.
5. **Payment.** `POST /internal/v1/payments` with the same Bearer token and the
   same `Idempotency-Key`. The payment service checks for a duplicate, inserts a
   `PENDING` transaction, calls the gateway, and writes the outcome plus an
   append-only event.
6. **Aggregator, merge.** The aggregator wraps the result in the response envelope
   with `data`, `meta.requestId`, `meta.durationMs`, `partial` and a `services`
   block reporting whether identity and payment were healthy.

A read - `GET /api/v1/dashboard` - follows the same shape, with the difference
that the two internal calls run **in parallel** after the auth gate and are merged
into one response. If one of the two read-only calls fails, the response is
returned with `partial: true`, the failed service named in the `services` block,
and the data that did arrive still included.

## Response envelopes

Success — every successful response from the aggregator uses this shape, with the endpoint payload
under `data`. The internal services return plain payloads; the aggregator is the only service that
wraps a response, so the client has one shape to handle.

```json
{
  "data": {},
  "meta": { "requestId": "uuid", "durationMs": 42 },
  "partial": false,
  "services": { "identity": { "ok": true }, "payment": { "ok": true } }
}
```

Error:

```json
{
  "error": { "code": "PAYMENT_DECLINED", "message": "human sentence", "details": {} },
  "requestId": "uuid"
}
```

| HTTP status | Error code |
|---|---|
| 400 | `VALIDATION_FAILED` |
| 401 | `UNAUTHENTICATED`, `TOKEN_EXPIRED` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 402 | `PAYMENT_DECLINED` |
| 409 | `IDEMPOTENCY_KEY_REUSED` |
| 429 | `RATE_LIMITED` |
| 500 | `INTERNAL_ERROR` |
| 502 | `UPSTREAM_ERROR` |
| 504 | `UPSTREAM_TIMEOUT` |

## Authentication and RBAC

There is exactly one credential in the system: the customer's JWT. There is no
separate service-to-service key and no shared secret between services.

| Property | Value |
|---|---|
| Algorithm | HS256 with a shared `JWT_SECRET` for the demo. Production upgrade: RS256 with a published JWKS. |
| Access token TTL | 15 minutes |
| Refresh token TTL | 7 days |
| Access token claims | `sub` (user id), `email`, `name`, `role`, `iat`, `exp`, `jti` |
| Roles | `customer`, `agent`, `admin` |
| Browser sends | `Authorization: Bearer <accessToken>` to the aggregator |
| Internal calls | The aggregator forwards the *same* Bearer token. Each service verifies signature and expiry locally. |
| Refresh token storage | Hashed (sha256) in `identity_db.refresh_tokens`, revocable via `revoked_at` |

RBAC:

| Route | customer | agent | admin |
|---|---|---|---|
| `POST /payments` | own account | own account | any account |
| `GET /payments` | own | any | any |
| `GET /me`, `/dashboard` | own | own | any |

## Resilience and timeouts

| Call | Budget | On breach |
|---|---|---|
| Browser to aggregator | 10s | `504 UPSTREAM_TIMEOUT` |
| Aggregator to identity | 3s | `401` - the auth gate fails closed, so no charge is attempted |
| Aggregator to payment | 5s | `504 UPSTREAM_TIMEOUT` |
| Payment to gateway | 3s | `502 UPSTREAM_ERROR` |

Every outbound call is bounded the same way: a deadline, at most three attempts with
exponential backoff, and a circuit breaker. The rules are in
[ADR-0008](adr/0008-retry-backoff-circuit-breaker.md) and the implementation is one
shared adapter in `@demo/platform`.

The budget is for the whole call, and it is also the cap on any one attempt. A
failure that comes back fast leaves room for another attempt; a failure that used the
budget leaves none. The latter is deliberate: a request that consumed the budget is
one whose outcome is in doubt, and an in-doubt write is settled by the caller, which
holds the one-time key.

The circuit breaker opens when more than half the calls in the last ten seconds
failed, once there have been at least five of them, and it lets one probe through
after thirty seconds. While it is open the call is refused without being made, so a
dependency that is down costs a millisecond rather than a timeout. An open identity
circuit answers `401`, because the aggregator cannot confirm the caller; an open
payment circuit answers `502`.

The 5-second aggregator-to-payment deadline is the binding outer bound. The payment service
sizes its gateway budget to fit inside it, so a slow gateway produces `504 UPSTREAM_TIMEOUT` at
the aggregator and the attempt is recorded as failed.

## Trade-offs

### Why the aggregator pattern

The alternative is a frontend that calls identity and payment directly. That would
work, but it pushes three decisions into the browser: which service owns which
route, how a token is checked, and how two services' failures are turned into one
message. The web app would need to know the internal topology, and any change to
that topology would be a frontend change.

The aggregator makes the browser's contract stable. The public surface is one
origin, one prefix, one envelope, one error code set. Identity and payment can be
split, moved or replaced without touching the client, and the RBAC rules are
enforced in one place instead of in every screen.

The cost is a hop. Every read and every write passes through a process that adds
latency and can itself be down. For a demo that is a good trade: one failure mode
(`502`/`504` from the aggregator) is easier to explain than five.

### Why the aggregator is stateless

The aggregator holds no database, no session store and no in-memory session. Every
request carries its own credentials and everything needed to serve it comes from
the request or from the internal services it calls.

That means it can be scaled horizontally with no session affinity, restarted at any
moment without logging anyone out, and deployed many times without thinking about
which instance holds what. It also removes a whole class of bug where two copies of
a service disagree about the truth.

The cost is that nothing can be cached or held between requests. If the aggregator
needed to hold state - a rate-limit counter, a correlation record - it would need
a store, and the "no database" property would be gone. The demo keeps its
statelessness by having the refresh token live in the database of the service that
owns it.

### Why identity is a hard gate before payment

The payment route does two things in sequence: confirm the caller, then move
money. The confirmation comes first and its failure is final.

If payment could be attempted before identity answered, a stale or forged token
could reach the point where a card is charged, and the only way to find out
afterwards would be to reconcile. Gating first means the worst outcome of an
identity outage is a rejected request.

The gate also means an identity timeout produces a `401` rather than a `504`,
because "we do not know who you are" is the honest answer, and no charge is
attempted. The `403` case - a valid token for a role that is not allowed to charge
another account - is decided by the RBAC table, which the aggregator reads from
the token claims and enforces before it calls payment.

The cost is a second call on the payment path and a slightly longer error
explanation: the user sees "not signed in" for a reason that has nothing to do
with their session.

### Why the payment service owns the duplicate protection

Duplicate protection is placed where the money is, not where the request enters.
The payment service is the only unit that writes transactions, so it is the only
unit that can make the guarantee hold.

The mechanism is the database, not the code. `payment_db.transactions` carries
`UNIQUE (user_id, idempotency_key)`. A duplicate attempt hits the constraint, the
insert fails, and the service loads the existing row instead of charging again.
A code path that forgets to check would be caught by the database rather than
by review.

Ownership also keeps the fingerprint comparison in the same place as the row it
describes. `request_fingerprint` is the sha256 of `amountCents:currency:cardToken`,
so the service can distinguish a genuine retry (same key, same fingerprint, replay
the stored result with `replayed: true`) from a client bug (same key, different
fingerprint, `409 IDEMPOTENCY_KEY_REUSED`). Splitting that across two services
would mean two services agreeing on a hashing rule.

The cost is that the guarantee is per `(user_id, idempotency_key)` and not per
`idempotency_key` alone, so the same key used by two different users is two
different transactions.

### Why the gateway is mocked but the integration code is real

The processor is a test double, but the payment service talks to it the way it
would talk to the real one: an HTTP call to a card endpoint, an `Idempotency-Key`
header, a request body of `{amount, currency, cardNumber}`, and a response of
`{id, status, amount, currency, last4, brand, failureCode?}`.

That means the interesting code is real. The timeout, the retry with backoff, the
circuit breaker, the mapping of `card_declined` onto a failed transaction, the
storage of `gateway_ref` and `last4` - all of it is exercised for real. Pointing
at the real endpoint is a change of base URL and a change of credential, not a
rewrite.

The mock earns its place because it can be told to fail on cue. A demo of
resilience that cannot produce a decline or a slow response proves nothing. The
test cards are the lever: `4242424242424242` succeeds, `4000000000000002` is
declined with `card_declined`, `4000000000000069` is an expired card.

The cost is that the mock is a second thing to maintain, and it can drift from
the real provider's behaviour. It is kept honest by keeping its response shape
Stripe-shaped and by not adding behaviour to it that the real service does not
have.

## What is deliberately not in this demo

| Omitted | Why it is omitted |
|---|---|
| Message queue | Every call is request/response. A queue would only earn its place for webhooks, settlement or background retries - none of which exist here. |
| Real Stripe keys | The processor is mocked. No key material is in the repo. |
| Admin UI | The `admin` role and its RBAC rules exist. There is no admin screen. |
| Webhooks | The gateway is called synchronously and the result comes back in the same request. No inbound callback endpoint. |
| Multi-currency pricing | `currency` is an ISO-4217 code stored on the transaction. There is no conversion, no rate source and no rounding rule. |
| Rate limiting in depth | `429 RATE_LIMITED` is part of the error contract. The demo does not implement a distributed limiter. |
| Distributed tracing | The request id in `meta.requestId` is enough to follow one call through the logs of a demo. |

## Related documents

| Document | Contents |
|---|---|
| [Overview](00-overview.md) | Purpose, goals, actors, glossary, tech stack and its rationale. |
| [Workflows](02-workflows.md) | Seven end-to-end flows with sequence diagrams and failure tables. |
| [API contracts](03-api-contracts.md) | Every endpoint with its body, response and error codes. |
| [Data model](04-data-model.md) | Tables, columns, the append-only rule and the state machine. |
| [Security](05-security.md) | The authentication model and how each service verifies a token. |
| [Idempotency](06-idempotency.md) | The one-time key, the fingerprint and the decision table. |
| [ADRs](adr/README.md) | The architecture decision records behind the trade-offs above. |
