import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';

import { configureApp } from '@demo/platform';

import { AppModule } from '../src/app.module';
import { AppConfig, ConfigService } from '../src/config/config.service';
import { api } from './helpers/api';
import { StubService } from './helpers/stub-service';

const SECRET = 'a-test-secret';
const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const TRANSACTION_ID = '33333333-3333-4333-8333-333333333333';

const TRANSACTION = {
  id: TRANSACTION_ID,
  userId: CUSTOMER_ID,
  amountCents: 2599,
  currency: 'USD',
  status: 'SUCCEEDED',
  cardBrand: 'visa',
  cardLast4: '4242',
  description: 'Monthly premium',
  gateway: 'mock-stripe',
  gatewayRef: 'pi_mock_0001',
  failureCode: null,
  failureMessage: null,
  createdAt: '2026-11-30T09:41:00.000Z',
  updatedAt: '2026-11-30T09:41:00.000Z',
};

/** A configuration for the service under test. */
function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    port: 3000,
    jwtSecret: SECRET,
    identityBaseUrl: 'http://127.0.0.1:1',
    paymentBaseUrl: 'http://127.0.0.1:1',
    identityTimeoutMs: 1000,
    paymentTimeoutMs: 1000,
    identityMaxAttempts: 3,
    paymentMaxAttempts: 3,
    retryBackoffBaseMs: 10,
    retryBackoffMaxMs: 100,
    circuitErrorThresholdPercentage: 50,
    circuitVolumeThreshold: 5,
    circuitRollingCountTimeoutMs: 10_000,
    circuitResetMs: 30_000,
    corsOrigins: ['http://localhost:5173'],
    rateLimitEnabled: true,
    rateLimitWindowMs: 60_000,
    rateLimitMax: 1000,
    authRateLimitMax: 1000,
    nodeEnv: 'test',
    ...overrides,
  };
}

/** Boots the aggregator with a given configuration. */
async function boot(config: AppConfig): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue({ get: (key: keyof AppConfig) => config[key] })
    .compile();

  const app = moduleRef.createNestApplication();

  // The same wiring production uses, so the test cannot pass on a
  // configuration the service does not actually run.
  configureApp(app);
  await app.init();

  return app;
}

/** A token the aggregator will accept. */
function tokenFor(role: string, userId: string = CUSTOMER_ID): string {
  const jwt = new JwtService({ secret: SECRET });
  const now = Math.floor(Date.now() / 1000);

  return jwt.sign({
    sub: userId,
    email: `${role}@example.com`,
    name: `Test ${role}`,
    role,
    iat: now,
    exp: now + 900,
    jti: randomUUID(),
  });
}

