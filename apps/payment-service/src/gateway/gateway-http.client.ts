import { Injectable } from '@nestjs/common';
import type { AxiosError } from 'axios';

import { isCircuitOpenError, ResilientHttpClient } from '@demo/platform';
import { ApiException } from '@demo/platform';

import { ConfigService, gatewayResilience } from '../config/config.service';

/**
 * The call to the card gateway.
 *
 * It is bounded: the whole call has a budget, a failed attempt is retried
 * with a growing gap when the failure is worth another go, and a run of
 * failures opens the circuit so the service stops trying.
 *
 * Both gateway implementations use this one, so the mock and the real Stripe
 * path behave the same way.
 */
@Injectable()
export class GatewayHttpClient {
  private readonly client: ResilientHttpClient;

  constructor(private readonly config: ConfigService) {
    this.client = new ResilientHttpClient('gateway', gatewayResilience(config));
  }

  /** Where the circuit is: `closed`, `open` or `halfOpen`. */
  get state(): string {
    return this.client.state;
  }

  /** Posts to the gateway, with the deadline, the retries and the breaker. */
  async post<T>(url: string, body: unknown, headers: Record<string, string>): Promise<T> {
    try {
      const response = await this.client.request<T>({
        method: 'POST',
        url,
        data: body,
        headers,
      });

      return response.data;
    } catch (error) {
      throw this.toGatewayError(error);
    }
  }

  /** Turns whatever came back into the error the service knows. */
  private toGatewayError(error: unknown): ApiException {
    if (isCircuitOpenError(error)) {
      return ApiException.upstreamError(
        'The card gateway is not answering. The circuit is open, so no charge was attempted.',
      );
    }

    const failure = error as AxiosError;

    if (failure?.code === 'ECONNABORTED' || failure?.code === 'ETIMEDOUT') {
      return ApiException.upstreamTimeout('The card gateway did not answer in time.');
    }

    if (failure?.response) {
      return ApiException.upstreamError(
        `The card gateway answered with ${failure.response.status}.`,
        { status: failure.response.status },
      );
    }

    return ApiException.upstreamError('The card gateway could not be reached.');
  }
}
