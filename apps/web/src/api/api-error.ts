/**
 * The error every failed call carries.
 *
 * The aggregator answers with the documented error envelope, so the client
 * reads the code, the message, the details and the request id off it and
 * hands the caller one shape.
 */
export class ApiError extends Error {
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;
  readonly requestId: string | undefined;
  readonly status: number;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
    requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  /** The session is gone. The client tries one refresh before giving up. */
  get isAuthFailure(): boolean {
    return this.status === 401;
  }

  /** The failure is worth retrying with the same one-time key. */
  get isRetryable(): boolean {
    return (
      this.status === 0 ||
      this.status === 429 ||
      this.status === 500 ||
      this.status === 502 ||
      this.status === 504
    );
  }
}

/** The error a network failure produces: no response at all. */
export function networkError(message = 'The request could not reach the server.'): ApiError {
  return new ApiError(0, 'NETWORK_ERROR', message);
}
