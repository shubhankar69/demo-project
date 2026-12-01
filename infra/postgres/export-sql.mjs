#!/usr/bin/env node
/**
 * Exports the schema and the demo data as raw SQL.
 *
 *   node infra/postgres/export-sql.mjs
 *
 * It writes two files:
 *
 *   infra/postgres/schema-only.sql   the two databases and their tables
 *   infra/postgres/seed-data.sql     the demo customers and their history
 *
 * The point is a machine that has no `psql` and no Node toolchain: the
 * files can be pasted into whatever console the PostgreSQL is reached
 * through.
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Client } from 'pg';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

const IDENTITY_URL =
  process.env.IDENTITY_DATABASE_URL ?? 'postgres://primerica:primerica@localhost:5432/identity_db';
const PAYMENT_URL =
  process.env.DATABASE_URL ?? 'postgres://primerica:primerica@localhost:5432/payment_db';

/** The same derivation the seed script uses, so the keys line up. */
function deterministicUuid(seed) {
  const hex = createHash('sha256').update(seed).digest('hex').slice(0, 32).split('');
  hex[12] = '4';
  hex[16] = ['8', '9', 'a', 'b'][Number.parseInt(hex[16], 16) % 4];
  const joined = hex.join('');
  return [
    joined.slice(0, 8),
    joined.slice(8, 12),
    joined.slice(12, 16),
    joined.slice(16, 20),
    joined.slice(20, 32),
  ].join('-');
}

/** A PostgreSQL literal, with the quoting done properly. */
function literal(value) {
  if (value === null || value === undefined) return 'NULL';
  return `'${String(value).replace(/'/g, "''")}'`;
}

/** How many days ago a row is, so the history stays relative to today. */
function daysAgo(date, now) {
  const days = (now.getTime() - new Date(date).getTime()) / 86_400_000;
  return Math.max(0, Math.round(days));
}

async function main() {
  const identity = new Client({ connectionString: IDENTITY_URL });
  await identity.connect();

  const users = await identity.query(
    'SELECT id, email, password_hash, full_name, role, status, created_at FROM users ORDER BY created_at',
  );

  await identity.end();

  const payment = new Client({ connectionString: PAYMENT_URL });
  await payment.connect();

  const userIds = users.rows.map((row) => row.id);
  const seededKeys = [];
  for (const id of userIds) {
    for (let index = 0; index < 40; index += 1) {
      seededKeys.push(deterministicUuid(`primerica-demo:${id}:${index}`));
    }
  }

  const transactions = await payment.query(
    `SELECT id, user_id, idempotency_key, request_fingerprint, amount_cents, currency, status,
            gateway, gateway_ref, card_brand, card_last4, failure_code, failure_message, created_at
       FROM transactions
      WHERE idempotency_key = ANY($1::text[])
      ORDER BY created_at DESC`,
    [seededKeys],
  );

  const events = await payment.query(
    `SELECT e.id, e.transaction_id, e.event_type, e.payload, e.created_at
       FROM transaction_events e
       JOIN transactions t ON t.id = e.transaction_id
      WHERE t.idempotency_key = ANY($1::text[])
      ORDER BY e.created_at ASC`,
    [seededKeys],
  );

  await payment.end();

  const now = new Date();

  // --- the data ------------------------------------------------------

  const userLines = users.rows.map(
    (row) =>
      `INSERT INTO users (id, email, password_hash, full_name, role, status, created_at, updated_at)
 VALUES (${literal(row.id)},
         ${literal(row.email)},
         ${literal(row.password_hash)},
         ${literal(row.full_name)},
         ${literal(row.role)},
         ${literal(row.status)},
         now() - interval '${daysAgo(row.created_at, now)} days',
         now() - interval '${daysAgo(row.created_at, now)} days');`,
  );

  const transactionLines = transactions.rows.map(
    (row) =>
      `INSERT INTO transactions (id, user_id, idempotency_key, request_fingerprint, amount_cents,
                              currency, status, gateway, gateway_ref, card_brand, card_last4,
                              failure_code, failure_message, created_at, updated_at)
 VALUES (${literal(row.id)},
         ${literal(row.user_id)},
         ${literal(row.idempotency_key)},
         ${literal(row.request_fingerprint)},
         ${Number(row.amount_cents)},
         ${literal(row.currency)},
         ${literal(row.status)},
         ${literal(row.gateway)},
         ${literal(row.gateway_ref)},
         ${literal(row.card_brand)},
         ${literal(row.card_last4)},
         ${literal(row.failure_code)},
         ${literal(row.failure_message)},
         now() - interval '${daysAgo(row.created_at, now)} days',
         now() - interval '${daysAgo(row.created_at, now)} days');`,
  );

  const eventLines = events.rows.map(
    (row) =>
      `INSERT INTO transaction_events (id, transaction_id, event_type, payload, created_at)
 VALUES (${literal(row.id)},
         ${literal(row.transaction_id)},
         ${literal(row.event_type)},
         ${literal(JSON.stringify(row.payload))}::jsonb,
         now() - interval '${daysAgo(row.created_at, now)} days');`,
  );

  writeFileSync(
    join(HERE, 'seed-identity.sql'),
    `-- ===================================================================
-- Demo customers for identity_db.
--
-- Run this AFTER schema-only.sql, connected to "identity_db".
--
-- The password for every one of them is "Password123!". The hash is a
-- bcrypt cost-12 hash, which is what the identity service expects.
--
-- The timestamps are relative to the moment you run this.
-- ===================================================================

${userLines.join('\n')}
`,
    'utf8',
  );

  writeFileSync(
    join(HERE, 'seed-payment.sql'),
    `-- ===================================================================
-- Demo transaction history for payment_db.
--
-- Run this AFTER schema-only.sql, connected to "payment_db".
--
-- ${transactions.rows.length} transactions for ${new Set(transactions.rows.map((r) => r.user_id)).size} accounts, with their event trails.
-- The user ids match the ones in seed-identity.sql, so the history belongs
-- to the demo customers.
--
-- The timestamps are relative to the moment you run this, so the history
-- always reads as "the last seven months" rather than as a fixed date.
-- ===================================================================

${transactionLines.join('\n')}

${eventLines.join('\n')}
`,
    'utf8',
  );

  console.log(
    `[export] ${users.rows.length} users, ${transactions.rows.length} transactions, ${events.rows.length} events`,
  );
  console.log(`[export] ${join(HERE, 'seed-identity.sql')}`);
  console.log(`[export] ${join(HERE, 'seed-payment.sql')}`);
}

main().catch((error) => {
  console.error('[export] failed', error);
  process.exit(1);
});
