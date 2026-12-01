import axios from 'axios';
import type { AxiosError, AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios';
import axiosRetry from 'axios-retry';
import CircuitBreaker from 'opossum';

/**
 * A call to another service, with the resilience rules around it.
 *
 * The rules are the same everywhere in the platform, so they live here once:
 *
 * - **A deadline.** The whole call has a budget. One attempt may use all of
 *   it, so a failure that comes back fast leaves room for another attempt
 *   and a failure that used the budget leaves none.
 * - **Retries with exponential backoff.** A failure that is worth trying
 *   again is tried again, with a gap that doubles each time.
 * - **A circuit breaker.** After a run of failures the breaker opens, and
 *   calls are refused without being made at all. A dependency that is down
 *   should cost a millisecond, not a timeout.
 *
 * The breaker is opossum and the retry is axios-retry. This module is the
 * adapter that gives them the semantics the platform wants.
 */
export interface ResilienceConfig {
  /**
   * The deadline for the whole call, in milliseconds. It is also the cap on
   * any one attempt.
   */
  timeoutMs: number;
  /** The most attempts, including the first. */
  maxAttempts: number;
  /** The first backoff. Each one after it doubles. */
  backoffBaseMs: number;
  /** The ceiling on a backoff. */
  backoffMaxMs: number;
  /** The share of failures in the window that opens the circuit. */
  errorThresholdPercentage: number;
  /** How many calls in the window before the share is considered. */
  volumeThreshold: number;
  /** The window the share is measured over. */
  rollingCountTimeoutMs: number;
  /** How long the circuit stays open before a probe is let through. */
  circuitResetMs: number;
}

export const DEFAULT_RESILIENCE: ResilienceConfig = {
  timeoutMs: 3_000,
  maxAttempts: 3,
  backoffBaseMs: 100,
  backoffMaxMs: 2_000,
  errorThresholdPercentage: 50,
  volumeThreshold: 5,
  rollingCountTimeoutMs: 10_000,
  circuitResetMs: 30_000,
};

/** The property the start of the call is stamped under on the request. */
const STARTED_AT = '__resilienceStartedAt';

/**
 * The delay before the next attempt.
 *
 * The delay doubles each time and is capped. Half of it is fixed and half is
 * random, so a dependency that recovers is not hit by every caller at the
 * same instant, but no retry comes back immediately either.
 */
export function backoffDelay(retryCount: number, config: ResilienceConfig): number {
  const exponential = Math.min(
    config.backoffBaseMs * 2 ** (retryCount - 1),
    config.backoffMaxMs,
  );

  return Math.round(exponential / 2 + Math.random() * (exponential / 2));
}

/**
 * Whether the failure is worth another attempt.
 *
 * A request that was rejected is rejected the same way next time: a decline,
 * a validation failure and a conflict are all final answers. A request that
 * got no answer at all, or a server error, is worth trying again.
 */
export function isRetryableFailure(error: AxiosError): boolean {
  if (error.code === 'ERR_CANCELED') {
    return false;
  }

  if (error.response) {
    return error.response.status >= 500;
  }

  // No response at all, so the request never got an answer.
  return true;
}

/**
 * Whether the failure says the dependency is unhealthy.
 *
 * This is what the breaker counts. A rejected request says the caller asked
 * for something wrong; it says nothing about the dependency's health, so it
 * does not count.
 */
export function isDependencyFailure(error: AxiosError): boolean {
  return isRetryableFailure(error);
}

/** True when the call was refused because the circuit was open. */
export function isCircuitOpenError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error as AxiosError).code === 'EOPENBREAKER'
  );
}

/**
 * The HTTP client for one dependency.
 *
 * It holds the circuit, so the circuit is per dependency and per process.
 * A shared one would need a store, and the aggregator deliberately has none.
 */
export class ResilientHttpClient {
  private readonly http: AxiosInstance;
  private readonly breaker: CircuitBreaker;

  constructor(
    readonly name: string,
    private readonly config: ResilienceConfig,
  ) {
    this.http = axios.create({ timeout: config.timeoutMs });

    // The budget. It is stamped once per call and read on every retry, so
    // the attempts share it rather than each getting the whole of it.
    this.http.interceptors.request.use((requestConfig) => {
      if (!requestConfig[STARTED_AT]) {
        requestConfig[STARTED_AT] = Date.now();
      }
      return requestConfig;
    });

    axiosRetry(this.http, {
      retries: Math.max(0, config.maxAttempts - 1),
      retryDelay: (retryCount) => backoffDelay(retryCount, config),
      retryCondition: (error: AxiosError) => isRetryableFailure(error),
      // Each attempt gets the cap again. The total is the budget, and it is
      // enforced below.
      shouldResetTimeout: true,
      onRetry: (retryCount, error, requestConfig) => {
        const elapsed = Date.now() - requestConfig[STARTED_AT];
        const remaining = config.timeoutMs - elapsed;

        if (remaining <= 0) {
          // No budget left for another attempt. Throwing here stops the
          // retry chain and the original failure is the answer.
          throw error;
        }

        requestConfig.timeout = Math.min(config.timeoutMs, remaining);
      },
    });

    this.breaker = new CircuitBreaker(
      (requestConfig: AxiosRequestConfig) => this.http.request(requestConfig),
      {
        // The timeout is axios's job, not opossum's. opossum would apply it
        // to the whole chain, and the chain has its own budget.
        timeout: false,
        errorThresholdPercentage: config.errorThresholdPercentage,
        volumeThreshold: config.volumeThreshold,
        rollingCountTimeout: config.rollingCountTimeoutMs,
        rollingCountBuckets: 10,
        resetTimeout: config.circuitResetMs,
        // opossum's error filter returns true for an error that should NOT
        // count as a failure. A rejected request does not count.
        errorFilter: (error: AxiosError) => !isDependencyFailure(error),
      },
    );
  }

  /** Where the circuit is: `closed`, `open` or `halfOpen`. */
  get state(): string {
    if (this.breaker.opened) return 'open';
    if (this.breaker.halfOpen) return 'halfOpen';
    return 'closed';
  }

  /** How many calls have failed in a row. */
  get failureCount(): number {
    return this.breaker.stats.failures;
  }

  /** Makes the call, with the deadline, the retries and the breaker around it. */
  async request<T>(config: AxiosRequestConfig): Promise<AxiosResponse<T>> {
    return this.breaker.fire(config) as Promise<AxiosResponse<T>>;
  }
}
