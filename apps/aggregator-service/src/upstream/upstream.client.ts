import { Injectable } from '@nestjs/common';
import type { AxiosError, AxiosRequestConfig } from 'axios';

import { isCircuitOpenError, ResilientHttpClient } from '@demo/platform';

import { ConfigService, resilienceFor } from '../config/config.service';

import {
  UpstreamCircuitOpenError,
  UpstreamResponseError,
  UpstreamTimeoutError,
  UpstreamUnavailableError,
} from './upstream-error';

export interface UpstreamRequest {
  /** Which internal service to call. */
  service: 'identity' | 'payment';
  method: 'GET' | 'POST';
  path: string;
  query?: Record<string, string | undefined>;
  body?: unknown;
  /** The customer's own Bearer token, forwarded unchanged. */
  bearer?: string;
  idempotencyKey?: string;
}

/**
 * The one place a call to an internal service is made.
 *
 * Every call carries a deadline, is retried with exponential backoff when
 * the failure is worth another go, and is refused outright while the
 * dependency's circuit is open. The rules live in `@demo/platform`, so every
 * service treats a struggling dependency the same way.
 */
@Injectable()
export class UpstreamClient {
  private readonly clients: Record<'identity' | 'payment', ResilientHttpClient>;

  constructor(private readonly config: ConfigService) {
    this.clients = {
      identity: new ResilientHttpClient(
        'identity',
        resilienceFor(
          config.get('identityTimeoutMs'),
          config.get('identityMaxAttempts'),
          config,
        ),
      ),
      payment: new ResilientHttpClient(
        'payment',
        resilienceFor(
          config.get('paymentTimeoutMs'),
          config.get('paymentMaxAttempts'),
          config,
        ),
      ),
    };
  }

  /** Where the circuit for a service is: `closed`, `open` or `halfOpen`. */
  circuitState(service: 'identity' | 'payment'): string {
    return this.clients[service].state;
  }

  async send<T>(request: UpstreamRequest): Promise<T> {
    const client = this.clients[request.service];

    const headers: Record<string, string> = {};
    if (request.bearer) headers.authorization = `Bearer ${request.bearer}`;
    if (request.idempotencyKey) headers['idempotency-key'] = request.idempotencyKey;

    const config: AxiosRequestConfig = {
      method: request.method,
      url: `${this.baseUrlFor(request.service)}${request.path}`,
      params: request.query,
      data: request.body,
      headers,
    };

    try {
      const response = await client.request<T>(config);
      return response.data;
    } catch (error) {
      throw this.toUpstreamError(error, request.service);
    }
  }

  private baseUrlFor(service: 'identity' | 'payment'): string {
    return service === 'identity'
      ? this.config.get('identityBaseUrl')
      : this.config.get('paymentBaseUrl');
  }

  /** Turns whatever came back into one of the typed failures. */
  private toUpstreamError(error: unknown, service: string): Error {
    if (isCircuitOpenError(error)) {
      return new UpstreamCircuitOpenError(service);
    }

    const failure = error as AxiosError;

    // axios reports a timeout as ECONNABORTED, and sometimes as ETIMEDOUT.
    if (failure?.code === 'ECONNABORTED' || failure?.code === 'ETIMEDOUT') {
      return new UpstreamTimeoutError(
        service,
        service === 'identity'
          ? this.config.get('identityTimeoutMs')
          : this.config.get('paymentTimeoutMs'),
      );
    }

    if (failure?.response) {
      const { status, data } = failure.response;
      const envelope = (data ?? {}) as {
        error?: { code?: string; message?: string; details?: Record<string, unknown> };
      };

      return new UpstreamResponseError(
        service,
        status,
        envelope.error?.code ?? 'INTERNAL_ERROR',
        envelope.error?.message ?? 'The internal service reported an error.',
        envelope.error?.details,
      );
    }

    return new UpstreamUnavailableError(
      service,
      failure instanceof Error ? failure.message : undefined,
    );
  }
}
