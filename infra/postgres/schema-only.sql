-- ===================================================================
-- The Primerica platform: databases and schema.
--
-- For a machine that has no `psql`. Everything here is plain SQL, so it
-- can be pasted into any PostgreSQL console — pgAdmin, DBeaver, Azure Data
-- Studio, or a web console.
--
-- Run it in three parts, in this order. The parts are separated on purpose:
--
--   PART 1   The role and the two databases.  -> run against "postgres"
--   PART 2   The identity schema.              -> run against "identity_db"
--   PART 3   The payment schema.               -> run against "payment_db"
--
-- Then, if you want the demo data:
--
--   PART 4   The demo customers and history.   -> seed-data.sql
--             run it twice: once against identity_db, once against payment_db
--
-- The service URLs, if they differ from the defaults, are in the service
-- .env files. The password below is the development default; change it if
-- the machine is not a development one.
-- ===================================================================


-- ===================================================================
-- PART 1 — the role and the two databases.
--
-- Connect to the "postgres" database as a superuser and run this.
--
-- IMPORTANT: `CREATE DATABASE` cannot run inside a transaction block. Most
-- consoles run a whole script in one transaction, so run the two
-- `CREATE DATABASE` statements ON THEIR OWN, one at a time. If a statement
-- answers "database already exists", that is fine — carry on.
--
-- If the machine already has a role you want to use, skip the role
-- statement, replace `primerica` below with that name, and give it
-- CREATEDB (or create the databases as a superuser and make it the owner).
-- ===================================================================

-- The role the three services connect as. It owns both databases.
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'primerica') THEN
        CREATE ROLE primerica LOGIN PASSWORD 'primerica' CREATEDB;
    END IF;
END
$$;

-- Run each of these on its own.
-- CREATE DATABASE identity_db OWNER primerica;
-- CREATE DATABASE payment_db  OWNER primerica;


-- ===================================================================
-- PART 2 — the identity schema.
--
-- Connect to "identity_db" and run this.
--
-- The two extensions come first: `citext` makes the email column
-- case-insensitive, and `pgcrypto` provides `gen_random_uuid()`.
-- ===================================================================

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" CITEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "users_role_check"   CHECK ("role"   IN ('customer', 'agent', 'admin')),
    CONSTRAINT "users_status_check" CHECK ("status" IN ('active', 'suspended'))
);

CREATE TABLE IF NOT EXISTS "refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "users"("email");
CREATE INDEX IF NOT EXISTS "users_role_idx" ON "users"("role");
CREATE UNIQUE INDEX IF NOT EXISTS "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");
CREATE INDEX IF NOT EXISTS "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");
CREATE INDEX IF NOT EXISTS "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'refresh_tokens_user_id_fkey'
    ) THEN
        ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey"
            FOREIGN KEY ("user_id") REFERENCES "users"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END
$$;


-- ===================================================================
-- PART 3 — the payment schema.
--
-- Connect to "payment_db" and run this.
--
-- There is no extension to install here. The append-only rule is in the
-- application, not in the database: `transaction_events` rows are inserted
-- and never updated or deleted by the service.
-- ===================================================================

CREATE TABLE IF NOT EXISTS "transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_fingerprint" VARCHAR(64) NOT NULL,
    "amount_cents" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" VARCHAR(16) NOT NULL,
    "card_brand" VARCHAR(24),
    "card_last4" VARCHAR(4),
    "gateway" VARCHAR(32) NOT NULL DEFAULT 'mock-stripe',
    "gateway_ref" VARCHAR(64),
    "failure_code" VARCHAR(48),
    "failure_message" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "transactions_amount_cents_check" CHECK ("amount_cents" > 0),
    CONSTRAINT "transactions_status_check" CHECK ("status" IN ('PENDING', 'SUCCEEDED', 'FAILED'))
);

CREATE TABLE IF NOT EXISTS "transaction_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "transaction_id" UUID NOT NULL,
    "event_type" VARCHAR(32) NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transaction_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "transaction_events_event_type_check" CHECK ("event_type" IN ('payment_started', 'payment_succeeded', 'payment_failed', 'payment_replayed'))
);

-- The enforcement point for duplicate protection. A second request with the
-- same one-time key for the same account hits this constraint and is
-- refused, so the card is never charged twice.
CREATE UNIQUE INDEX IF NOT EXISTS "transactions_user_id_idempotency_key_key"
    ON "transactions"("user_id", "idempotency_key");

CREATE INDEX IF NOT EXISTS "transactions_user_id_created_at_idx"
    ON "transactions"("user_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "transaction_events_transaction_id_created_at_idx"
    ON "transaction_events"("transaction_id", "created_at");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'transaction_events_transaction_id_fkey'
    ) THEN
        ALTER TABLE "transaction_events" ADD CONSTRAINT "transaction_events_transaction_id_fkey"
            FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END
$$;
