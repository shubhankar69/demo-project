# Payment service

The money service. It stops a customer being charged twice, charges the card,
and keeps the transaction history.

- **Port:** 3002
- **Database:** `payment_db` — this service's alone
- **Framework:** NestJS on TypeScript, Prisma for the database
- **Design record:** [architecture](../../docs/01-architecture.md),
  [API contracts](../../docs/03-api-contracts.md),
  [data model](../../docs/04-data-model.md),
  [idempotency](../../docs/06-idempotency.md)

## What it does

| Route | Purpose |
|---|---|
| `POST /internal/v1/payments` | Charges a card. Needs the one-time key the browser generated. |
| `GET /internal/v1/payments?userId&limit&cursor` | Lists one account's transactions, newest first |
| `GET /internal/v1/payments/:id` | Returns one transaction and its event trail |
| `GET /health` | Reports whether the service and its database are up |

These routes are on the internal network. The browser cannot reach them — the
aggregator is the only caller — and every call carries the customer's own
Bearer token, which this service verifies itself.

## Running it

```bash
# From the repo root, once.
npm install

# The database has to exist first. With Docker:
docker compose -f infra/docker-compose.yml up -d postgres mock-gateway
# Or against a PostgreSQL already running on this machine:
psql -h localhost -U postgres -d postgres -f infra/postgres/provision-local.sql

# Create the schema and the demo history.
npm run prisma:deploy --workspace @demo/payment-service
npm run seed --workspace @demo/payment-service

# Start it.
npm run start:payment
```

The mock gateway on `:3003` has to be running too — the payment service calls
it to charge a card.

Configuration is read from the environment — see `.env.example`. Copy it to
`.env` for local development. `JWT_SECRET` must be byte-for-byte identical in
the aggregator and the identity service.

## Tests

```bash
npm test --workspace @demo/payment-service    # unit
npm run test:e2e --workspace @demo/payment-service   # end to end, needs the database and the gateway
node apps/payment-service/scripts/smoke.mjs   # against the running services
```

The end-to-end tests create and remove their own transactions, so they do not
depend on the seed script and leave nothing behind.

## How the code is arranged

Every service in this repository is laid out the same way, and the reasoning is
in [ADR-0007](../../docs/adr/0007-solid-dry-srp.md).

| Layer | Job |
|---|---|
| Controller | Turns HTTP into a call and the result back into HTTP. Holds no rules. |
| Service | The business rules: what is allowed, what happens next, what an error means. |
| Repository | All the database work. The only layer that knows how rows are stored. |

The pieces that are the same in every service live in
[`@demo/platform`](../../packages/platform) and are imported, not copied.

Inside this service:

| Class | Responsibility |
|---|---|
| `PaymentCreationService` | Making a payment happen, exactly once. |
| `PaymentHistoryService` | Reading a transaction history and one transaction's trail. |
| `TransactionPresenter` | Turning a stored row into the shape the API returns. |
| `PaymentCursor` | Encoding and decoding the paging cursor. |
| `TransactionsRepository` | All the database work. |
| `MockStripeGateway`, `StripeGateway` | Two implementations of one interface. |

## The parts worth knowing

**The duplicate guard is a database constraint.** The row is written before
the card is charged, and `UNIQUE (user_id, idempotency_key)` decides whether
a second charge may happen. If the insert fails, the existing row is loaded:
the same fingerprint and the outcome is replayed, a different fingerprint and
the request is refused with `409`. Two requests arriving at the same instant
produce one row and one charge.

**The trail is append-only.** Every status change writes a new row to
`transaction_events`. Nothing is ever updated or deleted, so the history can
always explain what happened and when.

**The gateway is behind an interface.** `MockStripeGateway` talks to the local
double; `StripeGateway` talks to the real Stripe API and is selected with
`GATEWAY_MODE=stripe`. Swapping between them is a configuration change.

**The gateway call is bounded.** Three seconds per attempt, two retries with a
growing gap, and a circuit breaker that opens after three consecutive
failures so a broken gateway cannot hold requests open.
