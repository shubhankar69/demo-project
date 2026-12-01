# 00 - Overview

## Purpose and scope

This repository is a working demonstration of how a small payment platform is split
into services, and of how the pieces talk to each other. A customer signs in, sees
their transactions, and pays with a card. Behind that single screen sit three
NestJS services, a React web app and a mocked Stripe gateway.

The demo exists to make one design decision legible: **where does a request enter
the system, and who is allowed to call what.** Everything else in the repo follows
from that.

The scope of the code is narrow on purpose. It covers the happy path, the declined
card, the duplicate submission, the slow upstream and the wrong token. It does not
cover real money movement, real card data, or operations at scale.

## Goals

| Goal | How the demo shows it |
|---|---|
| One public entry point | The browser can only reach the aggregator on `:3000`. Identity and payment sit on the internal network. |
| One credential | A single JWT proves who the caller is. Every internal service verifies that token locally. |
| Safe duplicate handling | A payment attempt carries an idempotency key. Sending it twice charges the card once. |
| A readable audit trail | Every state change on a transaction is written as an append-only event. |
| Failure that a human can explain | Declines, timeouts and upstream errors map to distinct error codes in a single envelope. |
| Reasonable separation of concerns | Identity owns users. Payment owns money. The aggregator owns nothing and coordinates only. |
| Repeatable local setup | One `docker compose` file, npm workspaces, three seed users. |

## Non-goals

| Not in scope | Why |
|---|---|
| Real money movement | The card processor is a local test double. No real keys, no real charges. |
| Multi-currency pricing and FX | `currency` is a stored ISO-4217 code. There is no conversion, no rate feed, no rounding policy. |
| An admin console | The `admin` role exists in the data and in the RBAC table. There is no separate admin UI in this demo. |
| Webhooks and event delivery | The gateway is called synchronously. There is no inbound webhook endpoint and no queue. |
| Message queues | Every call is a request/response HTTP call. See [architecture](01-architecture.md) for the trade-off. |
| Production hardening | Circuit breaking around the gateway call is present. Observability is a request id in every response, not a tracing system. |

## Actors

| Actor | What they do | Seed account |
|---|---|---|
| Customer | Signs in, views their own profile and transactions, pays with a card, retries a failed payment. | `dana@example.com` / `Password123!` |
| Agent | A support role. Sees any customer's transactions. Cannot charge another customer's account. | `sam@example.com` / `Password123!` |
| Admin | Full read across all accounts, and can charge on behalf of any account. | `admin@example.com` / `Password123!` |
| Demo operator | Runs `docker compose`, seeds the database, watches logs, stops the mock gateway to produce a failure on demand. | none |

The customer account `dana@example.com` starts with three historical transactions:
two `SUCCEEDED` and one `FAILED`, so the transaction list is not empty on first login.

## Glossary

| Term | Meaning in this repo |
|---|---|
| Aggregator | The public entry point on `:3000`. It authenticates the caller, calls identity and payment, merges the answers and shapes the response envelope. It holds no data of its own. |
| JWT | A JSON Web Token carrying the caller identity. Signed with HS256 in the demo. The only credential in the system. |
| Access token | Short-lived JWT, 15 minutes. Sent by the browser as `Authorization: Bearer <accessToken>`. |
| Refresh token | Long-lived opaque token, 7 days. Stored hashed (sha256) in `identity_db.refresh_tokens` and revocable. |
| Idempotency key | A client-supplied header value (`Idempotency-Key`) that makes a payment request safe to send twice. |
| One-time key | The UUIDv4 the browser generates for a single payment attempt and keeps in UI state. A manual Retry reuses the same value, which is what makes the retry safe. |
| Fingerprint | `request_fingerprint`, the sha256 of `amountCents:currency:cardToken`. Two requests with the same idempotency key but different fingerprints are a client bug, not a retry. |
| Append-only trail | `payment_db.transaction_events`. Rows are only ever inserted. No update, no delete. It is the record of what happened to a transaction and when. |
| Mock gateway | The Stripe-shaped test double on `:3003`. It accepts `POST /v1/payment_intents` and answers with a `status` and, on a decline, a `failureCode` such as `card_declined`. The test card number decides the outcome. |
| Minor units | Money is stored in cents. `amountCents` is an integer, never a float. `currency` is a three letter ISO-4217 code. |
| RBAC | Role-based access control. The `role` claim decides what a caller may do. The rules are in [architecture](01-architecture.md). |
| Request id | A uuid generated per request, returned in `meta.requestId` and in error bodies, so one call can be traced through the logs. |
| Partial response | A read whose fan-out failed on one side. The envelope sets `partial: true`, names the failed service, and still returns the data that did arrive. |
| Circuit breaker | A guard around the gateway call. After 3 consecutive failures it opens and rejects calls for 30 seconds, then closes again. |

