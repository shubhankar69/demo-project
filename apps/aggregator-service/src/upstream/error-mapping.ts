import { HttpStatus } from '@nestjs/common';

import { ApiError, ErrorCode } from '@demo/contracts';
import { ApiException } from '@demo/platform';

import {
  UpstreamCircuitOpenError,
  UpstreamResponseError,
  UpstreamTimeoutError,
  UpstreamUnavailableError,
} from './upstream-error';

export interface UpstreamMapping {
  /**
   * Set on the calls that confirm who the caller is.
   *
   * When the aggregator cannot confirm the caller it fails closed: the
   * answer is `401 UNAUTHENTICATED` and nothing downstream happens, because
   * "we do not know who you are" is the honest answer and no charge may be
   * attempted.
   */
  failClosed?: boolean;
}

const GATE_CLOSED_MESSAGE = 'We could not confirm who you are. Please sign in again.';

/**
 * Turns an internal service's failure into the public error.
 *
 * The internal status is mapped onto a public status and a public code. The
 * internal text is not passed through: the aggregator writes its own
 * message, except where the message is the answer to the customer — a
 * decline reason, a suspended account, a key conflict.
 */
export function toPublicException(error: unknown, mapping: UpstreamMapping = {}): ApiException {
  if (error instanceof UpstreamTimeoutError) {
    return mapping.failClosed
      ? gateClosed()
      : ApiException.upstreamTimeout('The request took too long. Please try again.', {
          service: error.service,
        });
  }

  if (error instanceof UpstreamUnavailableError) {
    return mapping.failClosed
      ? gateClosed()
      : ApiException.upstreamError('An internal service could not be reached.', {
          service: error.service,
        });
  }

  if (error instanceof UpstreamCircuitOpenError) {
    // The dependency answered, by refusing. It is down, and the aggregator
    // has stopped trying.
    return mapping.failClosed
      ? gateClosed()
      : ApiException.upstreamError('An internal service is not answering. Please try again.', {
          service: error.service,
        });
  }

  if (error instanceof UpstreamResponseError) {
    return toPublicResponse(error);
  }

  return ApiException.internal();
}

/** The answer for a failure on a call that confirms the caller. */
function gateClosed(): ApiException {
  return new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, GATE_CLOSED_MESSAGE);
}

/** Maps the internal service's own error envelope onto the public one. */
function toPublicResponse(error: UpstreamResponseError): ApiException {
  switch (error.status) {
    case HttpStatus.BAD_REQUEST:
      return ApiException.badRequest('The request was not valid.', error.details);

    case HttpStatus.UNAUTHORIZED:
      return new ApiException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.UNAUTHENTICATED,
        'The email or password is incorrect.',
      );

    case HttpStatus.PAYMENT_REQUIRED:
      // The decline reason is the answer the customer needs.
      return ApiException.declined(error.message, error.details);

    case HttpStatus.FORBIDDEN:
      return ApiException.forbidden(error.message);

    case HttpStatus.NOT_FOUND:
      return ApiException.notFound(error.message);

    case HttpStatus.CONFLICT:
      return ApiException.idempotencyKeyReused(error.message, error.details);

    case HttpStatus.TOO_MANY_REQUESTS:
      return new ApiException(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCode.RATE_LIMITED,
        'Too many requests. Try again in a moment.',
      );

    default:
      // An internal 5xx is not the caller's fault, and the internal status is
      // not leaked.
      return ApiException.upstreamError('An internal service did not answer correctly.', {
        service: error.service,
      });
  }
}

/**
 * The failure recorded against a service in the `services` block of a partial
 * response.
 */
export function toServiceError(error: unknown): ApiError {
  if (error instanceof ApiException) {
    const payload = error.getResponse() as {
      code?: string;
      message?: string;
      details?: Record<string, unknown>;
    };

    return {
      code: payload.code ?? ErrorCode.INTERNAL_ERROR,
      message: payload.message ?? 'Something went wrong.',
      ...(payload.details ? { details: payload.details } : {}),
    };
  }

  return { code: ErrorCode.INTERNAL_ERROR, message: 'Something went wrong.' };
}
