# 04 — Data Model

PostgreSQL 16 on `:5432` runs one container and hosts two databases. `identity_db` is owned by the
identity service, `payment_db` is owned by the payment service. The aggregator has no schema at
all.

Related documents: [API contracts](03-api-contracts.md) · [Security](05-security.md) ·
[Idempotency](06-idempotency.md)

---

## 1. Database ownership

| Database | Owner service | Tables | Read by |
|---|---|---|---|
| `identity_db` | identity-service (`:3001`) | `users`, `refresh_tokens` | identity-service only |
| `payment_db` | payment-service (`:3002`) | `transactions`, `transaction_events` | payment-service only |

The aggregator talks to both services over HTTP and holds no database connection. It has no
schema, no tables and no migrations. If it had one, it would become the place where a
cross-domain join happens, and a schema that two owners share is a schema nobody owns.

---

## 2. `identity_db`

### 2.1 Entity diagram

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "issues"
    users {
        uuid id PK
        citext email UK
        text password_hash
        text full_name
        text role
        text status
        timestamptz created_at
        timestamptz updated_at
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }
```

### 2.2 `users`

| Column | Type | Null | Default | Constraint / index | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | no | — | Primary key | Generated with `gen_random_uuid()`. Equal to the `sub` claim of the user's tokens. |
| `email` | `citext` | no | — | Unique | Case-insensitive text. The extension `citext` must be enabled. |
| `password_hash` | `text` | no | — | — | bcrypt, cost 12. The plaintext password is never stored. |
| `full_name` | `text` | no | — | — | Display name. Returned as `name` in API responses. |
| `role` | `text` | no | — | `CHECK (role IN ('customer','agent','admin'))`, indexed | One of `customer`, `agent`, `admin`. |
| `status` | `text` | no | `'active'` | `CHECK (status IN ('active','suspended'))` | `suspended` users cannot sign in. |
| `created_at` | `timestamptz` | no | `now()` | — | Row creation time. |
| `updated_at` | `timestamptz` | no | `now()` | — | Updated on every write. |

```sql
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE identity_db.users (
    id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    email         citext      NOT NULL UNIQUE,
    password_hash text        NOT NULL,
    full_name     text        NOT NULL,
    role          text        NOT NULL,
    status        text        NOT NULL DEFAULT 'active',
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT users_role_check   CHECK (role   IN ('customer', 'agent', 'admin')),
    CONSTRAINT users_status_check CHECK (status IN ('active', 'suspended'))
);

CREATE INDEX users_role_idx ON identity_db.users (role);
```

### 2.3 `refresh_tokens`

| Column | Type | Null | Default | Constraint / index | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | no | — | Primary key | Generated with `gen_random_uuid()`. |
| `user_id` | `uuid` | no | — | Foreign key to `users(id)`, `ON DELETE CASCADE`, indexed | Owning user. Deleting the user deletes the tokens. |
| `token_hash` | `text` | no | — | Unique | SHA-256 hex digest of the token. The token itself is never stored. |
| `expires_at` | `timestamptz` | no | — | Indexed | Issue time plus 7 days. |
| `revoked_at` | `timestamptz` | yes | `NULL` | — | Set when the token is used for refresh (rotation) or on logout. `NULL` means active. |
| `created_at` | `timestamptz` | no | `now()` | — | Issue time. |

```sql
CREATE TABLE identity_db.refresh_tokens (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid        NOT NULL,
    token_hash  text        NOT NULL UNIQUE,
    expires_at  timestamptz NOT NULL,
    revoked_at  timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT refresh_tokens_user_id_fkey
        FOREIGN KEY (user_id) REFERENCES identity_db.users (id) ON DELETE CASCADE
);

