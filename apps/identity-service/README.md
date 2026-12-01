# Identity service

The authority on customers. It issues and verifies the access token, owns the
customer records, and keeps the refresh tokens.

- **Port:** 3001
- **Database:** `identity_db` — this service's alone
- **Framework:** NestJS on TypeScript
- **Design record:** [architecture](../../docs/01-architecture.md),
  [API contracts](../../docs/03-api-contracts.md),
  [data model](../../docs/04-data-model.md),
  [security](../../docs/05-security.md)

## What it does

| Route | Purpose |
|---|---|
| `POST /internal/v1/auth/token` | Exchanges email and password for an access token and a refresh token |
| `POST /internal/v1/auth/refresh` | Rotates a refresh token and issues a new pair |
| `POST /internal/v1/auth/logout` | Revokes a refresh token |
| `POST /internal/v1/auth/verify` | Verifies a Bearer token and returns the identity behind it |
| `GET /internal/v1/users/:id` | Returns a customer profile |
| `GET /health` | Reports whether the service and its database are up |

These routes are on the internal network. The browser cannot reach them — the
aggregator is the only caller.

## Running it

```bash
# From the repo root, once.
npm install

# The database has to exist first. With Docker:
docker compose -f infra/docker-compose.yml up -d postgres
# Or against a PostgreSQL already running on this machine:
psql -h localhost -U postgres -d postgres -f infra/postgres/provision-local.sql

# Create the schema and the demo customers.
npm run migration:run --workspace @demo/identity-service
npm run seed --workspace @demo/identity-service

# Start it.
npm run start:identity
```

Configuration is read from the environment — see `.env.example`. Copy it to
`.env` for local development. `JWT_SECRET` must be byte-for-byte identical in
the aggregator and the payment service.

## Tests

```bash
npm test --workspace @demo/identity-service    # unit
npm run test:e2e --workspace @demo/identity-service   # end to end, needs the database
node apps/identity-service/scripts/smoke.mjs   # against a running service
```

The end-to-end tests create and remove their own customers, so they do not
depend on the seed script and leave nothing behind.

## How the code is arranged

Every service in this repository is laid out the same way, and the reasoning is
in [ADR-0007](../../docs/adr/0007-solid-dry-srp.md).

| Layer | Job |
|---|---|
| Controller | Turns HTTP into a call and the result back into HTTP. Holds no rules. |
| Service | The business rules: what is allowed, what happens next, what an error means. |
| Repository | All the database work. The only layer that knows how rows are stored. |

The pieces that are the same in every service — the error type, the error
envelope filter, the request id, the access-token issuer and verifier, the
bearer-token guard, the configuration helpers — live in
[`@demo/platform`](../../packages/platform) and are imported, not copied.

Inside this service:

| Class | Responsibility |
|---|---|
| `AuthService` | The sign-in use cases: sign in, refresh, sign out, verify. |
| `CredentialsService` | Whether a password matches a stored hash. Nothing else. |
| `RefreshTokensService` | The refresh-token lifecycle: issue, find, revoke. |
| `UsersService` | Looking customers up and describing them. |
| `UsersRepository`, `RefreshTokensRepository` | All the database work. |

## The parts worth knowing

**One credential.** The customer's JWT is the only credential in the system.
The aggregator forwards the same token to this service, and the signature and
expiry are checked here, locally. There is no separate service-to-service key.

**Refresh tokens are stored hashed.** Only the SHA-256 digest goes in the
database, so a leaked dump yields nothing usable. The input is already
high-entropy random data, so a slow hash would buy nothing and would slow
every lookup.

**Refresh rotates.** Using a refresh token revokes it and issues a new one, so
a token is good for exactly one use. A replayed refresh token is rejected.

**A wrong email and a wrong password give the same answer,** and the same
amount of time, so the response does not reveal which addresses exist.