## Tech stack

| Choice | Why this choice |
|---|---|
| NestJS (TypeScript) | Module and provider wiring makes dependency boundaries explicit in code, not only in prose. Guards, interceptors and filters map cleanly onto the auth, timeout and error-envelope rules in this design. One language across all three services also keeps the shared contracts package trivial. |
| PostgreSQL 16 | A unique constraint on `(user_id, idempotency_key)` is the enforcement point for duplicate protection. The database does the guaranteeing, so the service does not have to be perfectly reliable for money to be safe. Two databases in one container keep the demo light while still keeping ownership boundaries real. |
| Prisma | The schema is written once, in `schema.prisma`, and the client is generated from it, so a column cannot drift between the code and the database. Each service keeps its own schema and generates its own client, so the two never overwrite one another. The CHECK constraints the design relies on are written by hand in the migration SQL, because Prisma cannot express them. |
| React + Vite + TypeScript | Vite starts fast, which matters when a demo is restarted often. React makes the two interesting UI behaviours - holding the idempotency key across a Retry, and rendering a partial response - straightforward to express. |
| JWT (HS256, upgrade to RS256) | One credential is easier to reason about than a credential per hop, and each service can verify it without a network call. HS256 with a shared secret is the simplest thing that works for a demo; RS256 with a published JWKS is the production step, because it removes the shared secret. |
| docker compose | The whole system must come up with one command on a laptop. Compose pins the Postgres image and the init scripts, and makes the two-database setup reproducible. |
| npm workspaces | The services and the web app share TypeScript types and the contracts package without publishing anything. Monorepo tooling without monorepo overhead. |
| Mock gateway (`:3003`) | The interesting behaviour is the resilience around the processor call - timeout, retry, circuit breaker - and that behaviour can only be demonstrated if the processor can be made to fail on cue. The call site is written as a real HTTP integration, so swapping in the real endpoint is a configuration change. |
| Single error envelope | One shape for every error, everywhere, means the web app has one error handler and one place to read a code from. |
| Shared packages | `@demo/contracts` holds the types every service and the web app share. `@demo/platform` holds the NestJS building blocks — the error type, the error filter, the request id, the token rules and the way an application is configured at start-up. Neither service writes them twice. |

## How to read these docs

| Document | Read it for |
|---|---|
| [Architecture](01-architecture.md) | The system and container diagrams, the service responsibility matrix, the request flow, and the reasoning behind the structural choices. |
| [Workflows](02-workflows.md) | The seven end-to-end flows with sequence diagrams and failure tables: sign-in, aggregated read, successful payment, declined card, idempotent retry, upstream timeout and error propagation. |
| [API contracts](03-api-contracts.md) | Every endpoint, public and internal, with its request body, response shape and error codes. |
| [Data model](04-data-model.md) | The tables and columns behind `identity_db` and `payment_db`, the append-only rule and the transaction state machine. |
| [Security](05-security.md) | The authentication model, the token lifecycle, the claims, and how each service verifies a token locally. |
| [Idempotency](06-idempotency.md) | The one-time key, the request fingerprint, the database constraint and the decision table for a replay. |
| [Frontend](07-frontend.md) | The screens, the route guard, the state management and the API client of the web app. |
| [Local development](08-local-development.md) | Prerequisites, environment variables, the repository layout and how to bring the stack up. |
| [Testing strategy](09-testing-strategy.md) | The three test layers and the tooling around them. |
| [Project plan](10-project-plan.md) | Phases, milestones, risks and the go-live checklist. |
| [Implementation status](11-implementation-status.md) | What is built and verified, what is only designed, and where to pick up next. |

Start with this file, then [architecture](01-architecture.md) for the shape of the
system and [workflows](02-workflows.md) for what actually happens in it. The
remaining documents go deeper on one subject each.
