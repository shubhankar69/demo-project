/**
 * The failures an internal service call can end in.
 *
 * They are typed rather than flattened into one error, because the public
 * answer differs: a timeout is a `504`, an unreachable service is a `502`,
 * an open circuit is a `502` as well, and all three are a `401` when the
 * call was the auth gate and the aggregator cannot confirm who the caller
 * is.
 */

/** The service did not answer within its budget. */
export class UpstreamTimeoutError extends Error {
  constructor(
    readonly service: string,
    readonly timeoutMs: number,
  ) {
    super(`${service} did not answer within ${timeoutMs}ms.`);
    this.name = 'UpstreamTimeoutError';
  }
}

/** The service could not be reached at all. */
export class UpstreamUnavailableError extends Error {
  constructor(
    readonly service: string,
    readonly reason?: string,
  ) {
    super(`${service} could not be reached.`);
    this.name = 'UpstreamUnavailableError';
  }
}

/** The service answered, and the answer was an error. */
export class UpstreamResponseError extends Error {
  constructor(
    readonly service: string,
    readonly status: number,
    readonly code: string,
    readonly message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'UpstreamResponseError';
  }
}

/**
 * The circuit is open, so no call was made at all.
 *
 * It is not the same thing as a timeout: the dependency answered, by
 * refusing. It means the dependency has been failing for long enough that
 * the aggregator stopped trying.
 */
export class UpstreamCircuitOpenError extends Error {
  constructor(readonly service: string) {
    super(`${service} is not answering. Its circuit is open, so no call was attempted.`);
    this.name = 'UpstreamCircuitOpenError';
  }
}
