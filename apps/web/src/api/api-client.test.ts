import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiClient } from './api-client';
import { ApiError } from './api-error';
import { createMemoryTokenStore } from './token-store';

interface Call {
  url: string;
  options: RequestInit;
}

/** A fetch that answers from a script, and records what it was asked. */
function stubFetch(responses: Array<{ status: number; body: unknown }>) {
  const calls: Call[] = [];
  let index = 0;

  const fetchMock = vi.fn(async (url: string | URL | Request, options?: RequestInit) => {
    calls.push({ url: String(url), options: options ?? {} });

    const response = responses[Math.min(index, responses.length - 1)];
    index += 1;

    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      text: async () => (response.body === undefined ? '' : JSON.stringify(response.body)),
    } as Response;
  });

  vi.stubGlobal('fetch', fetchMock);

  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const envelope = (data: unknown) => ({
  data,
  meta: { requestId: 'a-request-id', durationMs: 5 },
  partial: false,
  services: {},
});

describe('ApiClient', () => {
  it('attaches the access token', async () => {
    const calls = stubFetch([{ status: 200, body: envelope({ ok: true }) }]);
    const tokens = createMemoryTokenStore({ accessToken: 'an-access-token' });

    const client = new ApiClient(tokens, () => undefined, 'http://api.test/api/v1');
    await client.request('/me');

    const headers = calls[0].options.headers as Record<string, string>;
    expect(headers.authorization).toBe('Bearer an-access-token');
  });

  it('reads the payload out of the envelope', async () => {
    stubFetch([{ status: 200, body: envelope({ user: { id: '1' } }) }]);
    const client = new ApiClient(createMemoryTokenStore(), () => undefined, 'http://api.test/api/v1');

    const result = await client.request<{ user: { id: string } }>('/me');

    expect(result.user.id).toBe('1');
  });

  it('reads the whole envelope when it is asked for', async () => {
    stubFetch([{ status: 200, body: envelope({ summary: {} }) }]);
    const client = new ApiClient(createMemoryTokenStore(), () => undefined, 'http://api.test/api/v1');

    const result = await client.requestEnvelope('/me');

    expect(result.partial).toBe(false);
    expect(result.meta.requestId).toBe('a-request-id');
  });

  it('sends the one-time key', async () => {
    const calls = stubFetch([{ status: 200, body: envelope({}) }]);
    const client = new ApiClient(createMemoryTokenStore(), () => undefined, 'http://api.test/api/v1');

    await client.request('/payments', {
      method: 'POST',
      body: {},
      idempotencyKey: 'a-key',
    });

    const headers = calls[0].options.headers as Record<string, string>;
    expect(headers['idempotency-key']).toBe('a-key');
  });

  it('turns an error envelope into one error shape', async () => {
    stubFetch([
      {
        status: 402,
        body: {
          error: { code: 'PAYMENT_DECLINED', message: 'The card was declined.', details: { failureCode: 'card_declined' } },
          requestId: 'a-request-id',
        },
      },
    ]);

    const client = new ApiClient(createMemoryTokenStore(), () => undefined, 'http://api.test/api/v1');

    await expect(client.request('/payments')).rejects.toMatchObject({
      status: 402,
      code: 'PAYMENT_DECLINED',
      message: 'The card was declined.',
      requestId: 'a-request-id',
      details: { failureCode: 'card_declined' },
    });
  });

  it('refreshes once and replays the request after a 401', async () => {
    const calls = stubFetch([
      { status: 401, body: { error: { code: 'TOKEN_EXPIRED', message: 'The token has expired.' } } },
      { status: 200, body: envelope({ accessToken: 'a-new-token', refreshToken: 'a-new-refresh' }) },
      { status: 200, body: envelope({ user: { id: '1' } }) },
    ]);

    const tokens = createMemoryTokenStore({ accessToken: 'an-old-token', refreshToken: 'a-refresh' });
    const client = new ApiClient(tokens, () => undefined, 'http://api.test/api/v1');

    const result = await client.request<{ user: { id: string } }>('/me');

    expect(result.user.id).toBe('1');
    expect(calls).toHaveLength(3);
    expect(calls[1].url).toContain('/auth/refresh');

    // The replay carries the new access token.
    const replayHeaders = calls[2].options.headers as Record<string, string>;
    expect(replayHeaders.authorization).toBe('Bearer a-new-token');
  });

  it('does not refresh twice for one request', async () => {
    stubFetch([
      { status: 401, body: { error: { code: 'TOKEN_EXPIRED', message: 'The token has expired.' } } },
      { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'The token is not valid.' } } },
    ]);

    const tokens = createMemoryTokenStore({ accessToken: 'an-old-token', refreshToken: 'a-refresh' });
    const client = new ApiClient(tokens, () => undefined, 'http://api.test/api/v1');

    await expect(client.request('/me')).rejects.toBeInstanceOf(ApiError);
  });

  it('ends the session when the refresh fails', async () => {
    stubFetch([
      { status: 401, body: { error: { code: 'TOKEN_EXPIRED', message: 'The token has expired.' } } },
      { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'The refresh token is not valid.' } } },
    ]);

    const tokens = createMemoryTokenStore({ accessToken: 'an-old-token', refreshToken: 'a-refresh' });
    let sessionLost = false;
    const client = new ApiClient(tokens, () => {
      sessionLost = true;
    }, 'http://api.test/api/v1');

    await expect(client.request('/me')).rejects.toBeInstanceOf(ApiError);
    expect(sessionLost).toBe(true);
  });

  it('stores the tokens on sign-in', async () => {
    stubFetch([
      {
        status: 200,
        body: envelope({
          accessToken: 'an-access-token',
          refreshToken: 'a-refresh-token',
          user: { id: '1', email: 'dana@example.com', name: 'Dana', role: 'customer' },
        }),
      },
    ]);

    const tokens = createMemoryTokenStore();
    const client = new ApiClient(tokens, () => undefined, 'http://api.test/api/v1');

    await client.signIn('dana@example.com', 'Password123!');

    expect(tokens.getAccessToken()).toBe('an-access-token');
    expect(tokens.getRefreshToken()).toBe('a-refresh-token');
  });

  it('forgets the tokens on sign-out', async () => {
    stubFetch([{ status: 204, body: undefined }]);

    const tokens = createMemoryTokenStore({ accessToken: 'an-access-token', refreshToken: 'a-refresh' });
    const client = new ApiClient(tokens, () => undefined, 'http://api.test/api/v1');

    await client.signOut();

    expect(tokens.getAccessToken()).toBeNull();
    expect(tokens.getRefreshToken()).toBeNull();
  });
});
