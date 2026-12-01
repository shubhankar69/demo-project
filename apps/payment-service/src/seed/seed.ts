/**
 * Seeds the demo transaction history.
 *
 * Run with:  npm run seed --workspace @demo/payment-service
 * Reset with: npm run seed --workspace @demo/payment-service -- --reset
 *
 * The history belongs to the customers the identity service seeded, so the
 * script reads their ids out of `identity_db`. It is the only place the two
 * databases are read together — the services never are.
 *
 * The script is idempotent. It removes the rows it wrote on a previous run
 * and writes them again, so the demo data is always exactly what this file
 * describes and never drifts. Rows the demo made by hand are left alone.
 *
 * With `--reset` it removes every transaction belonging to the demo
 * accounts first, which is how you put the demo back to a known state after
 * clicking around in the browser.
 */
import * as dotenv from 'dotenv';
import { createHash } from 'node:crypto';
import { Client } from 'pg';

import { PrismaClient } from '../generated/client';

import { fingerprintOf } from '../payments/idempotency';

dotenv.config({ path: process.env.ENV_FILE ?? '.env' });

interface SeedTransaction {
  description: string;
  amountCents: number;
  currency: string;
  status: 'SUCCEEDED' | 'FAILED';
  cardBrand: string;
  cardLast4: string;
  failureCode?: string;
  failureMessage?: string;
  /** How many days ago the attempt happened. */
  daysAgo: number;
  /** The hour of day the attempt happened, in the server's own time. */
  hour: number;
}

interface SeedAccount {
  email: string;
  transactions: SeedTransaction[];
}

/**
 * The demo history.
 *
 * Three accounts, so the roles have something to show: a customer with a
 * long history, an agent with a handful, and an administrator with a few
 * large ones. The dates run backwards so the list reads newest first.
 */
const ACCOUNTS: SeedAccount[] = [
  {
    email: 'dana@example.com',
    transactions: [
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 89,
        hour: 9,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 61,
        hour: 10,
      },
      {
        description: 'Top-up',
        amountCents: 1200,
        currency: 'USD',
        status: 'FAILED',
        cardBrand: 'mastercard',
        cardLast4: '0002',
        failureCode: 'card_declined',
        failureMessage: 'The card was declined.',
        daysAgo: 58,
        hour: 18,
      },
      {
        description: 'Annual fee',
        amountCents: 4500,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 44,
        hour: 11,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'amex',
        cardLast4: '0005',
        daysAgo: 33,
        hour: 9,
      },
      {
        description: 'Seat upgrade',
        amountCents: 1500,
        currency: 'EUR',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 27,
        hour: 14,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 18,
        hour: 9,
      },
      {
        description: 'Gift card',
        amountCents: 5000,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'mastercard',
        cardLast4: '4444',
        daysAgo: 12,
        hour: 16,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 9,
        hour: 9,
      },
      {
        description: 'Consultation',
        amountCents: 12000,
        currency: 'GBP',
        status: 'SUCCEEDED',
        cardBrand: 'amex',
        cardLast4: '0005',
        daysAgo: 6,
        hour: 13,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'FAILED',
        cardBrand: 'visa',
        cardLast4: '0002',
        failureCode: 'card_declined',
        failureMessage: 'The card was declined.',
        daysAgo: 4,
        hour: 21,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 1,
        hour: 8,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 96,
        hour: 9,
      },
      {
        description: 'Seat upgrade',
        amountCents: 1500,
        currency: 'EUR',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 104,
        hour: 11,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 112,
        hour: 9,
      },
      {
        description: 'Top-up',
        amountCents: 1200,
        currency: 'USD',
        status: 'FAILED',
        cardBrand: 'mastercard',
        cardLast4: '0002',
        failureCode: 'card_declined',
        failureMessage: 'The card was declined.',
        daysAgo: 121,
        hour: 20,
      },
      {
        description: 'Consultation',
        amountCents: 12000,
        currency: 'GBP',
        status: 'SUCCEEDED',
        cardBrand: 'amex',
        cardLast4: '0005',
        daysAgo: 130,
        hour: 14,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 139,
        hour: 9,
      },
      {
        description: 'Annual fee',
        amountCents: 4500,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 148,
        hour: 10,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 157,
        hour: 9,
      },
      {
        description: 'Gift card',
        amountCents: 5000,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'mastercard',
        cardLast4: '4444',
        daysAgo: 166,
        hour: 17,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 175,
        hour: 9,
      },
      {
        description: 'Seat upgrade',
        amountCents: 1500,
        currency: 'EUR',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 184,
        hour: 13,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 193,
        hour: 9,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 202,
        hour: 9,
      },
    ],
  },
  {
    email: 'sam@example.com',
    transactions: [
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 40,
        hour: 9,
      },
      {
        description: 'Travel cover',
        amountCents: 7800,
        currency: 'EUR',
        status: 'SUCCEEDED',
        cardBrand: 'amex',
        cardLast4: '0005',
        daysAgo: 30,
        hour: 12,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'FAILED',
        cardBrand: 'visa',
        cardLast4: '0069',
        failureCode: 'expired_card',
        failureMessage: 'The card has expired.',
        daysAgo: 21,
        hour: 19,
      },
      {
        description: 'Seat upgrade',
        amountCents: 1500,
        currency: 'EUR',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 15,
        hour: 15,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 5,
        hour: 9,
      },
      {
        description: 'Equipment hire',
        amountCents: 2200,
        currency: 'GBP',
        status: 'SUCCEEDED',
        cardBrand: 'mastercard',
        cardLast4: '4444',
        daysAgo: 2,
        hour: 11,
      },
    ],
  },
  {
    email: 'admin@example.com',
    transactions: [
      {
        description: 'Platform fee',
        amountCents: 9900,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 35,
        hour: 10,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 20,
        hour: 9,
      },
      {
        description: 'Audit review',
        amountCents: 45000,
        currency: 'GBP',
        status: 'SUCCEEDED',
        cardBrand: 'amex',
        cardLast4: '0005',
        daysAgo: 10,
        hour: 14,
      },
      {
        description: 'Monthly premium',
        amountCents: 2599,
        currency: 'USD',
        status: 'SUCCEEDED',
        cardBrand: 'visa',
        cardLast4: '4242',
        daysAgo: 3,
        hour: 9,
      },
    ],
  },
];

