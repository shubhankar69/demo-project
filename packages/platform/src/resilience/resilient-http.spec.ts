import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { ResilientHttpClient, ResilienceConfig, backoffDelay } from './resilient-http';

/** A configuration with the numbers turned down, so the tests are quick. */
const config = (overrides: Partial<ResilienceConfig> = {}): ResilienceConfig => ({
  timeoutMs: 2_000,
  maxAttempts: 3,
  backoffBaseMs: 10,
  backoffMaxMs: 100,
  errorThresholdPercentage: 50,
  volumeThreshold: 2,
  rollingCountTimeoutMs: 10_000,
  circuitResetMs: 200,
  ...overrides,
});

describe('ResilientHttpClient', () => {
  let server: Server;
  let baseUrl: string;
  let handler: (path: string, attempt: number) => { status: number; body: unknown };
  let attempts: number;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const path = (request.url ?? '/').split('?')[0];
      attempts += 1;
      const result = handler(path, attempts);

      const payload = JSON.stringify(result.body);
      response.writeHead(result.status, {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(payload),
      });
      response.end(payload);
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    attempts = 0;
    handler = () => ({ status: 200, body: { ok: true } });
  });

  it('returns the answer on the first attempt', async () => {
    handler = () => ({ status: 200, body: { ok: true } });

    const client = new ResilientHttpClient('test', config());
    const response = await client.request({ url: `${baseUrl}/thing` });

    expect(response.data).toEqual({ ok: true });
    expect(attempts).toBe(1);
  });

  it('retries a server error and returns the second answer', async () => {
    handler = (_path, attempt) =>
      attempt === 1
        ? { status: 500, body: { error: 'boom' } }
        : { status: 200, body: { ok: true } };

    const client = new ResilientHttpClient('test', config());
    const response = await client.request({ url: `${baseUrl}/thing` });

    expect(response.data).toEqual({ ok: true });
    expect(attempts).toBe(2);
  });

  it('does not retry a rejected request', async () => {
    handler = () => ({ status: 400, body: { error: 'bad' } });

    const client = new ResilientHttpClient('test', config());

    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toMatchObject({
      response: { status: 400 },
    });
    expect(attempts).toBe(1);
  });

  it('gives up after the last attempt', async () => {
    handler = () => ({ status: 500, body: { error: 'boom' } });

    const client = new ResilientHttpClient('test', config({ maxAttempts: 3 }));

    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toBeDefined();
    expect(attempts).toBe(3);
  });

  it('waits longer before each attempt', async () => {
    handler = () => ({ status: 500, body: { error: 'boom' } });

    const client = new ResilientHttpClient('test', config({ backoffBaseMs: 100 }));
    const started = Date.now();

    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toBeDefined();

    // Two backoffs, of at least 50ms and at least 100ms. The timers are
    // allowed a few milliseconds of slack, so the bound is a little under
    // the sum.
    expect(Date.now() - started).toBeGreaterThanOrEqual(120);
  });

  describe('backoffDelay', () => {
    const settings = config({ backoffBaseMs: 100, backoffMaxMs: 1000 });

    it('grows with each attempt', () => {
      // Half of the delay is fixed and half is random, so the ranges do not
      // overlap: the second delay is always longer than the first.
      expect(backoffDelay(1, settings)).toBeGreaterThanOrEqual(50);
      expect(backoffDelay(1, settings)).toBeLessThanOrEqual(100);

      expect(backoffDelay(2, settings)).toBeGreaterThanOrEqual(100);
      expect(backoffDelay(2, settings)).toBeLessThanOrEqual(200);

      expect(backoffDelay(3, settings)).toBeGreaterThanOrEqual(200);
      expect(backoffDelay(3, settings)).toBeLessThanOrEqual(400);
    });

    it('is capped', () => {
      expect(backoffDelay(20, settings)).toBeLessThanOrEqual(1000);
    });

    it('spreads the retries out', () => {
      const delays = new Set(
        Array.from({ length: 20 }, () => backoffDelay(1, settings)),
      );

      // The random half means the callers do not all come back together.
      expect(delays.size).toBeGreaterThan(1);
    });
  });

  it('stops when the budget is spent', async () => {
    handler = (_path, attempt) => {
      // The first attempt takes the whole budget.
      const wait = attempt === 1 ? 120 : 0;
      const until = Date.now() + wait;
      while (Date.now() < until) {
        // Busy wait, so the attempt really does take that long.
      }
      return { status: 500, body: { error: 'boom' } };
    };

    const client = new ResilientHttpClient(
      'test',
      config({ timeoutMs: 100, maxAttempts: 3, backoffBaseMs: 10 }),
    );

    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toBeDefined();

    // The budget was used by the first attempt, so there was no room for
    // another one.
    expect(attempts).toBe(1);
  });

  it('opens the circuit after a run of failures and refuses the next call', async () => {
    handler = () => ({ status: 500, body: { error: 'boom' } });

    const client = new ResilientHttpClient(
      'test',
      config({ maxAttempts: 1, volumeThreshold: 2 }),
    );

    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toBeDefined();
    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toBeDefined();

    expect(client.state).toBe('open');

    const callsBefore = attempts;
    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toMatchObject({
      code: 'EOPENBREAKER',
    });

    // The call was refused without being made.
    expect(attempts).toBe(callsBefore);
  });

  it('does not open the circuit for a rejected request', async () => {
    handler = () => ({ status: 400, body: { error: 'bad' } });

    const client = new ResilientHttpClient(
      'test',
      config({ maxAttempts: 1, volumeThreshold: 2 }),
    );

    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toBeDefined();
    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toBeDefined();
    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toBeDefined();

    expect(client.state).toBe('closed');
  });

  it('closes the circuit again after the reset time', async () => {
    handler = () => ({ status: 500, body: { error: 'boom' } });

    const client = new ResilientHttpClient(
      'test',
      config({ maxAttempts: 1, volumeThreshold: 2, circuitResetMs: 100 }),
    );

    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toBeDefined();
    await expect(client.request({ url: `${baseUrl}/thing` })).rejects.toBeDefined();
    expect(client.state).toBe('open');

    await new Promise((resolve) => setTimeout(resolve, 150));

    handler = () => ({ status: 200, body: { ok: true } });
    const response = await client.request({ url: `${baseUrl}/thing` });

    expect(response.data).toEqual({ ok: true });
    expect(client.state).toBe('closed');
  });
});