describe('Aggregator service (e2e)', () => {
  let app: INestApplication;
  let identity: StubService;
  let payment: StubService;
  let identityUrl: string;
  let paymentUrl: string;
  let callLog: string[];
  let customerToken: string;
  let agentToken: string;

  beforeAll(async () => {
    callLog = [];

    identity = new StubService(callLog);
    payment = new StubService(callLog);

    identity
      .on('POST /internal/v1/auth/token', {
        body: {
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          expiresIn: 900,
          user: { id: CUSTOMER_ID, email: 'dana@example.com', name: 'Dana', role: 'customer' },
        },
      })
      .on('POST /internal/v1/auth/refresh', {
        body: { accessToken: 'access-token-2', refreshToken: 'refresh-token-2', expiresIn: 900 },
      })
      .on('POST /internal/v1/auth/logout', { status: 204 })
      .on('POST /internal/v1/auth/verify', {
        body: {
          userId: CUSTOMER_ID,
          email: 'dana@example.com',
          name: 'Dana',
          role: 'customer',
        },
      })
      .on(`GET /internal/v1/users/${CUSTOMER_ID}`, {
        body: {
          id: CUSTOMER_ID,
          email: 'dana@example.com',
          name: 'Dana',
          role: 'customer',
          status: 'active',
        },
      });

    payment
      .on('GET /internal/v1/payments', {
        body: { items: [TRANSACTION], nextCursor: null },
      })
      .on('POST /internal/v1/payments', {
        body: { transaction: TRANSACTION, replayed: false },
      })
      .on(`GET /internal/v1/payments/${TRANSACTION_ID}`, {
        body: {
          transaction: TRANSACTION,
          events: [{ id: 'e1', type: 'payment_started', payload: {}, createdAt: '2026-11-30T09:41:00.000Z' }],
        },
      });

    identityUrl = await identity.start();
    paymentUrl = await payment.start();

    app = await boot(
      makeConfig({ identityBaseUrl: identityUrl, paymentBaseUrl: paymentUrl }),
    );

    customerToken = tokenFor('customer');
    agentToken = tokenFor('agent');
  });

  afterAll(async () => {
    await app.close();
    await identity.stop();
    await payment.stop();
  });

  beforeEach(() => {
    identity.reset();
    payment.reset();
    callLog.length = 0;
  });

  describe('POST /api/v1/auth/login', () => {
    it('returns the tokens in the aggregate envelope', async () => {
      const response = await api(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'dana@example.com', password: 'Password123!' })
        .expect(200);

      expect(response.body.data.accessToken).toBe('access-token');
      expect(response.body.data.refreshToken).toBe('refresh-token');
      expect(response.body.data.expiresIn).toBe(900);
      expect(response.body.data.user.email).toBe('dana@example.com');

      expect(response.body.partial).toBe(false);
      expect(response.body.services).toEqual({ identity: { ok: true } });
      expect(typeof response.body.meta.requestId).toBe('string');
      expect(typeof response.body.meta.durationMs).toBe('number');
    });

    it('forwards the credentials to the identity service', async () => {
      await api(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'dana@example.com', password: 'Password123!' })
        .expect(200);

      const call = identity.callsTo('POST /internal/v1/auth/token')[0];
      expect(call.body).toEqual({ email: 'dana@example.com', password: 'Password123!' });
    });

    it('lower-cases the email before it is sent on', async () => {
      await api(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'Dana@Example.com', password: 'Password123!' })
        .expect(200);

      const call = identity.callsTo('POST /internal/v1/auth/token')[0];
      expect((call.body as { email: string }).email).toBe('dana@example.com');
    });

    it('refuses a body that is not valid', async () => {
      const response = await api(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'not-an-email' })
        .expect(400);

      expect(response.body.error.code).toBe('VALIDATION_FAILED');
      expect(typeof response.body.requestId).toBe('string');
    });

    it('passes a wrong password on as a 401', async () => {
      identity.on('POST /internal/v1/auth/token', {
        status: 401,
        body: { error: { code: 'UNAUTHENTICATED', message: 'The email or password is incorrect.' } },
      });

      const response = await api(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'dana@example.com', password: 'wrong' })
        .expect(401);

      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('returns the new pair', async () => {
      const response = await api(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: 'refresh-token' })
        .expect(200);

      expect(response.body.data.accessToken).toBe('access-token-2');
      expect(response.body.services.identity.ok).toBe(true);
    });

    it('refuses an empty refresh token', async () => {
      await api(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: '' })
        .expect(400);
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('answers 204 with no body', async () => {
      const response = await api(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .send({ refreshToken: 'refresh-token' })
        .expect(204);

      expect(response.text).toBe('');
    });
  });

  describe('the auth gate', () => {
    it('refuses a request with no token', async () => {
      const response = await api(app.getHttpServer()).get('/api/v1/me').expect(401);

      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('refuses a token with a bad signature', async () => {
      const forged = tokenFor('customer').slice(0, -3) + 'abc';

      const response = await api(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${forged}`)
        .expect(401);

      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });
  });

  describe('GET /api/v1/me', () => {
    it('returns the user and the summary', async () => {
      const response = await api(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(200);

      expect(response.body.data.user.email).toBe('dana@example.com');
      expect(response.body.data.summary.totalTransactions).toBe(1);
      expect(response.body.data.summary.succeededCount).toBe(1);
      expect(response.body.data.summary.failedCount).toBe(0);
      expect(response.body.data.summary.lastTransactionAt).toBe('2026-11-30T09:41:00.000Z');

      expect(response.body.partial).toBe(false);
      expect(response.body.services).toEqual({
        identity: { ok: true },
        payment: { ok: true },
      });
    });

    it('answers with a partial response when the payment service is down', async () => {
      const downApp = await boot(
        makeConfig({
          identityBaseUrl: identityUrl,
          paymentBaseUrl: 'http://127.0.0.1:1',
        }),
      );

      const response = await api(downApp.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(200);

      expect(response.body.partial).toBe(true);
      expect(response.body.services.identity.ok).toBe(true);
      expect(response.body.services.payment.ok).toBe(false);
      expect(response.body.services.payment.error.code).toBe('UPSTREAM_ERROR');
      expect(response.body.data.summary.totalTransactions).toBe(0);

      await downApp.close();
    });

    it('answers 401 when the identity service is down', async () => {
      const downApp = await boot(
        makeConfig({
          identityBaseUrl: 'http://127.0.0.1:1',
          paymentBaseUrl: paymentUrl,
        }),
      );

      const response = await api(downApp.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(401);

      expect(response.body.error.code).toBe('UNAUTHENTICATED');

      await downApp.close();
    });
  });

  describe('GET /api/v1/dashboard', () => {
    it('returns the recent transactions, newest first', async () => {
      const response = await api(app.getHttpServer())
        .get('/api/v1/dashboard')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(200);

      expect(response.body.data.recentTransactions).toHaveLength(1);
      expect(response.body.data.recentTransactions[0].id).toBe(TRANSACTION_ID);
      expect(response.body.partial).toBe(false);
    });
  });

  describe('POST /api/v1/payments', () => {
    it('charges the card and returns the transaction', async () => {
      const response = await api(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', '3f1c7d6e-2b48-4a91-9c0e-1a2b3c4d5e6f')
        .send({ amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_4242' })
        .expect(200);

      expect(response.body.data.replayed).toBe(false);
      expect(response.body.data.transaction.status).toBe('SUCCEEDED');
      expect(response.body.services).toEqual({
        identity: { ok: true },
        payment: { ok: true },
      });
    });

    it('forwards the one-time key unchanged', async () => {
      const key = '3f1c7d6e-2b48-4a91-9c0e-1a2b3c4d5e6f';

      await api(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', key)
        .send({ amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_4242' })
        .expect(200);

      const call = payment.callsTo('POST /internal/v1/payments')[0];
      expect(call.headers['idempotency-key']).toBe(key);
    });

    it('forwards the customer own bearer token', async () => {
      await api(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', '3f1c7d6e-2b48-4a91-9c0e-1a2b3c4d5e6f')
        .send({ amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_4242' })
        .expect(200);

      const call = payment.callsTo('POST /internal/v1/payments')[0];
      expect(call.headers.authorization).toBe(`Bearer ${customerToken}`);
    });

    it('confirms the caller before it moves any money', async () => {
      await api(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', '3f1c7d6e-2b48-4a91-9c0e-1a2b3c4d5e6f')
        .send({ amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_4242' })
        .expect(200);

      expect(callLog).toEqual([
        'POST /internal/v1/auth/verify',
        'POST /internal/v1/payments',
      ]);
    });

    it('refuses a request with no one-time key', async () => {
      const response = await api(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_4242' })
        .expect(400);

      expect(response.body.error.code).toBe('VALIDATION_FAILED');
      expect(payment.callsTo('POST /internal/v1/payments')).toHaveLength(0);
    });

    it('refuses a one-time key that is not a uuid', async () => {
      await api(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', 'not-a-uuid')
        .send({ amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_4242' })
        .expect(400);

      expect(payment.callsTo('POST /internal/v1/payments')).toHaveLength(0);
    });

    it('refuses a body that is not valid', async () => {
      await api(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', '3f1c7d6e-2b48-4a91-9c0e-1a2b3c4d5e6f')
        .send({ amountCents: -1, currency: 'usd', cardToken: 'tok_visa_4242' })
        .expect(400);

      expect(payment.callsTo('POST /internal/v1/payments')).toHaveLength(0);
    });

    it('answers 402 when the card is declined', async () => {
      payment.on('POST /internal/v1/payments', {
        status: 402,
        body: {
          error: {
            code: 'PAYMENT_DECLINED',
            message: 'The card was declined.',
            details: { failureCode: 'card_declined', cardBrand: 'visa', cardLast4: '0002' },
          },
        },
      });

      const response = await api(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', '3f1c7d6e-2b48-4a91-9c0e-1a2b3c4d5e6f')
        .send({ amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_0002' })
        .expect(402);

      expect(response.body.error.code).toBe('PAYMENT_DECLINED');
      expect(response.body.error.message).toBe('The card was declined.');
      expect(response.body.error.details.failureCode).toBe('card_declined');
    });

    it('answers 409 when the one-time key is reused for another payment', async () => {
      payment.on('POST /internal/v1/payments', {
        status: 409,
        body: {
          error: {
            code: 'IDEMPOTENCY_KEY_REUSED',
            message: 'This payment key was already used for a different amount.',
          },
        },
      });

      const response = await api(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', '3f1c7d6e-2b48-4a91-9c0e-1a2b3c4d5e6f')
        .send({ amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_4242' })
        .expect(409);

      expect(response.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    });

    it('does not charge the card when the caller cannot be confirmed', async () => {
      const downApp = await boot(
        makeConfig({
          identityBaseUrl: 'http://127.0.0.1:1',
          paymentBaseUrl: paymentUrl,
        }),
      );

      const response = await api(downApp.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', '3f1c7d6e-2b48-4a91-9c0e-1a2b3c4d5e6f')
        .send({ amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_4242' })
        .expect(401);

      expect(response.body.error.code).toBe('UNAUTHENTICATED');

      await downApp.close();
    });

    it('answers 504 when the payment service is too slow', async () => {
      const slowApp = await boot(
        makeConfig({
          identityBaseUrl: identityUrl,
          paymentBaseUrl: paymentUrl,
          paymentTimeoutMs: 100,
        }),
      );

      payment.on('POST /internal/v1/payments', {
        delayMs: 500,
        body: { transaction: TRANSACTION, replayed: false },
      });

      const response = await api(slowApp.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', '3f1c7d6e-2b48-4a91-9c0e-1a2b3c4d5e6f')
        .send({ amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_4242' })
        .expect(504);

      expect(response.body.error.code).toBe('UPSTREAM_TIMEOUT');

      await slowApp.close();
    });
  });

  describe('GET /api/v1/payments', () => {
    it('lists the caller own transactions', async () => {
      const response = await api(app.getHttpServer())
        .get('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(200);

      expect(response.body.data.items).toHaveLength(1);
      expect(response.body.data.nextCursor).toBeNull();
      expect(response.body.services.payment.ok).toBe(true);
    });

    it('refuses a customer reading another account', async () => {
      const response = await api(app.getHttpServer())
        .get(`/api/v1/payments?userId=${OTHER_ID}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(403);

      expect(response.body.error.code).toBe('FORBIDDEN');
      expect(payment.callsTo('GET /internal/v1/payments')).toHaveLength(0);
    });

    it('allows an agent reading another account', async () => {
      await api(app.getHttpServer())
        .get(`/api/v1/payments?userId=${OTHER_ID}`)
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(200);

      const call = payment.callsTo('GET /internal/v1/payments')[0];
      expect(call.query.userId).toBe(OTHER_ID);
    });

    it('refuses a limit that is out of range', async () => {
      await api(app.getHttpServer())
        .get('/api/v1/payments?limit=0')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(400);

      await api(app.getHttpServer())
        .get('/api/v1/payments?limit=101')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(400);
    });

    it('refuses a user id that is not a uuid', async () => {
      await api(app.getHttpServer())
        .get('/api/v1/payments?userId=nope')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(400);
    });
  });

  describe('GET /api/v1/payments/:id', () => {
    it('returns the transaction and its trail', async () => {
      const response = await api(app.getHttpServer())
        .get(`/api/v1/payments/${TRANSACTION_ID}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(200);

      expect(response.body.data.transaction.id).toBe(TRANSACTION_ID);
      expect(response.body.data.events).toHaveLength(1);
      expect(response.body.data.events[0].type).toBe('payment_started');
    });

    it('refuses an id that is not a uuid', async () => {
      await api(app.getHttpServer())
        .get('/api/v1/payments/not-a-uuid')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(400);
    });

    it('answers 404 for a transaction that does not exist', async () => {
      payment.on('GET /internal/v1/payments/44444444-4444-4444-8444-444444444444', {
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'No transaction with that id exists.' } },
      });

      const response = await api(app.getHttpServer())
        .get('/api/v1/payments/44444444-4444-4444-8444-444444444444')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(404);

      expect(response.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('the resilience rules', () => {
    it('retries a call that fails once and then succeeds', async () => {
      identity.on('POST /internal/v1/auth/token', [
        {
          status: 500,
          body: { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } },
        },
        {
          body: {
            accessToken: 'access-token',
            refreshToken: 'refresh-token',
            expiresIn: 900,
            user: {
              id: CUSTOMER_ID,
              email: 'dana@example.com',
              name: 'Dana',
              role: 'customer',
            },
          },
        },
      ]);

      const response = await api(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'dana@example.com', password: 'Password123!' })
        .expect(200);

      expect(response.body.data.accessToken).toBe('access-token');
      expect(identity.callsTo('POST /internal/v1/auth/token')).toHaveLength(2);
    });

    it('does not retry a rejected request', async () => {
      identity.on('POST /internal/v1/auth/token', {
        status: 401,
        body: { error: { code: 'UNAUTHENTICATED', message: 'The email or password is incorrect.' } },
      });

      await api(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'dana@example.com', password: 'wrong' })
        .expect(401);

      expect(identity.callsTo('POST /internal/v1/auth/token')).toHaveLength(1);
    });

    it('carries the same one-time key on a retried charge', async () => {
      payment.on('POST /internal/v1/payments', [
        {
          status: 500,
          body: { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } },
        },
        {
          body: {
            data: { transaction: TRANSACTION, replayed: false },
            meta: { requestId: 'a-request-id', durationMs: 5 },
            partial: false,
            services: {},
          },
        },
      ]);

      await api(app.getHttpServer())
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', '3f1c7d6e-2b48-4a91-9c0e-1a2b3c4d5e6f')
        .send({ amountCents: 2599, currency: 'USD', cardToken: 'tok_visa_4242' })
        .expect(200);

      const charges = payment.callsTo('POST /internal/v1/payments');
      expect(charges).toHaveLength(2);

      // The same key on both attempts, so the card cannot be charged twice.
      expect(charges[0].headers['idempotency-key']).toBe(charges[1].headers['idempotency-key']);
    });

    it('gives up when every attempt fails', async () => {
      identity.on('POST /internal/v1/auth/token', {
        status: 500,
        body: { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } },
      });

      await api(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'dana@example.com', password: 'Password123!' })
        .expect(502);

      expect(identity.callsTo('POST /internal/v1/auth/token')).toHaveLength(3);
    });
  });

  describe('the request id', () => {
    it('is echoed back to the caller when one was supplied', async () => {
      const response = await api(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('X-Request-Id', 'a-request-id')
        .expect(200);

      expect(response.body.meta.requestId).toBe('a-request-id');
    });
  });

  describe('the health check', () => {
    it('reports that the service is up', async () => {
      const response = await api(app.getHttpServer()).get('/health').expect(200);

      expect(response.body.status).toBe('ok');
      expect(response.body.service).toBe('aggregator-service');
    });
  });
});

describe('Aggregator service, rate limiting (e2e)', () => {
  let app: INestApplication;
  let identity: StubService;

  beforeAll(async () => {
    identity = new StubService();
    identity.on('POST /internal/v1/auth/token', {
      body: { accessToken: 'a', refreshToken: 'r', expiresIn: 900 },
    });

    app = await boot(
      makeConfig({
        identityBaseUrl: await identity.start(),
        authRateLimitMax: 2,
      }),
    );
  });

  afterAll(async () => {
    await app.close();
    await identity.stop();
  });

  it('answers 429 once the caller has gone past the limit', async () => {
    await api(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'dana@example.com', password: 'Password123!' })
      .expect(200);

    await api(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'dana@example.com', password: 'Password123!' })
      .expect(200);

    const response = await api(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'dana@example.com', password: 'Password123!' })
      .expect(429);

    expect(response.body.error.code).toBe('RATE_LIMITED');
  });
});