/** Every key this script writes starts with this. */
const SEED_KEY_PREFIX = 'seed-';

/**
 * A UUID built from the seed, so the same row always gets the same key and
 * running the script twice does not create a second one.
 */
function deterministicUuid(seed: string): string {
  const hex = createHash('sha256').update(seed).digest('hex').slice(0, 32).split('');

  // Version 4 and the RFC 4122 variant, so it looks like every other id in
  // the system.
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

/** The moment the attempt happened. */
function momentOf(daysAgo: number, hour: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, 12, 0, 0);
  return date;
}

/** Finds the seeded customers in the identity database. */
async function findDemoCustomerIds(): Promise<Map<string, string>> {
  const identityUrl =
    process.env.IDENTITY_DATABASE_URL ??
    (process.env.DATABASE_URL ?? '').replace(/\/payment_db\b/, '/identity_db');

  const found = new Map<string, string>();

  if (!identityUrl) {
    return found;
  }

  const client = new Client({ connectionString: identityUrl });
  try {
    await client.connect();
    const result = await client.query<{ id: string; email: string }>(
      `SELECT id, email FROM users WHERE email = ANY($1::text[])`,
      [ACCOUNTS.map((account) => account.email)],
    );

    for (const row of result.rows) {
      found.set(row.email, row.id);
    }
  } finally {
    await client.end().catch(() => undefined);
  }

  return found;
}

async function seed(): Promise<void> {
  const prisma = new PrismaClient();
  const userIds = await findDemoCustomerIds();
  const reset = process.argv.includes('--reset');

  if (userIds.size === 0) {
    // eslint-disable-next-line no-console
    console.error(
      '[seed] could not find the demo customers in identity_db. Run the identity seed first.',
    );
    await prisma.$disconnect();
    process.exit(1);
  }

  try {
    for (const account of ACCOUNTS) {
      const userId = userIds.get(account.email);

      if (!userId) {
        // eslint-disable-next-line no-console
        console.warn(`[seed] ${account.email} is not in identity_db, skipping it`);
        continue;
      }

      // The keys this script owns. They are derived from the account and the
      // position, so they are the same on every run.
      const plannedKeys = account.transactions.map((_, index) =>
        deterministicUuid(`primerica-demo:${userId}:${index}`),
      );

      // The rows this script wrote on a previous run go first, so the demo
      // data is always exactly what this file describes. Rows made by hand in
      // the demo are left alone — unless the reset was asked for, which puts
      // the demo accounts back to a known state.
      const previous = await prisma.transaction.findMany({
        where: {
          userId,
          ...(reset
            ? {}
            : {
                OR: [
                  { idempotencyKey: { in: plannedKeys } },
                  { idempotencyKey: { startsWith: SEED_KEY_PREFIX } },
                ],
              }),
        },
        select: { id: true },
      });

      if (previous.length > 0) {
        await prisma.transaction.deleteMany({
          where: { id: { in: previous.map((row) => row.id) } },
        });
        // eslint-disable-next-line no-console
        console.log(`[seed] cleared ${previous.length} previous ${account.email} rows`);
      }

      for (const [index, entry] of account.transactions.entries()) {
        const idempotencyKey = deterministicUuid(`primerica-demo:${userId}:${index}`);
        const createdAt = momentOf(entry.daysAgo, entry.hour);
        const gatewayRef = `pi_mock_${String(index + 1).padStart(4, '0')}`;
        const cardToken = `tok_${entry.cardBrand}_${entry.cardLast4}`;

        const transaction = await prisma.transaction.create({
          data: {
            userId,
            idempotencyKey,
            // The same fingerprint the service would have computed, so the
            // seeded rows look like real ones.
            requestFingerprint: fingerprintOf({
              amountCents: entry.amountCents,
              currency: entry.currency,
              cardToken,
            }),
            amountCents: BigInt(entry.amountCents),
            currency: entry.currency,
            status: entry.status,
            gateway: 'mock-stripe',
            gatewayRef,
            cardBrand: entry.cardBrand,
            cardLast4: entry.cardLast4,
            failureCode: entry.failureCode ?? null,
            failureMessage: entry.failureMessage ?? null,
            createdAt,
          },
        });

        // The trail, in the order it happened.
        await prisma.transactionEvent.createMany({
          data: [
            {
              transactionId: transaction.id,
              eventType: 'payment_started',
              payload: {
                description: entry.description,
                amountCents: entry.amountCents,
                currency: entry.currency,
                idempotencyKey,
              },
              createdAt,
            },
            {
              transactionId: transaction.id,
              eventType:
                entry.status === 'SUCCEEDED' ? 'payment_succeeded' : 'payment_failed',
              payload: {
                gatewayRef,
                cardBrand: entry.cardBrand,
                cardLast4: entry.cardLast4,
                ...(entry.failureCode ? { failureCode: entry.failureCode } : {}),
              },
              createdAt: new Date(createdAt.getTime() + 1500),
            },
          ],
        });
      }

      // eslint-disable-next-line no-console
      console.log(
        `[seed] ${account.email}: ${account.transactions.length} transactions seeded`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('[seed] failed', error);
  process.exit(1);
});
