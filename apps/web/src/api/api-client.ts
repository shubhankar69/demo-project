import { ApiError, networkError } from './api-error';
import { RefreshCoordinator } from './refresh-coordinator';
import { TokenStore } from './token-store';

/** The base URL of the aggregator's public API. */
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api/v1';

export interface ApiRequest {
  method?: 'GET' | 'POST';
  body?: unknown;
  /** The one-time key for a payment. */
  idempotencyKey?: string;
  /** The route does not need a token: sign-in, refresh, sign-out. */
  anonymous?: boolean;
  signal?: AbortSignal;
}

export interface ApiEnvelope<T> {
  data: T;
  meta: { requestId: string; durationMs: number };
  partial: boolean;
  services: Record<string, { ok: boolean; error?: { code: string; message: string } }>;
}

/**
 * One module owns all the traffic to the aggregator.
 *
 * Before a request leaves, the access token is attached. When the answer is
 * a 401, the client asks the refresh coordinator for a new access token and
 * replays the request once. The replay is attempted at most once, so an
 * endless 401 loop is impossible.
 */
export class ApiClient {
  private readonly coordinator: RefreshCoordinator;

  constructor(
    private readonly tokens: TokenStore,
    private readonly onSessionLost: () => void = () => undefined,
    baseUrl: string = API_BASE_URL,
  ) {
    this.baseUrl = baseUrl;
    this.coordinator = new RefreshCoordinator(() => this.refreshTokens());
  }

  private readonly baseUrl: string;

  /** Sends a request and returns the payload under `data`. */
  async request<T>(path: string, options: ApiRequest = {}): Promise<T> {
    const response = await this.send(path, options);

    if (response.status === 401 && !options.anonymous) {
      try {
        await this.coordinator.refresh();
      } catch {
        this.onSessionLost();
        throw response.error;
      }

      // The one replay. If it fails with a 401 too, that 401 is the answer.
      const retried = await this.send(path, options);
      if (retried.error) throw retried.error;
      return retried.body as T;
    }

    if (response.error) throw response.error;
    return response.body as T;
  }

  /** Sends a request and returns the whole envelope. */
  async requestEnvelope<T>(path: string, options: ApiRequest = {}): Promise<ApiEnvelope<T>> {
    const response = await this.send(path, options);

    if (response.status === 401 && !options.anonymous) {
      try {
        await this.coordinator.refresh();
      } catch {
        this.onSessionLost();
        throw response.error;
      }

      const retried = await this.send(path, options);
      if (retried.error) throw retried.error;
      return retried.envelope as ApiEnvelope<T>;
    }

    if (response.error) throw response.error;
    return response.envelope as ApiEnvelope<T>;
  }

  /** The one call that renews the session. */
  private async refreshTokens(): Promise<string> {    const refreshToken = this.tokens.getRefreshToken();

    if (!refreshToken) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'There is no session to refresh.');
    }

    const response = await this.rawRequest('POST', '/auth/refresh', {
      body: { refreshToken },
      anonymous: true,
    });

    if (response.error) throw response.error;

    const tokens = response.body as { accessToken: string; refreshToken: string };
    this.tokens.setAccessToken(tokens.accessToken);
    this.tokens.setRefreshToken(tokens.refreshToken);

    return tokens.accessToken;
  }

  /**
   * Renews the session from the stored refresh token.
   *
   * The route guard uses this to restore a session after a reload. It throws
   * when there is no refresh token, or when the token is no longer valid.
   */
  async restoreSession(): Promise<string> {
    return this.coordinator.refresh();
  }

  /** Signs in and stores the tokens. */
  async signIn(email: string, password: string): Promise<void> {
    const response = await this.rawRequest('POST', '/auth/login', {
      body: { email, password },
      anonymous: true,
    });

    if (response.error) throw response.error;

    const tokens = response.body as {
      accessToken: string;
      refreshToken: string;
      user?: { id: string; email: string; name: string; role: string };
    };

    this.tokens.setAccessToken(tokens.accessToken);
    this.tokens.setRefreshToken(tokens.refreshToken);
  }

  /** Signs out. The refresh token is revoked; the access token is left to expire. */
  async signOut(): Promise<void> {
    const refreshToken = this.tokens.getRefreshToken();

    try {
      if (refreshToken) {
        await this.rawRequest('POST', '/auth/logout', {
          body: { refreshToken },
          anonymous: true,
        });
      }
    } finally {
      this.tokens.clear();
    }
  }

  /** Sends the request and reads the answer. */
  private async send(
    path: string,
    options: ApiRequest,
  ): Promise<{ status: number; body: unknown; envelope: unknown; error: ApiError | null }> {
    const headers: Record<string, string> = { accept: 'application/json' };

    if (options.body !== undefined) headers['content-type'] = 'application/json';
    if (!options.anonymous) {
      const token = this.tokens.getAccessToken();
      if (token) headers.authorization = `Bearer ${token}`;
    }
    if (options.idempotencyKey) headers['idempotency-key'] = options.idempotencyKey;

    let response: Response;

    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: options.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw networkError();
    }

    const text = await response.text();
    let parsed: unknown = null;

    if (text) {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        parsed = null;
      }
    }

    if (response.ok) {
      const envelope = parsed as ApiEnvelope<unknown>;
      return {
        status: response.status,
        body: envelope && 'data' in envelope ? envelope.data : parsed,
        envelope: parsed,
        error: null,
      };
    }

    return {
      status: response.status,
      body: null,
      envelope: parsed,
      error: this.toError(response.status, parsed),
    };
  }

  /** The raw request, used by the sign-in and sign-out calls. */
  private async rawRequest(
    method: 'GET' | 'POST',
    path: string,
    options: ApiRequest,
  ): Promise<{ status: number; body: unknown; envelope: unknown; error: ApiError | null }> {
    return this.send(path, { ...options, method });
  }

  /** Reads the error envelope into one error shape. */
  private toError(status: number, payload: unknown): ApiError {
    const envelope = (payload ?? {}) as {
      error?: { code?: string; message?: string; details?: Record<string, unknown> };
      requestId?: string;
    };

    const error = envelope.error ?? {};

    return new ApiError(
      status,
      error.code ?? 'UNKNOWN',
      error.message ?? 'Something went wrong.',
      error.details,
      envelope.requestId,
    );
  }

  /** Whether a refresh is in flight. Used by the tests and the shell. */
  get isRefreshing(): boolean {
    return this.coordinator.isRefreshing;
  }
}
