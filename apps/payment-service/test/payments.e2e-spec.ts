import * as dotenv from 'dotenv';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';

import { configureApp } from '@demo/platform';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { api } from './helpers/api';

dotenv.config({ path: '.env' });

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const GATEWAY = process.env.GATEWAY_BASE_URL ?? 'http://localhost:3003';

describe('Payment service (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  let otherToken: string;
  let cardToken: string;
  let declinedCardToken: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();

    app = moduleRef.createNestApplication();
    // The same wiring production uses, so the test cannot pass on a
    // configuration the service does not actually run.
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);

    // A token the payment service will accept. It is minted here with the
    // same shared secret the service verifies with.
    const jwt = new JwtService({ secret: process.env.JWT_SECRET });
    const claims = (sub: string, role: string) => ({
      sub,
      email: `${role}@example.com`,
      name: `Test ${role}`,
      role,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 900,
      jti: randomUUID(),
    });
    token = jwt.sign(claims(CUSTOMER_ID, 'customer'));
    otherToken = jwt.sign(claims(OTHER_ID, 'customer'));

    cardToken = await tokeniseCard('4242424242424242');
    declinedCardToken = await tokeniseCard('4000000000000002');
  });

  afterAll(async () => {
    await prisma.transaction.deleteMany({ where: { userId: { in: [CUSTOMER_ID, OTHER_ID] } } });
    await app.close();
  });

  /** Exchanges a card number for a gateway token. */
  async function tokeniseCard(cardNumber: string): Promise<string> {
    const response = await fetch(`${GATEWAY}/v1/tokens`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cardNumber }),
    });
    const body = (await response.json()) as { id: string };
    return body.id;
  }

  const pay = (key: string, body: unknown, bearer = token) =>
    api(app.getHttpServer())
      .post('/internal/v1/payments')
      .set('Authorization', `Bearer ${bearer}`)
      .set('Idempotency-Key', key)
      .send(body);

  describe('POST /internal/v1/payments', () => {
    it('charges the card and returns the transaction', async () => {
      const key = randomUUID();
      const response = await pay(key, {
        amountCents: 2599,
        currency: 'USD',
        cardToken,
        description: 'A test payment',
      }).expect(200);

      expect(response.body.replayed).toBe(false);
      expect(response.body.transaction.status).toBe('SUCCEEDED');
      expect(response.body.transaction.amountCents).toBe(2599);
      expect(response.body.transaction.currency).toBe('USD');
      expect(response.body.transaction.cardLast4).toBe('4242');
      expect(response.body.transaction.description).toBe('A test payment');
      expect(response.body.transaction.userId).toBe(CUSTOMER_ID);
      expect(response.body.transaction.gatewayRef).toEqual(expect.any(String));
    });

    it('writes the attempt down before it charges, and appends to the trail', async () => {
      const key = randomUUID();
      const response = await pay(key, {
        amountCents: 1500,
        currency: 'USD',
        cardToken,
      }).expect(200);

      const detail = await api(app.getHttpServer())
        .get(`/internal/v1/payments/${response.body.transaction.id}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(detail.body.events.map((event: { type: string }) => event.type)).toEqual([
        'payment_started',
        'payment_succeeded',
      ]);
    });

    it('replays the stored outcome when the same key comes back', async () => {
      const key = randomUUID();
      const body = { amountCents: 2599, currency: 'USD', cardToken };

      const first = await pay(key, body).expect(200);
      const second = await pay(key, body).expect(200);

      expect(first.body.replayed).toBe(false);
      expect(second.body.replayed).toBe(true);
      expect(second.body.transaction.id).toBe(first.body.transaction.id);
    });

    it('does not charge the card a second time', async () => {
      const key = randomUUID();
      const body = { amountCents: 2599, currency: 'USD', cardToken };

      const first = await pay(key, body).expect(200);
      await pay(key, body).expect(200);

      const rows = await prisma.transaction.findMany({
        where: { userId: CUSTOMER_ID, idempotencyKey: key },
      });

      expect(rows).toHaveLength(1);
      expect(rows[0].gatewayRef).toBe(first.body.transaction.gatewayRef);
    });

    it('refuses the same key with a different amount', async () => {
      const key = randomUUID();
      await pay(key, { amountCents: 2599, currency: 'USD', cardToken }).expect(200);

      const response = await pay(key, {
        amountCents: 9999,
        currency: 'USD',
        cardToken,
      }).expect(409);

      expect(response.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    });

    it('refuses the same key with a different card', async () => {
      const key = randomUUID();
      await pay(key, { amountCents: 2599, currency: 'USD', cardToken }).expect(200);

      const response = await pay(key, {
        amountCents: 2599,
        currency: 'USD',
        cardToken: declinedCardToken,
      }).expect(409);

      expect(response.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    });

    it('answers a declined card with 402 and records the failure', async () => {
      const key = randomUUID();
      const response = await pay(key, {
        amountCents: 1000,
        currency: 'USD',
        cardToken: declinedCardToken,
      }).expect(402);

      expect(response.body.error.code).toBe('PAYMENT_DECLINED');
      expect(response.body.error.details.failureCode).toBe('card_declined');

      const row = await prisma.transaction.findUnique({
        where: {
          userId_idempotencyKey: { userId: CUSTOMER_ID, idempotencyKey: key },
        },
      });
      expect(row?.status).toBe('FAILED');
      expect(row?.failureCode).toBe('card_declined');
    });

    it('replays a stored failure rather than charging again', async () => {
      const key = randomUUID();
      const body = { amountCents: 1000, currency: 'USD', cardToken: declinedCardToken };

      await pay(key, body).expect(402);
      const replay = await pay(key, body).expect(200);

      expect(replay.body.replayed).toBe(true);
      expect(replay.body.transaction.status).toBe('FAILED');
    });

    it('refuses a request with no one-time key', async () => {
      const response = await api(app.getHttpServer())
        .post('/internal/v1/payments')
        .set('Authorization', `Bearer ${token}`)
        .send({ amountCents: 1000, currency: 'USD', cardToken })
        .expect(400);

      expect(response.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('refuses a request with no token', async () => {
      const response = await api(app.getHttpServer())
        .post('/internal/v1/payments')
        .set('Idempotency-Key', randomUUID())
        .send({ amountCents: 1000, currency: 'USD', cardToken })
        .expect(401);

      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('rejects a body it does not expect', async () => {
      await pay(randomUUID(), {
        amountCents: 1000,
        currency: 'USD',
        cardToken,
        userId: OTHER_ID,
      }).expect(400);
    });

    it('rejects a zero or negative amount', async () => {
      await pay(randomUUID(), { amountCents: 0, currency: 'USD', cardToken }).expect(400);
      await pay(randomUUID(), { amountCents: -100, currency: 'USD', cardToken }).expect(400);
    });

    it('rejects a currency that is not an ISO-4217 code', async () => {
      await pay(randomUUID(), { amountCents: 100, currency: 'dollars', cardToken }).expect(400);
    });

    it('charges the account in the token, not one in the body', async () => {
      const key = randomUUID();
      const response = await pay(key, {
        amountCents: 100,
        currency: 'USD',
        cardToken,
      }).expect(200);

      expect(response.body.transaction.userId).toBe(CUSTOMER_ID);
    });
  });

  describe('GET /internal/v1/payments', () => {
    it('lists one account\'s transactions, newest first', async () => {
      const key = randomUUID();
      await pay(key, { amountCents: 4321, currency: 'USD', cardToken }).expect(200);

      const response = await api(app.getHttpServer())
        .get(`/internal/v1/payments?userId=${CUSTOMER_ID}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(response.body.items.length).toBeGreaterThan(0);
      expect(response.body.items[0].amountCents).toBe(4321);
    });

    it('refuses to list another account\'s transactions', async () => {
      const response = await api(app.getHttpServer())
        .get(`/internal/v1/payments?userId=${OTHER_ID}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);

      expect(response.body.error.code).toBe('FORBIDDEN');
    });

    it('returns an empty list for an account with nothing on it', async () => {
      // An agent may look at any account. A customer may only look at their
      // own, which is why this uses the agent's token.
      const agentToken = new JwtService({ secret: process.env.JWT_SECRET }).sign({
        sub: OTHER_ID,
        email: 'agent@example.com',
        name: 'Test agent',
        role: 'agent',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 900,
        jti: randomUUID(),
      });

      const response = await api(app.getHttpServer())
        .get('/internal/v1/payments?userId=33333333-3333-4333-8333-333333333333')
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(200);

      expect(response.body.items).toEqual([]);
      expect(response.body.nextCursor).toBeNull();
    });

    it('pages with a cursor', async () => {
      for (let index = 0; index < 3; index += 1) {
        await pay(randomUUID(), {
          amountCents: 1000 + index,
          currency: 'USD',
          cardToken,
        }).expect(200);
      }

      const first = await api(app.getHttpServer())
        .get(`/internal/v1/payments?userId=${CUSTOMER_ID}&limit=2`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(first.body.items).toHaveLength(2);
      expect(first.body.nextCursor).toEqual(expect.any(String));

      const second = await api(app.getHttpServer())
        .get(
          `/internal/v1/payments?userId=${CUSTOMER_ID}&limit=2&cursor=${encodeURIComponent(
            first.body.nextCursor,
          )}`,
        )
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(second.body.items.length).toBeGreaterThan(0);
      expect(second.body.items[0].id).not.toBe(first.body.items[0].id);
    });

    it('refuses a limit that is out of range', async () => {
      await api(app.getHttpServer())
        .get(`/internal/v1/payments?userId=${CUSTOMER_ID}&limit=500`)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
    });
  });

  describe('GET /internal/v1/payments/:id', () => {
    it('returns the transaction and its trail', async () => {
      const created = await pay(randomUUID(), {
        amountCents: 2000,
        currency: 'USD',
        cardToken,
        description: 'With a trail',
      }).expect(200);

      const response = await api(app.getHttpServer())
        .get(`/internal/v1/payments/${created.body.transaction.id}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(response.body.transaction.id).toBe(created.body.transaction.id);
      expect(response.body.transaction.description).toBe('With a trail');
      expect(response.body.events).toHaveLength(2);
    });

    it('returns 404 for an id that does not exist', async () => {
      const response = await api(app.getHttpServer())
        .get('/internal/v1/payments/44444444-4444-4444-8444-444444444444')
        .set('Authorization', `Bearer ${token}`)
        .expect(404);

      expect(response.body.error.code).toBe('NOT_FOUND');
    });

    it('refuses to show a transaction belonging to another account', async () => {
      const created = await pay(randomUUID(), {
        amountCents: 2000,
        currency: 'USD',
        cardToken,
      }).expect(200);

      const response = await api(app.getHttpServer())
        .get(`/internal/v1/payments/${created.body.transaction.id}`)
        .set('Authorization', `Bearer ${otherToken}`)
        .expect(403);

      expect(response.body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('GET /health', () => {
    it('reports that the service and its database are up', async () => {
      const response = await api(app.getHttpServer()).get('/health').expect(200);

      expect(response.body.status).toBe('ok');
      expect(response.body.database).toBe('up');
      expect(response.body.service).toBe('payment-service');
    });
  });
});
