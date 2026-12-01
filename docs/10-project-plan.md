# 10 - Project plan

This plan describes how the demo is built, in what order, what each phase
proves, and what can go wrong. It is a plan for a demo build of a payment
platform, not a production delivery plan. See
[the note at the end](#demo-build-not-a-production-system) for the difference.

## Phases

| Phase | What is delivered | Depends on | Effort (days) | Exit criteria |
|---|---|---|---|---|
| 1. Foundations | npm workspaces monorepo, `docker compose` with Postgres 16 and both databases, the `contracts` package with shared DTOs, error envelope and JWT claim types. | Nothing. | 2 | One command starts Postgres with `identity_db` and `payment_db`; a placeholder service on `:3000` boots and returns the aggregate envelope shape. |
| 2. Identity service | Users, password hashing, login, refresh, logout, token verification, user lookup. `identity_db` schema and migrations. | Phase 1. | 3 | A signed-in user receives an access token and a refresh token; the refresh token is stored hashed and can be revoked; `POST /internal/v1/auth/verify` returns the caller's claims from the token alone. |
| 3. Payment service and mock gateway | The Stripe-shaped mock on `:3003`, the `PaymentGateway` interface with `MockStripeGateway` and `StripeGateway`, transaction persistence, the idempotency rule, the append-only event trail. | Phase 1. Independent of Phase 2. | 4 | A payment succeeds, declines and replays correctly; the duplicate case is blocked by the database constraint; the same code path works with `GATEWAY_MODE=mock`. |
| 4. Aggregator service | The public API under `/api/v1`, the auth gate, fan-out to identity and payment, the aggregate and error envelopes, RBAC, rate limiting, request ids, timeouts and the circuit breaker. | Phases 2 and 3. | 3 | Every endpoint in the public API is reachable from one origin; the browser never sees identity or payment addresses; the RBAC table holds for all three roles. |
| 5. React app | Sign-in, dashboard, payment form, retry that reuses the idempotency key, transaction list and transaction detail with the event trail. | Phase 4. | 4 | A user can sign in, pay, retry a payment, see a decline, and read their history, entirely through the aggregator. |
| 6. Hardening and tests | Unit tests for the business rules, integration tests across the three services, end-to-end tests of the demo flows, timeout and circuit-breaker tests, log and error-message review. | Phases 2 to 5. | 3 | The happy path, the decline, the duplicate attempt, the slow upstream and the wrong token are all covered by an automated test. |
| 7. Client demo packaging | The demo script, the PDF pack, a clean-machine rehearsal, and the demo script embedded in the local development guide. | Phase 6. | 2 | The stack comes up on a machine that has never run it, and the ten-minute script completes inside its timings with no manual fixups. |

Total estimated effort: 21 person-days.

## Milestones

Each phase ends with a checkpoint. The checkpoint is a demonstration, not a
status meeting.

| Phase | Demo checkpoint | What is demonstrated at it |
|---|---|---|
| 1. Foundations | "One command brings up the data" | `docker compose up` creates both databases; the shared contracts package is imported by more than one service. |
| 2. Identity | "Sign-in works, and one token proves it" | Sign in as a seeded user, refresh the token, log out, then show that the refresh token is stored hashed and is revoked after logout. |
| 3. Payment | "The duplicate is stopped by the database" | Pay once, replay the same request, and show the replay; then change the amount with the same key and show the `409 IDEMPOTENCY_KEY_REUSED`. |
| 4. Aggregator | "One address, one credential" | Every public endpoint exercised through `:3000`; the network panel shows the browser contacting only port 3000; a tampered token is rejected at the gate. |
| 5. React app | "The user can do the whole flow" | Sign in, view the dashboard, pay, retry, hit a decline, read the history and the event trail. |
| 6. Hardening | "The failure modes are handled, not hoped about" | The upstream timeout returns `504 UPSTREAM_TIMEOUT`; the circuit breaker opens after 3 consecutive gateway failures; the automated suite passes. |
| 7. Packaging | "It works on a machine that has never seen it" | The full ten-minute demo, run on a clean machine, with the PDF pack open alongside. |

## Effort by role

| Role | Main work | Effort (days) |
|---|---|---|
| Backend | Identity service (3), payment service and gateway client (4), aggregator (3), service scaffolding and shared contracts (1), resilience work and test support (1) | 12 |
| Frontend | React app: sign-in, dashboard, payment form, retry handling, transaction list and detail (3), end-to-end UI polish and error states (1) | 4 |
| QA | Test plan and unit tests (1), cross-service integration tests (1), end-to-end and regression pass, demo rehearsal (1) | 3 |
| DevOps | Compose and Postgres setup with both databases (1), CI build and the demo machine image (1) | 2 |
| **Total** | | **21** |

The backend share is the largest because the demo's value is in the service
boundaries and the payment rules, not in the screens. The frontend is
deliberately small: a handful of screens and one form carry the whole story.

## Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| The mock gateway drifts from real Stripe behaviour, so the demo passes here and fails in production. | Medium | High | The mock mirrors the Stripe path shape, including the `Idempotency-Key` header and the payment-intent resource. The service talks to it through the `PaymentGateway` interface, so the same code path is exercised in both modes. Test the real integration against a Stripe test account before launch, and treat any behaviour difference found there as a defect in the mock. |
| The idempotency rule is wrong under concurrency, so two simultaneous requests both charge the card. | Medium | High | The uniqueness is enforced by the database constraint on `(user_id, idempotency_key)`, not by application logic, so the race resolves at the database. The insert happens before the gateway call, and a transaction already `SUCCEEDED` is never charged again. A concurrency test fires parallel requests with the same key and asserts exactly one charge. |
| The demo's shared `JWT_SECRET` is left in place when the system goes live. | Medium | High | The secret is a clearly marked development value, is read from the environment, and is documented in [the local development guide](08-local-development.md) as a placeholder that must change. The production path is RS256 with a published JWKS, which removes the shared secret entirely; see [ADR 0005](adr/0005-single-jwt-service-auth.md). |
| Time is spent on infrastructure instead of on the demo. | High | Medium | The infrastructure is deliberately thin: one Compose file, one Postgres container with two databases, no queue, no service mesh, no Kubernetes. The mock gateway is a small package rather than a hosted sandbox. Every infrastructure decision that is not needed for the demo is deferred to Phase 6 or dropped. |
| The aggregator becomes a single point of failure and its behaviour is unclear under load. | Low | Medium | The aggregator holds no data and keeps no session, so a restart loses nothing. The timeout and rate-limit rules are explicit. The demo does not claim load capacity, and the production gaps list says so. |
| The scope creeps into features the demo does not need: webhooks, multi-currency, an admin console. | Medium | Medium | The non-goals are listed in [the overview](00-overview.md). Anything not needed to demonstrate the six goals is declined, and the refusals are recorded rather than silently dropped. |
| The client expects production-grade behaviour from a demo build. | Medium | Medium | The demo build is labelled as such in the README, in the PDF pack and in the demo script. The production gaps are listed explicitly at the end of this document. |
| The browser CORS or token handling differs between the demo machine and a laptop. | Medium | Low | `CORS_ORIGIN` is environment-driven and defaults to the Vite origin. The demo script is rehearsed on a clean machine in Phase 7, which is the point of that phase. |

## Go-live checklist

This checklist is for taking the build beyond the demo. It is not part of the
demo scope, and no item on it is expected to be done by the demo date.

| Item | Owner | Blocked by |
|---|---|---|
| Replace HS256 with RS256 and publish a JWKS endpoint. | Backend | An external identity provider or key-management service being chosen. |
| Move the shared `JWT_SECRET` out of the environment file into a secret manager. | DevOps | A secret manager being selected and provisioned. |
| Terminate TLS for all four services and enforce mutual TLS on the internal hops. | DevOps | Certificates and a domain or service mesh. |
| Put the internal services behind a network policy that the browser cannot reach at all. | DevOps | The production hosting platform. |
| Add rate limiting that is shared across aggregator instances rather than per process. | Backend | The aggregator being deployed at more than one replica. |
| Replace the mock gateway with the real Stripe integration and run it against a Stripe test account. | Backend | Stripe test account and `STRIPE_SECRET_KEY`. |
| Add webhook handling and reconciliation for gateway calls that time out. | Backend | A queue and a retry policy. |
| Move the payment write path to a serialisable transaction with explicit row locking. | Backend | A throughput measurement that justifies the change. |
| Add audit logging for privileged actions, and separate the admin role from day-to-day use. | Backend | An audit retention policy from the client. |
| Automated migration for all three services in the deploy pipeline, with a rollback path. | DevOps | The CI pipeline being extended. |
| Centralised logging, metrics and tracing across the services. | DevOps | A logging and metrics backend. |
| Dependency scanning, container image scanning and a dependency update policy. | DevOps | The CI pipeline being extended. |
| Load and soak testing against the payment path. | QA | A production-like environment. |
| A data retention and deletion policy for transactions and events. | Backend | Client and legal input. |
| Backup and restore procedure for `identity_db` and `payment_db`, with a restore test. | DevOps | A backup target and a retention window. |
| Incident runbook for the failure modes: declined cards, gateway timeouts, database failover. | Backend, DevOps | The monitoring stack. |

## Demo build, not a production system

This repository is a demonstration. It is built to make one design decision
legible: where a request enters the system and who is allowed to call what.
Everything in it is sized for that purpose.

What that means concretely:

| Area | Demo behaviour | What it would be in production |
|---|---|---|
| Token signing | HS256 with a shared secret held in a local environment file. | RS256 with a published JWKS. No shared secret exists. |
| Internal security | The internal services are protected by not being reachable from the browser. Nothing else is in place. | Mutual TLS on every internal hop, plus network policy and workload identity. |
| Transactions | A single row write per payment, with a unique constraint doing the duplicate protection. | Explicit serialisable transactions and row locking, under real write contention. |
| Retries | Retries are in-process, with exponential backoff and a per-process circuit breaker. | A shared breaker state, plus a durable retry queue for gateway calls that time out. |
| Gateway | A local mock on `:3003` with three test cards. | The real Stripe API, with webhook reconciliation and idempotent event handling. |
| Rate limiting | Per-process, coarse. | Shared, tiered, keyed on the authenticated customer. |
| Observability | A request id in every response and every log line. | Centralised logs, metrics, traces and alerting. |
| Data | Seeded by hand, with no retention policy. | Retention, deletion and backup policies agreed with the client. |
| Currency | `currency` is a stored three-letter code. No conversion, no rounding policy. | An FX feed, a rounding policy and a presentment-currency decision. |
| Roles | Three roles exist in the data and in the RBAC table. There is no admin console. | An admin surface, an audit trail for privileged actions, and separation of duties. |

The order to take these on is the order of the go-live checklist, with the
token signing model and the internal network boundary first. Both change the
shape of the code, and both are cheaper to change before the services carry
real traffic than after.
