import { HttpException, HttpStatus } from '@nestjs/common';

import { ErrorCode } from '@demo/contracts';

/**
 * The error every service raises, and the envelope every service returns.
 *
 * One exception type in one place, so the error code, the HTTP status and the
 * shape of the response body cannot drift apart between services.
 */
export class ApiException extends HttpException {
  constructor(
    status: HttpStatus,
    code: ErrorCode | string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super({ code, message, details }, status);
  }

  static badRequest(message: string, details?: Record<string, unknown>): ApiException {
    return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, message, details);
  }

  static unauthenticated(message = 'Authentication is required.'): ApiException {
    return new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, message);
  }

  static tokenExpired(message = 'The token has expired.'): ApiException {
    return new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.TOKEN_EXPIRED, message);
  }

  static forbidden(message = 'You do not have permission to do that.'): ApiException {
    return new ApiException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, message);
  }

  static notFound(message = 'Not found.'): ApiException {
    return new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, message);
  }

  static internal(message = 'Something went wrong.'): ApiException {
    return new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, ErrorCode.INTERNAL_ERROR, message);
  }

  /** The card was declined. This is a normal answer, not a fault. */
  static declined(message: string, details?: Record<string, unknown>): ApiException {
    return new ApiException(HttpStatus.PAYMENT_REQUIRED, ErrorCode.PAYMENT_DECLINED, message, details);
  }

  /** The one-time key was already used for a different payment. */
  static idempotencyKeyReused(message: string, details?: Record<string, unknown>): ApiException {
    return new ApiException(
      HttpStatus.CONFLICT,
      ErrorCode.IDEMPOTENCY_KEY_REUSED,
      message,
      details,
    );
  }

  /** An upstream service answered with something unusable. */
  static upstreamError(message: string, details?: Record<string, unknown>): ApiException {
    return new ApiException(HttpStatus.BAD_GATEWAY, ErrorCode.UPSTREAM_ERROR, message, details);
  }

  /** An upstream service did not answer in time. */
  static upstreamTimeout(message: string, details?: Record<string, unknown>): ApiException {
    return new ApiException(HttpStatus.GATEWAY_TIMEOUT, ErrorCode.UPSTREAM_TIMEOUT, message, details);
  }
}