CREATE INDEX refresh_tokens_user_id_idx      ON identity_db.refresh_tokens (user_id);
CREATE INDEX refresh_tokens_expires_at_idx   ON identity_db.refresh_tokens (expires_at);
```

---

## 3. `payment_db`

### 3.1 Entity diagram

```mermaid
erDiagram
    transactions ||--o{ transaction_events : "records"
    transactions {
        uuid id PK
        uuid user_id
        varchar idempotency_key
        varchar request_fingerprint
        bigint amount_cents
        char currency
        varchar status
        varchar card_brand
        varchar card_last4
        varchar gateway
        varchar gateway_ref
        varchar failure_code
        text failure_message
        timestamptz created_at
        timestamptz updated_at
    }
    transaction_events {
        uuid id PK
        uuid transaction_id FK
        varchar event_type
        jsonb payload
        timestamptz created_at
    }
```

### 3.2 `transactions`

| Column | Type | Null | Default | Constraint / index | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | no | — | Primary key | Generated with `gen_random_uuid()`. |
| `user_id` | `uuid` | no | — | Indexed | The account charged. Taken from the verified token, never from an unverified request field. |
| `idempotency_key` | `varchar(128)` | no | — | Unique together with `user_id` | The client's UUIDv4. A manual retry reuses it. |
| `request_fingerprint` | `varchar(64)` | no | — | — | SHA-256 hex digest of `{amountCents}:{currency}:{cardToken}`. |
| `amount_cents` | `bigint` | no | — | `CHECK (amount_cents > 0)` | Integer minor units. |
| `currency` | `char(3)` | no | — | — | ISO-4217 alphabetic code, uppercase. |
| `status` | `varchar(16)` | no | — | `CHECK (status IN ('PENDING','SUCCEEDED','FAILED'))` | State machine in section 5. |
| `card_brand` | `varchar(24)` | yes | `NULL` | — | e.g. `visa`. Never the PAN. |
| `card_last4` | `varchar(4)` | yes | `NULL` | — | Last four digits only. |
| `gateway` | `varchar(32)` | no | `'mock-stripe'` | — | `mock-stripe` in the demo, `stripe` in production. |
| `gateway_ref` | `varchar(64)` | yes | `NULL` | — | The gateway intent id, e.g. `pi_mock_0001`. |
| `failure_code` | `varchar(48)` | yes | `NULL` | — | e.g. `card_declined`. Set only on `FAILED`. |
| `failure_message` | `text` | yes | `NULL` | — | Human-readable decline reason. Set only on `FAILED`. |
| `created_at` | `timestamptz` | no | `now()` | Indexed, descending, with `user_id` | Row creation time. |
| `updated_at` | `timestamptz` | no | `now()` | — | Updated on every status change. |

The `description` sent by the client is not a column on this table. It is carried in the
`payment_started` event payload, so the audit trail keeps it without the current-state row
growing a field that is never queried.

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE payment_db.transactions (
    id                  uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             uuid         NOT NULL,
    idempotency_key     varchar(128) NOT NULL,
    request_fingerprint varchar(64)  NOT NULL,
    amount_cents        bigint       NOT NULL,
    currency            char(3)      NOT NULL,
    status              varchar(16)  NOT NULL,
    card_brand          varchar(24),
    card_last4          varchar(4),
    gateway             varchar(32)  NOT NULL DEFAULT 'mock-stripe',
    gateway_ref         varchar(64),
    failure_code        varchar(48),
    failure_message     text,
    created_at          timestamptz  NOT NULL DEFAULT now(),
    updated_at          timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT transactions_amount_cents_check CHECK (amount_cents > 0),
    CONSTRAINT transactions_status_check
        CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED')),
    CONSTRAINT transactions_user_id_idempotency_key_key
        UNIQUE (user_id, idempotency_key)
);

CREATE INDEX transactions_user_id_created_at_idx
    ON payment_db.transactions (user_id, created_at DESC);
```

The `UNIQUE (user_id, idempotency_key)` constraint is the enforcement point for idempotency. It
is what makes a second concurrent insert with the same key fail, and it is what the payment
service catches to decide between a replay and a `409`. See
[Idempotency](06-idempotency.md).

### 3.3 `transaction_events`

| Column | Type | Null | Default | Constraint / index | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | no | — | Primary key | Generated with `gen_random_uuid()`. |
| `transaction_id` | `uuid` | no | — | Foreign key to `transactions(id)`, `ON DELETE CASCADE` | Owning transaction. |
| `event_type` | `varchar(32)` | no | — | `CHECK (event_type IN ('payment_started','payment_succeeded','payment_failed','payment_replayed'))` | The event kind. |
| `payload` | `jsonb` | no | `'{}'` | — | Event-specific detail. Always an object, never null. |
| `created_at` | `timestamptz` | no | `now()` | — | Event time. |

```sql
CREATE TABLE payment_db.transaction_events (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id uuid        NOT NULL,
    event_type     varchar(32) NOT NULL,
    payload        jsonb       NOT NULL DEFAULT '{}',
    created_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT transaction_events_transaction_id_fkey
        FOREIGN KEY (transaction_id) REFERENCES payment_db.transactions (id) ON DELETE CASCADE,
    CONSTRAINT transaction_events_event_type_check
        CHECK (event_type IN ('payment_started', 'payment_succeeded', 'payment_failed', 'payment_replayed'))
);

CREATE INDEX transaction_events_transaction_id_created_at_idx
    ON payment_db.transaction_events (transaction_id, created_at);
```

---

## 4. The append-only rule

`transaction_events` is append-only. Rows are inserted and never updated or deleted by the
application. The only path that removes an event row is the `ON DELETE CASCADE` on its parent
transaction, which fires when a transaction row is itself deleted.

Why:

- The event trail is the audit record of a money movement. An event that can be edited is not
  evidence of anything.
- The trail is what proves a replay happened. When a repeated `Idempotency-Key` arrives, the
  `payment_replayed` event is the record that the second attempt did not move money.
- History should not change when the current state does. The `transactions` row holds the state
  that the product reads; the events hold the order in which that state was reached. Rewriting
  events would destroy the ordering guarantee.
- Debugging a charge is a question about what happened and when. Append-only answers it with a
  simple ordered scan and no joins against a mutable timeline.

Enforcement in practice: the payment service exposes no update or delete path for events, its
repository has only an `insert` and a `select`, and the database role used by the service is not
granted `UPDATE` or `DELETE` on this table. See the hardening checklist in
[Security](05-security.md).

---

## 5. Transaction state machine

```mermaid
stateDiagram-v2
    [*] --> PENDING : insert row / payment_started
    PENDING --> SUCCEEDED : gateway succeeded
    PENDING --> FAILED : gateway declined or errored
    SUCCEEDED --> [*] : terminal
    FAILED --> [*] : terminal
```

| From | To | Trigger | Row changes | Event row appended |
|---|---|---|---|---|
| – | `PENDING` | A new payment request with a key that is not yet stored. | `transactions` row inserted with `status = 'PENDING'`, `gateway = 'mock-stripe'`, no `gateway_ref`. | `payment_started` |
| `PENDING` | `SUCCEEDED` | The gateway reports success. | `status` set to `SUCCEEDED`, `card_brand`, `card_last4` and `gateway_ref` written, `updated_at` refreshed. `failure_code` and `failure_message` stay null. | `payment_succeeded` |
| `PENDING` | `FAILED` | The gateway declines, or the gateway call fails after all retries. | `status` set to `FAILED`, `failure_code` and `failure_message` written, `updated_at` refreshed. `gateway_ref` is written when the gateway did return an intent. | `payment_failed` |
| any | any (unchanged) | A repeated `Idempotency-Key` with a matching fingerprint. | No change to the `transactions` row. | `payment_replayed` |

Both `SUCCEEDED` and `FAILED` are terminal. A `SUCCEEDED` transaction is never charged again. A
`FAILED` transaction is never retried under the same key either — a retry with the same key
replays the failure, and a genuine second attempt must use a new key. The state machine is
enforced by the `CHECK` constraint on `status` and by the payment service's update statements,
which only ever move a row from `PENDING` to a terminal state.

---

## 6. Seed data

### 6.1 Users

| Email | Password | Role | Status |
|---|---|---|---|
| `dana@example.com` | `Password123!` | `customer` | `active` |
| `sam@example.com` | `Password123!` | `agent` | `active` |
| `admin@example.com` | `Password123!` | `admin` | `active` |

The password hash is bcrypt at cost 12. The script below uses `pgcrypto`'s `gen_salt('bf', 12)`,
which produces the same cost and a hash the login route accepts.

```sql
INSERT INTO identity_db.users (id, email, password_hash, full_name, role, status)
VALUES
    ('11111111-1111-4111-8111-111111111111',
     'dana@example.com',
     crypt('Password123!', gen_salt('bf', 12)),
     'Dana Customer',
     'customer',
     'active'),
    ('22222222-2222-4222-8222-222222222222',
     'sam@example.com',
     crypt('Password123!', gen_salt('bf', 12)),
     'Sam Agent',
     'agent',
     'active'),
    ('33333333-3333-4333-8333-333333333333',
     'admin@example.com',
     crypt('Password123!', gen_salt('bf', 12)),
     'Admin User',
     'admin',
     'active');
```

### 6.2 Dana's historical transactions

Three transactions for `dana@example.com`: two `SUCCEEDED` and one `FAILED`.

| Transaction id | Amount | Currency | Status | Card | Gateway ref | Failure | Created |
|---|---|---|---|---|---|---|---|
| `a1111111-1111-4111-8111-111111111111` | 2599 | USD | `SUCCEEDED` | visa / 4242 | `pi_mock_0001` | – | 2026-11-04 |
| `a2222222-2222-4222-8222-222222222222` | 4500 | USD | `SUCCEEDED` | mastercard / 4444 | `pi_mock_0002` | – | 2026-11-12 |
| `a3333333-3333-4333-8333-333333333333` | 1200 | USD | `FAILED` | visa / 4242 | `pi_mock_0003` | `card_declined` / "The card was declined." | 2026-11-21 |

```sql
INSERT INTO payment_db.transactions
    (id, user_id, idempotency_key, request_fingerprint, amount_cents, currency, status,
     card_brand, card_last4, gateway, gateway_ref, failure_code, failure_message,
     created_at, updated_at)
VALUES
    ('a1111111-1111-4111-8111-111111111111',
     '11111111-1111-4111-8111-111111111111',
     'seed-0001-0000-4000-8000-000000000001',
     '2b7a1e4f6d3c9a05e8f1b2c4d6e8a0b2c4d6e8f0a1b3c5d7e9f0a1b2c3d4e5f6',
     2599, 'USD', 'SUCCEEDED',
     'visa', '4242', 'mock-stripe', 'pi_mock_0001', NULL, NULL,
     '2026-11-04T10:15:00Z', '2026-11-04T10:15:01Z'),
    ('a2222222-2222-4222-8222-222222222222',
     '11111111-1111-4111-8111-111111111111',
     'seed-0002-0000-4000-8000-000000000002',
     '7c9e2a5b8d1f4c03a6e9b2d5f8a1c4e7b0d3f6a9c2e5b8d1f4a7c0e3b6d9f2a5',
     4500, 'USD', 'SUCCEEDED',
     'mastercard', '4444', 'mock-stripe', 'pi_mock_0002', NULL, NULL,
     '2026-11-12T14:42:00Z', '2026-11-12T14:42:01Z'),
    ('a3333333-3333-4333-8333-333333333333',
     '11111111-1111-4111-8111-111111111111',
     'seed-0003-0000-4000-8000-000000000003',
     'f4b8d1e7a3c6f9b2d5e8a1c4f7b0d3e6a9c2f5b8d1e4a7c0f3b6d9e2a5c8f1b4',
     1200, 'USD', 'FAILED',
     'visa', '4242', 'mock-stripe', 'pi_mock_0003',
     'card_declined', 'The card was declined.',
     '2026-11-21T09:05:00Z', '2026-11-21T09:05:01Z');
```

Each seeded transaction gets the same event trail a live transaction would have.

```sql
INSERT INTO payment_db.transaction_events (transaction_id, event_type, payload, created_at)
VALUES
    ('a1111111-1111-4111-8111-111111111111', 'payment_started',
     '{"amountCents":2599,"currency":"USD","cardToken":"tok_visa_4242","description":"Monthly premium"}',
     '2026-11-04T10:15:00Z'),
    ('a1111111-1111-4111-8111-111111111111', 'payment_succeeded',
     '{"gatewayRef":"pi_mock_0001","cardBrand":"visa","cardLast4":"4242"}',
     '2026-11-04T10:15:01Z'),

    ('a2222222-2222-4222-8222-222222222222', 'payment_started',
     '{"amountCents":4500,"currency":"USD","cardToken":"tok_mc_4444","description":"Annual fee"}',
     '2026-11-12T14:42:00Z'),
    ('a2222222-2222-4222-8222-222222222222', 'payment_succeeded',
     '{"gatewayRef":"pi_mock_0002","cardBrand":"mastercard","cardLast4":"4444"}',
     '2026-11-12T14:42:01Z'),

    ('a3333333-3333-4333-8333-333333333333', 'payment_started',
     '{"amountCents":1200,"currency":"USD","cardToken":"tok_visa_4242","description":"Top-up"}',
     '2026-11-21T09:05:00Z'),
    ('a3333333-3333-4333-8333-333333333333', 'payment_failed',
     '{"gatewayRef":"pi_mock_0003","failureCode":"card_declined","failureMessage":"The card was declined."}',
     '2026-11-21T09:05:01Z');
```

The seeded `request_fingerprint` values are placeholders for the SHA-256 of
`{amountCents}:{currency}:{cardToken}`. They do not have to match any card token, because the
seed data is never replayed through the idempotency path.

---

## 7. Why the two databases stay separate

| Reason | Effect |
|---|---|
| One owner per database. | Only the identity service holds credentials for `identity_db`, and only the payment service for `payment_db`. A compromise of one service does not reach the other domain. |
| Different lifecycles. | A schema change in one domain is applied without coordinating with the other. |
| Different sensitivity. | `identity_db` holds passwords and refresh tokens. `payment_db` holds money movement and card metadata. Isolating them limits the blast radius of a leaked backup or a stolen connection string. |
| No cross-database joins. | The aggregator composes data at the API layer instead of in SQL, which is why it needs no schema of its own. |

The cost of separation is that there is no single query that joins a user to their transactions.
The aggregator accepts that: the data sets are small, the fan-out is two calls, and the
alternative — one shared database with one shared owner — makes every deployment a coordinated
deployment.

The aggregator holds no database connection and no schema. It has no migrations, no Prisma client
and no repository. It is a stateless orchestrator: it verifies tokens, applies RBAC, calls the
services that own the data, and composes the response.

## 8. How the schema is held

Each service owns its schema and writes it in its own `prisma/schema.prisma`. The client is
generated from that file, so the column names in the code and the column names in the database
cannot drift apart. The generated client lives in the service's own `src/generated` folder, so
the identity service's client and the payment service's client never overwrite one another.

The layers above it are the same in both services:

| Layer | Job |
|---|---|
| Controller | Turns HTTP into a call and the result back into HTTP. |
| Service | The business rules: what is allowed, what happens next, what an error means. |
| Repository | All the database work. The only layer that knows how rows are stored. |
| Prisma client | The generated query layer, one per service. |

The layers that are not about the database are shared in the same way. The error type, the error envelope filter, the request id, the access-token issuer and verifier, the bearer-token guard and the configuration helpers live in `@demo/platform` and are imported by every service. The reasoning is in [ADR-0007](adr/0007-solid-dry-srp.md).

The CHECK constraints — on `role`, `status`, `amount_cents` and `event_type` — are written by
hand in the migration SQL rather than in the schema file, because Prisma cannot express them.
They are the last line of defence: the service checks the same rules, and the database refuses
anything that slips through.
