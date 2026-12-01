# 08 - Local development

This guide takes a new laptop from nothing to a running stack, and then to a
ten-minute demo you can walk a client through. It assumes a demo build: one
Postgres container, three NestJS services, a mocked Stripe gateway and a React
web app, all running on localhost.

The rest of the design record lives in [the overview](00-overview.md) and
[the project plan](10-project-plan.md). The repository entry point is the
[README](../README.md).

## Contents

| Section | What it covers |
|---|---|
| [Prerequisites](#prerequisites) | Tools, versions and how to check them |
| [Repository layout](#repository-layout) | What lives in each directory |
| [Environment variables](#environment-variables) | One table per service |
| [Bringing the stack up](#bringing-the-stack-up) | Docker Compose and start order |
| [Database setup](#database-setup) | Database creation, migrations and seed data |
| [Running the services](#running-the-services) | One command per service |
| [Running the web app](#running-the-web-app) | The Vite dev server |
| [Verifying the stack](#verifying-the-stack) | Health checks and one end-to-end curl |
| [Ten-minute demo script](#ten-minute-demo-script) | A timed walkthrough |
| [Common problems](#common-problems) | Symptoms, causes and fixes |

## Prerequisites

| Tool | Version | Why it is needed | How to check it |
|---|---|---|---|
| Node.js | 20 LTS | Runs NestJS 10, the Vite 5 dev server and the build scripts. Node 18 or newer works. | `node -v` |
| npm | 10 (bundled with Node 20) | The repo is an npm workspaces monorepo. One install at the root covers every workspace. | `npm -v` |
| Docker Desktop | 4.x, with Compose v2 | Runs the Postgres 16 container and the mock gateway. Compose v2 is the `docker compose` command, not `docker-compose`. | `docker compose version` |
| Git | 2.30 or newer | Cloning the repo. | `git --version` |
| curl | 7.70 or newer | The smoke tests in [Verifying the stack](#verifying-the-stack). | `curl --version` |
| jq | 1.6 or newer | Extracts the access token from the login response in the smoke test. Optional but convenient. | `jq --version` |
| psql | 16 client | Inspects the two databases directly when something looks wrong. The server itself runs in Docker. | `psql --version` |
| A modern browser | Chrome, Edge, Firefox or Safari | The React web app. | - |

If Docker is not available, Postgres 16 installed locally works too, but you
must create `identity_db` and `payment_db` yourself and update the
`DATABASE_URL` values.

## Repository layout

```
primerica-demo-project/
├─ apps/
│  ├─ aggregator-service/
│  ├─ identity-service/
│  ├─ payment-service/
│  └─ web/
├─ packages/
│  ├─ contracts/        shared DTOs, error envelope, JWT claim types
│  ├─ platform/         shared NestJS building blocks — errors, request ids, token rules
│  └─ mock-gateway/     the :3003 Stripe-shaped test double
├─ infra/
│  ├─ docker-compose.yml
│  └─ postgres/init/    init SQL creating identity_db and payment_db
├─ docs/
│  ├─ pdf/              the client-facing PDF pack (already exists)
│  └─ src/              the HTML sources those PDFs are generated from
└─ package.json         npm workspaces root
```

| Path | What lives there |
|---|---|
| `apps/aggregator-service` | The public-facing NestJS service on `:3000`. Auth gate, fan-out to identity and payment, response envelopes, rate limiting. Owns no data. |
| `apps/identity-service` | NestJS service on `:3001`. Owns `identity_db`: users, password hashes, refresh tokens. Issues and verifies JWTs. |
| `apps/payment-service` | NestJS service on `:3002`. Owns `payment_db`: transactions and the append-only event trail. Calls the payment gateway. |
| `apps/web` | React 18 + Vite + TypeScript web app on `:5173`. Talks only to the aggregator. |
| `packages/contracts` | Shared TypeScript types: request and response DTOs, the error envelope, JWT claim types. Imported by all three services and by the web app. |
| `packages/mock-gateway` | The Stripe-shaped test double on `:3003`. Also deployed as its own Compose service. |
| `infra/docker-compose.yml` | The Postgres 16 container and the mock gateway service. |
| `infra/postgres/init` | Init SQL that creates `identity_db` and `payment_db` on first start of an empty Postgres volume. |
| `docs/pdf` | The client-facing PDF pack. Generated output, checked in. |
| `docs/src` | The HTML sources those PDFs are generated from, plus the build scripts. |
| `docs/adr` | Architecture decision records, one file per decision. |
| `package.json` | The npm workspaces root. `npm install` here installs every workspace. |

## Environment variables

Every service reads its configuration from the environment. There are no
configuration files to edit, and no secrets in the repository.

### Two rules that are easy to break

1. **`JWT_SECRET` must be byte-for-byte identical in all three services.** The
   aggregator forwards the customer's access token to identity and payment, and
   each of them verifies the signature locally with the same secret. If the
   values differ, the token is rejected with `401 UNAUTHENTICATED` at the first
   internal hop.
2. **`DATABASE_URL` differs per service, and each service may only use its own
   database.** Identity uses `identity_db`. Payment uses `payment_db`. A
   service pointed at the other's database is a configuration error, and the
   ownership boundary in the design is broken.

### Aggregator service (`apps/aggregator-service`)

| Variable | Purpose | Development value |
|---|---|---|
| `PORT` | Port the service binds to. | `3000` |
| `IDENTITY_BASE_URL` | Base URL of the identity service. | `http://localhost:3001` |
| `PAYMENT_BASE_URL` | Base URL of the payment service. | `http://localhost:3002` |
| `JWT_SECRET` | HS256 verification secret. Must match identity and payment. | `dev-only-shared-secret-change-me` |
| `IDENTITY_TIMEOUT_MS` | Deadline on a call to the identity service. | `3000` |
| `PAYMENT_TIMEOUT_MS` | Deadline on a call to the payment service. | `5000` |
| `IDENTITY_MAX_ATTEMPTS` | Most attempts per call to the identity service. | `3` |
| `PAYMENT_MAX_ATTEMPTS` | Most attempts per call to the payment service. | `3` |
| `RETRY_BACKOFF_BASE_MS` | The first backoff before a retry. It doubles each time. | `100` |
| `RETRY_BACKOFF_MAX_MS` | The ceiling on a backoff. | `2000` |
| `CIRCUIT_ERROR_THRESHOLD_PERCENTAGE` | The share of failures in the window that opens a circuit. | `50` |
| `CIRCUIT_VOLUME_THRESHOLD` | The calls in the window before the share is considered. | `5` |
| `CIRCUIT_ROLLING_COUNT_TIMEOUT_MS` | The window the share is measured over. | `10000` |
| `CIRCUIT_RESET_MS` | How long a circuit stays open before a probe goes through. | `30000` |
| `CORS_ALLOWED_ORIGINS` | Browser origins allowed to call the aggregator, comma separated. `CORS_ORIGIN` is accepted as a single-origin alias. `:5173` is the Vite dev server and `:4173` is the Vite preview server. | `http://localhost:5173,http://localhost:4173` |
| `RATE_LIMIT_ENABLED` | Whether the per-process rate limit is switched on. | `true` |
| `RATE_LIMIT_WINDOW_MS` | The window the limit is counted over. | `60000` |
| `RATE_LIMIT_MAX` | Requests per window per address, on the ordinary routes. | `120` |
| `AUTH_RATE_LIMIT_MAX` | Requests per window per address, on the sign-in routes. | `10` |

The aggregator issues no tokens, so it has no `JWT_TTL` or `REFRESH_TTL`. It
verifies the tokens it is given.

### Identity service (`apps/identity-service`)

| Variable | Purpose | Development value |
|---|---|---|
| `PORT` | Port the service binds to. | `3001` |
| `DATABASE_URL` | Postgres connection string for `identity_db`. | `postgres://primerica:primerica@localhost:5432/identity_db` |
| `JWT_SECRET` | HS256 signing secret. Must match the aggregator. | `dev-only-shared-secret-change-me` |
| `JWT_TTL` | Access token lifetime. | `15m` |
| `REFRESH_TTL` | Refresh token lifetime. | `7d` |
| `BCRYPT_ROUNDS` | Password hashing cost factor. | `12` |

### Payment service (`apps/payment-service`)

| Variable | Purpose | Development value |
|---|---|---|
| `PORT` | Port the service binds to. | `3002` |
| `DATABASE_URL` | Postgres connection string for `payment_db`. | `postgres://primerica:primerica@localhost:5432/payment_db` |
| `JWT_SECRET` | HS256 verification secret. Must match the aggregator. | `dev-only-shared-secret-change-me` |
| `GATEWAY_BASE_URL` | Base URL of the payment gateway. | `http://localhost:3003` |
| `GATEWAY_MODE` | Which `PaymentGateway` implementation to use: `mock` or `stripe`. | `mock` |
| `GATEWAY_TIMEOUT_MS` | Deadline for a call to the gateway. It is the budget for the whole call and the cap on one attempt. | `3000` |
| `GATEWAY_MAX_RETRIES` | Maximum retries after the first attempt. | `2` |
| `GATEWAY_BACKOFF_BASE_MS` | The first backoff before a retry. It doubles each time. | `250` |
| `GATEWAY_BACKOFF_MAX_MS` | The ceiling on a backoff. | `2000` |
| `CIRCUIT_ERROR_THRESHOLD_PERCENTAGE` | The share of failures in the window that opens a circuit. | `50` |
| `CIRCUIT_VOLUME_THRESHOLD` | The calls in the window before the share is considered. | `5` |
| `CIRCUIT_ROLLING_COUNT_TIMEOUT_MS` | The window the share is measured over. | `10000` |
| `CIRCUIT_RESET_MS` | How long a circuit stays open before a probe goes through. | `30000` |
| `STRIPE_SECRET_KEY` | API key for the real Stripe gateway. Unused in the demo. | unset |

### Web app (`apps/web`)

| Variable | Purpose | Development value |
|---|---|---|
| `VITE_API_BASE_URL` | Base URL of the aggregator's public API, including the version prefix. | `http://localhost:3000/api/v1` |
| `VITE_GATEWAY_BASE_URL` | Base URL of the mock gateway, for the one card tokenisation call. Empty by default: the call goes to the same origin as the app and the Vite server proxies it through to the gateway, so there is no CORS to configure. | empty |

### Web app build note

Vite inlines `VITE_`-prefixed variables at build time. The value has to be
present in the shell or in `apps/web/.env.local` before `npm run dev` starts.
Changing it later means restarting the dev server.

## Bringing the stack up

### What Compose runs

`infra/docker-compose.yml` defines two services:

| Service | Image or build | Port | What it does |
|---|---|---|---|
| `postgres` | `postgres:16` | `5432` | The database server. One container, two databases: `identity_db` and `payment_db`. Initialised from `infra/postgres/init`. |
| `mock-gateway` | Built from `packages/mock-gateway` | `3003` | The Stripe-shaped test double. |

The three NestJS services and the web app are **not** in Compose. They run
from your shell with `npm run start:dev`, so that the logs are in your
terminal and a restart is a keystroke.

### Order to start things in

1. Postgres, because the services connect on boot.
2. The mock gateway, because the payment service calls it.
3. The three NestJS services.
4. The web app, once the aggregator answers.

### Commands

```bash
# 1. From the repo root, install every workspace once.
npm install

# 2. Start Postgres and the mock gateway in the background.
docker compose -f infra/docker-compose.yml up -d postgres mock-gateway

# 3. Watch the logs while the database initialises.
docker compose -f infra/docker-compose.yml logs -f postgres
```

The first `up` on a fresh machine takes a few seconds while Postgres creates
the two databases. After that, the init scripts do not run again unless the
volume is removed.

## Database setup

### Creating the databases

`infra/postgres/init` contains the init SQL that Postgres runs the first time
the data volume is initialised. It creates both databases. Nothing else is
needed for a fresh checkout: run the `docker compose up` command above and
both databases exist.

To confirm:

```bash
docker compose -f infra/docker-compose.yml exec postgres \
  psql -U primerica -d postgres -c '\l'
```

`identity_db` and `payment_db` should both be listed.

### Running migrations

Each service owns its own schema and its own migrations. Identity migrations
touch `identity_db` only; payment migrations touch `payment_db` only. There is
no shared migration runner and no cross-service migration step.

Both services use [Prisma](https://www.prisma.io). Each one keeps its own
`schema.prisma` and generates its own client into its own folder, so the two
schemas never overwrite one another.

```bash
# Generate the clients. This runs on npm install.
npm run prisma:generate

# Identity service schema: users, refresh_tokens.
npm run prisma:deploy --workspace apps/identity-service

# Payment service schema: transactions, transaction_events.
npm run prisma:deploy --workspace apps/payment-service
```

`prisma:deploy` applies the migrations that are checked in. To change a
schema, edit the service's `prisma/schema.prisma` and run
`npm run prisma:migrate --workspace apps/<service>` to create a new migration.

The CHECK constraints on `role`, `status`, `amount_cents` and `event_type` are
written by hand in the migration SQL, because Prisma cannot express them in
the schema file.

### Applying the seed data

The seed creates three users and the historical transactions that make the
dashboard non-empty on first login.

```bash
npm run seed
```

That runs the identity seed and then the payment seed, in that order, because
the payment history references a user id that the identity seed creates.

| Seed user | Password | Role | Extra data |
|---|---|---|---|
| `dana@example.com` | `Password123!` | `customer` | 25 historical transactions, 22 `SUCCEEDED` and 3 `FAILED`, spread over the last seven months. Enough to page through. |
| `sam@example.com` | `Password123!` | `agent` | 6 historical transactions |
| `admin@example.com` | `Password123!` | `admin` | 4 historical transactions |
| `suspended@example.com` | `Password123!` | `customer` | None. The account is suspended, so signing in with it answers `403`. |

The payment seed is idempotent: it removes the rows it wrote on a previous
run and writes them again, so the demo data is always exactly what the seed
file describes.

To put the demo back to a known state after clicking around in the browser:

```bash
npm run seed:reset
```

That removes every transaction belonging to the four demo accounts — the ones
you made by clicking included — and writes the history again. It leaves the
customers alone.

To wipe everything, drop the two databases and start again from
[Creating the databases](#creating-the-databases). The seed expects empty
databases, so run it on a fresh pair rather than on top of an existing one.

## Running on another machine

To run the services on a machine that has Node and PostgreSQL but none of
this project, see [the target machine guide](../infra/SETUP-TARGET.md). It
covers creating the two databases, the environment files, the migrations,
the data and the four processes to start, and it comes with a script that
does steps 2 to 4 in one command:

```bash
./infra/setup-target.sh --db-host localhost --db-superuser postgres
```

## Running the services

Each service is a workspace with its own scripts. Open one terminal per
service, or run them in the background from one.

```bash
# Aggregator - the only public-facing service. Binds :3000.
npm run start:dev --workspace apps/aggregator-service

# Identity - internal. Binds :3001.
npm run start:dev --workspace apps/identity-service

# Payment - internal. Binds :3002.
npm run start:dev --workspace apps/payment-service
```

| Service | Port | Public or internal |
|---|---|---|
| `aggregator-service` | 3000 | Public. Serves `/api/v1`. |
| `identity-service` | 3001 | Internal. Serves `/internal/v1`. |
| `payment-service` | 3002 | Internal. Serves `/internal/v1`. |
| `web` | 5173 | Public. The browser app. |

Identity and payment are not reachable from the browser. They are protected by
the network boundary, not by a second credential.

## Running the web app

```bash
npm run dev --workspace apps/web
```

Vite serves the app on `http://localhost:5173` and hot-reloads on save. The app
calls only the aggregator, using `VITE_API_BASE_URL`
(`http://localhost:3000/api/v1`). The aggregator's `CORS_ALLOWED_ORIGINS` is
set to `http://localhost:5173,http://localhost:4173` so the browser accepts
the responses, and the mock gateway's is set to the same, because the card
tokenisation call is the one request the browser makes that does not go
through the aggregator.

`:5173` is the dev server and `:4173` is the preview server, which serves
the built app:

```bash
npm run build --workspace apps/web
npm run preview --workspace apps/web
```

Both origins have to be on the list, because the browser sends the origin it
was served from. If the browser console shows a CORS error, that origin is
not on the list.

## Verifying the stack

Run these in order. Each one checks one layer.

| # | Check | Command | Expected |
|---|---|---|---|
| 1 | Postgres is up | `docker compose -f infra/docker-compose.yml ps` | `postgres` shows `Up` |
| 2 | Both databases exist | `docker compose -f infra/docker-compose.yml exec postgres psql -U primerica -d postgres -c '\l'` | `identity_db` and `payment_db` listed |
| 3 | The mock gateway answers | `curl -s -X POST http://localhost:3003/v1/payment_intents -H 'Content-Type: application/json' -H 'Idempotency-Key: 00000000-0000-4000-8000-000000000001' -d '{"amount":1000,"currency":"usd","cardNumber":"4242424242424242"}'` | A body with `"status":"succeeded"` and the last four digits |
| 4 | The aggregator is up and enforcing auth | `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/v1/me` | `401` |
| 5 | The web app is serving | `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5173` | `200` |

### One curl that proves the whole chain

This logs in through the aggregator and then pays through the aggregator. It
touches identity (token issued), payment (transaction written) and the mock
gateway (card charged), in one sequence.

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"dana@example.com","password":"Password123!"}' \
  | jq -r '.data.accessToken')

curl -s -X POST http://localhost:3000/api/v1/payments \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"amountCents":2500,"currency":"usd","cardToken":"tok_4242424242424242"}'
```

The response is the aggregate envelope with a `SUCCEEDED` transaction under
`data.transaction`, and `"replayed": false` in `data`.

> The endpoint payloads in this repository are returned inside the aggregate
> envelope, under `data`. The aggregator is the only service that wraps
> responses; the internal services return plain payloads.

## Ten-minute demo script

Ten minutes, one customer, three services. The timings below are the ones to
hold to. Say what is on screen, not what is in the code.

**00:00 - Sign in**

- Do: Open `http://localhost:5173`, sign in as `dana@example.com` /
  `Password123!`.
- Say: "This is the only screen the browser ever talks to. Behind it there are
  three separate services, and I am going to show you each one. Sign-in goes
  through the aggregator on port 3000, which calls the identity service to
  check the password and issue a token."

**02:00 - The dashboard**

- Do: Show the dashboard with the profile and the recent transactions. Point
  at the three seeded rows: two succeeded, one failed.
- Say: "The aggregator holds nothing. It asked identity for who I am and
  payment for my transactions, and merged the two answers. There is no copy of
  my profile anywhere in the aggregator, so there is no stale copy to
  reconcile."

**04:00 - Make a payment**

- Do: Pay 25.00 USD with card `4242 4242 4242 4242`. Watch the transaction
  appear as succeeded.
- Say: "The browser generated a one-time key and sent it in the Idempotency-Key
  header. The payment service wrote a row with that key and a unique
  constraint behind it, then called the gateway. The card number never
  reaches our systems - only the token does."

**05:30 - Press Pay twice**

- Do: Pay again with the same amount and card. Then press the Retry button on
  the same attempt. Both return the same transaction, with `replayed: true`.
- Say: "This is the important one. The database, not the application code, is
  what prevents a double charge. The unique constraint on user and idempotency
  key makes the second attempt impossible. The browser kept the same key
  across the retry - that is the client's job."

**07:00 - The declined card**

- Do: Pay with `4000 0000 0000 0002`. Show the `PAYMENT_DECLINED` error with
  its code, then the failed transaction in the history.
- Say: "A decline is a normal outcome, not an exception. It has its own error
  code, it returns 402, and it is recorded as a failed transaction so it
  appears in the history. Nothing was charged."

**08:30 - The transaction history**

- Do: Show the list of transactions, and open one transaction to show its
  event trail.
- Say: "Every state change is an append-only event. Payment started, payment
  succeeded, payment replayed. The events table is insert-only, so the trail
  is a record of what happened rather than a guess about what happened."

**10:00 - Questions**

- Do: Open the browser network panel and show that the only host the browser
  contacted was port 3000.
- Say: "One entry point, one credential, one database constraint doing the
  real work. I have the architecture decision records here if you want to
  know why each of those choices was made."

## Common problems

| Symptom | Likely cause | Fix |
|---|---|---|
| `EADDRINUSE: address already in use :::3000` | Another process holds the port. A previous `npm run start:dev` is still running. | Find it with `lsof -i :3000` (macOS/Linux) or `netstat -ano \| findstr :3000` (Windows), then stop it. Check the same for 3001, 3002, 3003 and 5173. |
| `ECONNREFUSED 127.0.0.1:5432` | Postgres is not running, or is running inside Docker with its port not published. | `docker compose -f infra/docker-compose.yml up -d postgres`, then confirm with `docker compose -f infra/docker-compose.yml ps`. |
| `database "identity_db" does not exist` | The Postgres volume was created before the init SQL existed, so the init scripts never ran. They only run on first initialisation. | `docker compose -f infra/docker-compose.yml down -v` and `up -d postgres` again. This deletes all local data, so reseed afterwards with `npm run seed`. |
| `401 UNAUTHENTICATED` on an internal call, but the login worked | `JWT_SECRET` differs between the aggregator and the service that rejected the token. | Make the three `JWT_SECRET` values identical and restart all three services. |
| `401 TOKEN_EXPIRED` shortly after signing in | The access token lifetime is 15 minutes. | Use `POST /api/v1/auth/refresh` with the refresh token, or sign in again. |
| Browser console shows a CORS error | `CORS_ORIGIN` does not match the origin the browser is using, or the web app is served from a different port. | Set `CORS_ORIGIN=http://localhost:5173` on the aggregator and restart it. Check the app is on port 5173. |
| `502 UPSTREAM_ERROR` or `504 UPSTREAM_TIMEOUT` on a payment | The mock gateway is not running. | `docker compose -f infra/docker-compose.yml up -d mock-gateway`, then check `curl -s -X POST http://localhost:3003/v1/payment_intents -d '{"amount":1000,"currency":"usd","cardNumber":"4242424242424242"}' -H 'Content-Type: application/json'`. |
| The payment hangs for about three seconds and then fails | The gateway call timed out. The circuit breaker may also be open after 3 consecutive failures. | Check the mock gateway logs, then wait 30 seconds for the breaker to close. |
| `npm run prisma:deploy` says the schema does not exist | Migrations were never applied for that service. | Run the deploy command for that workspace, then the seed. |
| The dashboard is empty | The seed did not run, or only the identity seed ran. | Run `npm run seed` and reload. |
| The web app shows a network error but `curl` works | `VITE_API_BASE_URL` was set after the dev server started. Vite inlines it at start. | Set the variable, then restart the Vite dev server. |
