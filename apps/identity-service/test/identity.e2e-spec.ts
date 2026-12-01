import * as dotenv from 'dotenv';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { api, ApiRequest } from './helpers/api';

import { configureApp } from '@demo/platform';
import { AppModule } from '../src/app.module';
import { UserRow } from '../src/users/users.repository';
import { UserRepository } from './helpers/user.repository';

dotenv.config({ path: '.env' });

const PASSWORD = 'Password123!';

describe('Identity service (e2e)', () => {
  let app: INestApplication;
  let users: UserRepository;
  let customer: UserRow;
  let agent: UserRow;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();

    app = moduleRef.createNestApplication();
    // The same wiring production uses, so the test cannot pass on a
    // configuration the service does not actually run.
    configureApp(app);
    await app.init();

    users = new UserRepository(app);
    customer = await users.create({
      email: `e2e-customer-${Date.now()}@example.com`,
      fullName: 'E2E Customer',
      role: 'customer',
      password: PASSWORD,
    });
    agent = await users.create({
      email: `e2e-agent-${Date.now()}@example.com`,
      fullName: 'E2E Agent',
      role: 'agent',
      password: PASSWORD,
    });
  });

  afterAll(async () => {
    await users.deleteAll();
    await app.close();
  });

  const login = (email: string, password: string): ApiRequest =>
    api(app.getHttpServer()).post('/internal/v1/auth/token').send({ email, password });

  describe('POST /internal/v1/auth/token', () => {
    it('issues an access token and a refresh token', async () => {
      const response = await login(customer.email, PASSWORD).expect(200);

      expect(response.body.accessToken).toEqual(expect.any(String));
      expect(response.body.refreshToken).toEqual(expect.any(String));
      expect(response.body.expiresIn).toBe(900);
      expect(response.body.user).toEqual({
        id: customer.id,
        email: customer.email,
        name: customer.fullName,
        role: 'customer',
      });
    });

    it('carries the customer id, role and expiry in the token', async () => {
      const response = await login(customer.email, PASSWORD).expect(200);
      const claims = JSON.parse(
        Buffer.from(response.body.accessToken.split('.')[1], 'base64url').toString('utf8'),
      ) as { sub: string; role: string; exp: number; iat: number; jti: string };

      expect(claims.sub).toBe(customer.id);
      expect(claims.role).toBe('customer');
      expect(claims.exp - claims.iat).toBe(900);
      expect(claims.jti).toEqual(expect.any(String));
    });

    it('refuses a wrong password', async () => {
      const response = await login(customer.email, 'not-the-password').expect(401);

      expect(response.body.error.code).toBe('UNAUTHENTICATED');
      expect(response.body.error.message).toBe('The email or password is incorrect.');
      expect(response.body.requestId).toEqual(expect.any(String));
    });

    it('gives the same answer for an unknown email', async () => {
      const response = await login('nobody-at-all@example.com', PASSWORD).expect(401);

      expect(response.body.error.message).toBe('The email or password is incorrect.');
    });

    it('rejects a missing password', async () => {
      const response = await api(app.getHttpServer())
        .post('/internal/v1/auth/token')
        .send({ email: customer.email })
        .expect(400);

      expect(response.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('rejects a body it does not expect', async () => {
      await api(app.getHttpServer())
        .post('/internal/v1/auth/token')
        .send({ email: customer.email, password: PASSWORD, role: 'admin' })
        .expect(400);
    });

    it('refuses a suspended account', async () => {
      const suspended = await users.create({
        email: `e2e-suspended-${Date.now()}@example.com`,
        fullName: 'E2E Suspended',
        role: 'customer',
        password: PASSWORD,
        status: 'suspended',
      });

      const response = await login(suspended.email, PASSWORD).expect(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('POST /internal/v1/auth/verify', () => {
    it('returns the identity behind a valid token', async () => {
      const login_ = await login(customer.email, PASSWORD).expect(200);

      const response = await api(app.getHttpServer())
        .post('/internal/v1/auth/verify')
        .set('Authorization', `Bearer ${login_.body.accessToken}`)
        .expect(200);

      expect(response.body).toEqual({
        userId: customer.id,
        email: customer.email,
        name: customer.fullName,
        role: 'customer',
      });
    });

    it('refuses a request with no token', async () => {
      const response = await api(app.getHttpServer())
        .post('/internal/v1/auth/verify')
        .expect(401);

      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('refuses a token that was not signed by us', async () => {
      const response = await api(app.getHttpServer())
        .post('/internal/v1/auth/verify')
        .set('Authorization', 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.bogus')
        .expect(401);

      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('refuses a token whose subject no longer exists', async () => {
      const login_ = await login(agent.email, PASSWORD).expect(200);
      await users.delete(agent.id);

      const response = await api(app.getHttpServer())
        .post('/internal/v1/auth/verify')
        .set('Authorization', `Bearer ${login_.body.accessToken}`)
        .expect(404);

      expect(response.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('POST /internal/v1/auth/refresh', () => {
    it('issues a new pair and revokes the old refresh token', async () => {
      const first = await login(customer.email, PASSWORD).expect(200);
      const original = first.body.refreshToken;

      const second = await api(app.getHttpServer())
        .post('/internal/v1/auth/refresh')
        .send({ refreshToken: original })
        .expect(200);

      expect(second.body.accessToken).toEqual(expect.any(String));
      expect(second.body.refreshToken).not.toBe(original);

      const replay = await api(app.getHttpServer())
        .post('/internal/v1/auth/refresh')
        .send({ refreshToken: original })
        .expect(401);

      expect(replay.body.error.message).toBe('The refresh token has already been used.');
    });

    it('refuses an unknown refresh token', async () => {
      const response = await api(app.getHttpServer())
        .post('/internal/v1/auth/refresh')
        .send({ refreshToken: 'not-a-real-token' })
        .expect(401);

      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('refuses a refresh token that was never issued', async () => {
      await api(app.getHttpServer())
        .post('/internal/v1/auth/refresh')
        .send({ refreshToken: '' })
        .expect(400);
    });
  });

  describe('POST /internal/v1/auth/logout', () => {
    it('revokes the refresh token', async () => {
      const login_ = await login(customer.email, PASSWORD).expect(200);
      const refreshToken = login_.body.refreshToken;

      await api(app.getHttpServer())
        .post('/internal/v1/auth/logout')
        .send({ refreshToken })
        .expect(204);

      await api(app.getHttpServer())
        .post('/internal/v1/auth/refresh')
        .send({ refreshToken })
        .expect(401);
    });

    it('refuses to log out an unknown token', async () => {
      const response = await api(app.getHttpServer())
        .post('/internal/v1/auth/logout')
        .send({ refreshToken: 'not-a-real-token' })
        .expect(401);

      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });
  });

  describe('GET /internal/v1/users/:id', () => {
    it('returns the profile', async () => {
      const login_ = await login(customer.email, PASSWORD).expect(200);

      const response = await api(app.getHttpServer())
        .get(`/internal/v1/users/${customer.id}`)
        .set('Authorization', `Bearer ${login_.body.accessToken}`)
        .expect(200);

      expect(response.body).toEqual({
        id: customer.id,
        email: customer.email,
        name: customer.fullName,
        role: 'customer',
        status: 'active',
      });
    });

    it('refuses a request with no token', async () => {
      await api(app.getHttpServer()).get(`/internal/v1/users/${customer.id}`).expect(401);
    });

    it('returns 404 for an id that does not exist', async () => {
      const login_ = await login(customer.email, PASSWORD).expect(200);

      const response = await api(app.getHttpServer())
        .get('/internal/v1/users/11111111-1111-4111-8111-111111111111')
        .set('Authorization', `Bearer ${login_.body.accessToken}`)
        .expect(404);

      expect(response.body.error.code).toBe('NOT_FOUND');
    });

    it('returns 400 for an id that is not a uuid', async () => {
      const login_ = await login(customer.email, PASSWORD).expect(200);

      const response = await api(app.getHttpServer())
        .get('/internal/v1/users/not-a-uuid')
        .set('Authorization', `Bearer ${login_.body.accessToken}`)
        .expect(400);

      expect(response.body.error.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('GET /health', () => {
    it('reports that the service and its database are up', async () => {
      const response = await api(app.getHttpServer()).get('/health').expect(200);

      expect(response.body.status).toBe('ok');
      expect(response.body.database).toBe('up');
      expect(response.body.service).toBe('identity-service');
    });
  });

  describe('the error envelope', () => {
    it('always carries a code, a message and a request id', async () => {
      const response = await login(customer.email, 'wrong').expect(401);

      expect(Object.keys(response.body).sort()).toEqual(['error', 'requestId']);
      expect(response.body.error.code).toEqual(expect.any(String));
      expect(response.body.error.message).toEqual(expect.any(String));
      expect(response.body.requestId).toEqual(expect.any(String));
    });

    it('echoes the request id the caller supplied', async () => {
      const response = await api(app.getHttpServer())
        .post('/internal/v1/auth/verify')
        .set('x-request-id', 'a-request-id-from-the-caller')
        .expect(401);

      expect(response.body.requestId).toBe('a-request-id-from-the-caller');
    });
  });
});
