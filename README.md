# Primerica demo project

A working demonstration of how a small payment platform is split into
services. A customer signs in, sees their transactions and pays with a card.
Behind that one screen sit three NestJS services, a React web app and a mocked
Stripe gateway. The point of the repository is to make a single design
decision legible: **where does a request enter the system, and who is allowed
to call what.** Everything else follows from that.

## Architecture

```mermaid
flowchart TB
    customer["Customer's browser"]
    web["React web app<br/>:5173"]
    agg["Aggregator service<br/>:3000<br/>public API /api/v1"]
    ident["Identity service<br/>:3001<br/>internal API /internal/v1"]
    pay["Payment service<br/>:3002<br/>internal API /internal/v1"]
    gw["Mock Stripe gateway<br/>:3003"]
    idb[("identity_db<br/>:5432")]
    pdb[("payment_db<br/>:5432")]

    customer -->|"HTTP"| web
    web -->|"Authorization: Bearer + /api/v1"| agg
    agg -->|"Authorization: Bearer<br/>/internal/v1/auth/*"| ident
    agg -->|"Authorization: Bearer<br/>/internal/v1/payments"| pay
    pay -->|"POST /v1/payment_intents"| gw
    ident -->|"owns"| idb
    pay -->|"owns"| pdb
```

The browser reaches one service. The aggregator on `:3000` is the only
public-facing service; identity on `:3001` and payment on `:3002` are
internal. The aggregator forwards the customer's own access token to them, and
each verifies it locally. There is no second credential in the system.

## What it demonstrates

| Capability | What it shows |
|---|---|
| **One public entry point** | The browser only ever contacts the aggregator on `:3000`. The other two services are not reachable from the browser. |
| **Service-owned data** | Identity owns `identity_db`, payment owns `payment_db`. The aggregator stores nothing, so there is no copy to reconcile. |
| **A hard auth gate** | One JWT is the only credential. Every service verifies the signature and the expiry itself, so no service trusts another service's word about who the caller is. |
| **Duplicate-charge protection** | A unique constraint on `(user_id, idempotency_key)` in the database is the enforcement point. Pressing Pay twice charges the card once. |
| **A mocked gateway with the real shape** | The payment service talks to Stripe through a `PaymentGateway` interface. `MockStripeGateway` calls a Stripe-shaped test double on `:3003`; `StripeGateway` calls the real API. The timeout, retry and circuit-breaker behaviour around the call is the same in both. |
| **Failure that can be explained** | A decline, a timeout, an upstream error and a replay each have their own status code and error code, in one response envelope. |

## The three services

| Service | Port | Responsibility | Owns |
|---|---|---|---|
| Aggregator | 3000 | The public API. Authenticates the caller, fans out to identity and payment, merges the answers, shapes the response envelope, applies rate limits. | Nothing |
| Identity | 3001 | Users, password hashing, access and refresh tokens, token verification. | `identity_db` |
| Payment | 3002 | Charges the card through the gateway, writes transactions, writes the append-only event trail, enforces idempotency. | `payment_db` |

Alongside them: a React web app on `:5173`, and a mock Stripe gateway on
`:3003`.

## Getting started

The short version:

```bash
git clone <repository-url>
cd primerica-demo-project
npm install
docker compose -f infra/docker-compose.yml up -d postgres mock-gateway
npm run prisma:deploy --workspace apps/identity-service
npm run prisma:deploy --workspace apps/payment-service
npm run seed

npm run start:identity    # :3001
npm run start:payment     # :3002
npm run start:aggregator  # :3000
npm run start:web         # :5173
```

All four are running when you open `http://localhost:5173`. Sign in as
`dana@example.com` with the password `Password123!`.

The full guide, including prerequisites, the environment variables, database
setup, health checks, a ten-minute demo script and common problems, is in
[the local development guide](docs/08-local-development.md).

To run the services on **another machine** — one that has Node and
PostgreSQL but not this project — see
[the target machine guide](infra/SETUP-TARGET.md). There is a script that
does the whole provisioning:

```bash
./infra/setup-target.sh --db-host localhost --db-superuser postgres
```

Seed accounts:

| Email | Password | Role |
|---|---|---|
| `dana@example.com` | `Password123!` | customer |
| `sam@example.com` | `Password123!` | agent |
| `admin@example.com` | `Password123!` | admin |
| `suspended@example.com` | `Password123!` | customer, suspended — signing in answers `403` |

## Documentation index

| Document | What it covers |
|---|---|
| [00 - Overview](docs/00-overview.md) | Scope, goals, non-goals, actors, glossary and the tech stack. |
| [01 - Architecture](docs/01-architecture.md) | System and container diagrams, the service responsibility matrix, the request flow. |
| [02 - Workflows](docs/02-workflows.md) | End-to-end flows: sign-in, aggregated read, payment, decline, idempotent retry, upstream timeout. |
| [03 - API contracts](docs/03-api-contracts.md) | The REST reference for the public and internal APIs, with request and response shapes and the error envelope. |
| [04 - Data model](docs/04-data-model.md) | The database schema, the ownership boundaries, the migrations and the append-only event trail. |
| [05 - Security](docs/05-security.md) | The authentication and authorisation model, the trust boundaries around it, and what changes before production. |
| [06 - Idempotency](docs/06-idempotency.md) | How a payment is made safe to retry, and the lifecycle of a payment attempt. |
| [07 - Frontend](docs/07-frontend.md) | The web app: screens, state, the retry behaviour and the error states. |
| [08 - Local development](docs/08-local-development.md) | Running the stack on a laptop: prerequisites, configuration, database setup, health checks, demo script, troubleshooting. |
| [09 - Testing strategy](docs/09-testing-strategy.md) | What is tested at each level, and how the money rules are tested. |
| [10 - Project plan](docs/10-project-plan.md) | Phases, milestones, effort, risks, the go-live checklist and the production gaps. |
| [11 - Implementation status](docs/11-implementation-status.md) | What is built and verified, what is only designed, the known gaps, and where to pick up next. |
| [ADR folder](docs/adr/README.md) | The architecture decision records, one per decision, with context, consequences and rejected alternatives. |
| [`docs/pdf/`](docs/pdf/) | The client-facing PDF pack. Generated output, checked in. |
| [`docs/src/`](docs/src/) | The HTML sources those PDFs are generated from, plus the build scripts. |

## Project layout

```
primerica-demo-project/
├─ apps/
│  ├─ aggregator-service/   the public API on :3000
│  ├─ identity-service/     users and tokens on :3001
│  ├─ payment-service/      transactions and the gateway call on :3002
│  └─ web/                  the React app on :5173
├─ packages/
│  ├─ contracts/            shared DTOs, error envelope, JWT claim types
│  ├─ platform/              shared NestJS building blocks — errors, request ids, token rules
│  └─ mock-gateway/         the :3003 Stripe-shaped test double
├─ infra/
│  ├─ docker-compose.yml
│  └─ postgres/init/        init SQL creating identity_db and payment_db
├─ docs/
│  ├─ adr/                  architecture decision records
│  ├─ pdf/                  the client-facing PDF pack (already exists)
│  └─ src/                  the HTML sources those PDFs are generated from
└─ package.json             npm workspaces root
```

## Architecture decision records

The decisions that shape this repository, and what each one costs, are
recorded in [the ADR folder](docs/adr/README.md):

| Number | Title | Status |
|---|---|---|
| [ADR-0001](docs/adr/0001-aggregator-pattern.md) | Aggregator pattern | Accepted |
| [ADR-0002](docs/adr/0002-synchronous-http-over-async.md) | Synchronous HTTP over a message queue | Accepted |
| [ADR-0003](docs/adr/0003-stateless-aggregator.md) | Stateless aggregator | Accepted |
| [ADR-0004](docs/adr/0004-client-supplied-idempotency-key.md) | Client-supplied idempotency key | Accepted |
| [ADR-0005](docs/adr/0005-single-jwt-service-auth.md) | Single JWT for service-to-service calls | Accepted |
| [ADR-0006](docs/adr/0006-prisma-orm.md) | Prisma for the database layer | Accepted |
| [ADR-0007](docs/adr/0007-solid-dry-srp.md) | SOLID, DRY and SRP across every microservice | Accepted |
| [ADR-0008](docs/adr/0008-retry-backoff-circuit-breaker.md) | Retry with exponential backoff, and a circuit breaker, on every outbound call | Accepted |

## Status

This is a demo build, not a production system. It demonstrates the service
boundaries and the payment rules; it does not move real money, hold real card
data, or operate at scale. The gateway is a local test double and no real
Stripe key is present.

**What is built and running today:**

| Piece | State |
|---|---|
| Identity service (`:3001`) | Built and tested. Issues, refreshes and verifies tokens; owns `identity_db`. |
| Payment service (`:3002`) | Built and tested. Charges the card, enforces idempotency, owns `payment_db`. |
| Aggregator service (`:3000`) | Built and tested. The public API, the auth gate, the fan-out and the merge; owns nothing. |
| Mock Stripe gateway (`:3003`) | Built. A Stripe-shaped test double with test cards. |
| React web app (`:5173`) | Built and tested. Sign in, dashboard, payment form, history and the event trail. |
| Shared contracts package | Built. The types every service and the web app use. |

Both services use **Prisma**, each with its own schema and its own generated
client, and are layered as controller → service → repository. The decisions
behind that are in [ADR-0006](docs/adr/0006-prisma-orm.md).

The gaps that would be closed before a launch are listed explicitly in
[the project plan](docs/10-project-plan.md#demo-build-not-a-production-system)
and in its go-live checklist. The first two items are the token signing model
(RS256 with a published JWKS, instead of a shared HS256 secret) and the
internal network boundary (mutual TLS and network policy, instead of
reachability alone).
