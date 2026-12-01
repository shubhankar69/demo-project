import { HttpStatus } from '@nestjs/common';

import { ErrorCode } from '@demo/contracts';
import { ApiException } from '@demo/platform';

import { toPublicException, toServiceError } from './error-mapping';
import {
  UpstreamResponseError,
  UpstreamTimeoutError,
  UpstreamUnavailableError,
} from './upstream-error';

/** The status and the code of an exception, which is what the tests assert on. */
function shape(error: ApiException): { status: number; code: string } {
  const payload = error.getResponse() as { code: string };
  return { status: error.getStatus(), code: payload.code };
}

describe('toPublicException', () => {
  describe('a timeout', () => {
    it('is a 504 on an ordinary call', () => {
      const error = toPublicException(new UpstreamTimeoutError('payment', 5000));

      expect(shape(error)).toEqual({
        status: HttpStatus.GATEWAY_TIMEOUT,
        code: ErrorCode.UPSTREAM_TIMEOUT,
      });
    });

    it('is a 401 on the gate, because the caller cannot be confirmed', () => {
      const error = toPublicException(new UpstreamTimeoutError('identity', 3000), {
        failClosed: true,
      });

      expect(shape(error)).toEqual({
        status: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHENTICATED,
      });
    });
  });

  describe('an unreachable service', () => {
    it('is a 502 on an ordinary call', () => {
      const error = toPublicException(new UpstreamUnavailableError('payment'));

      expect(shape(error)).toEqual({
        status: HttpStatus.BAD_GATEWAY,
        code: ErrorCode.UPSTREAM_ERROR,
      });
    });

    it('is a 401 on the gate', () => {
      const error = toPublicException(new UpstreamUnavailableError('identity'), {
        failClosed: true,
      });

      expect(shape(error)).toEqual({
        status: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHENTICATED,
      });
    });
  });

  describe('an error answer from an internal service', () => {
    it('maps a 400 to a 400', () => {
      const error = toPublicException(
        new UpstreamResponseError('payment', 400, 'VALIDATION_FAILED', 'Bad body'),
      );

      expect(shape(error)).toEqual({
        status: HttpStatus.BAD_REQUEST,
        code: ErrorCode.VALIDATION_FAILED,
      });
    });

    it('maps a 401 to a 401', () => {
      const error = toPublicException(
        new UpstreamResponseError('identity', 401, 'UNAUTHENTICATED', 'Wrong password'),
      );

      expect(shape(error)).toEqual({
        status: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHENTICATED,
      });
    });

    it('keeps the decline reason on a 402', () => {
      const error = toPublicException(
        new UpstreamResponseError('payment', 402, 'PAYMENT_DECLINED', 'The card was declined.', {
          failureCode: 'card_declined',
        }),
      );

      expect(shape(error)).toEqual({
        status: HttpStatus.PAYMENT_REQUIRED,
        code: ErrorCode.PAYMENT_DECLINED,
      });

      const payload = error.getResponse() as { message: string; details: Record<string, unknown> };
      expect(payload.message).toBe('The card was declined.');
      expect(payload.details.failureCode).toBe('card_declined');
    });

    it('maps a 403 to a 403', () => {
      const error = toPublicException(
        new UpstreamResponseError('identity', 403, 'FORBIDDEN', 'This account is suspended.'),
      );

      expect(shape(error)).toEqual({
        status: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
      });
    });

    it('maps a 404 to a 404', () => {
      const error = toPublicException(
        new UpstreamResponseError('payment', 404, 'NOT_FOUND', 'No transaction with that id.'),
      );

      expect(shape(error)).toEqual({
        status: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
      });
    });

    it('maps a 409 to a 409', () => {
      const error = toPublicException(
        new UpstreamResponseError('payment', 409, 'IDEMPOTENCY_KEY_REUSED', 'Key reused.'),
      );

      expect(shape(error)).toEqual({
        status: HttpStatus.CONFLICT,
        code: ErrorCode.IDEMPOTENCY_KEY_REUSED,
      });
    });

    it('maps a 429 to a 429', () => {
      const error = toPublicException(
        new UpstreamResponseError('payment', 429, 'RATE_LIMITED', 'Slow down.'),
      );

      expect(shape(error)).toEqual({
        status: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.RATE_LIMITED,
      });
    });

    it('maps a 500 to a 502, because the caller is not to blame', () => {
      const error = toPublicException(
        new UpstreamResponseError('payment', 500, 'INTERNAL_ERROR', 'Something went wrong.'),
      );

      expect(shape(error)).toEqual({
        status: HttpStatus.BAD_GATEWAY,
        code: ErrorCode.UPSTREAM_ERROR,
      });
    });

    it('does not leak the internal status or message on a 5xx', () => {
      const error = toPublicException(
        new UpstreamResponseError('payment', 503, 'INTERNAL_ERROR', 'Database on fire.'),
      );

      const payload = error.getResponse() as { message: string };
      expect(payload.message).not.toContain('Database on fire');
    });

    it('maps a status it does not know to a 502', () => {
      const error = toPublicException(
        new UpstreamResponseError('payment', 418, 'TEAPOT', 'I am a teapot.'),
      );

      expect(shape(error)).toEqual({
        status: HttpStatus.BAD_GATEWAY,
        code: ErrorCode.UPSTREAM_ERROR,
      });
    });
  });

  it('turns anything else into a 500', () => {
    const error = toPublicException(new Error('something odd'));

    expect(shape(error)).toEqual({
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.INTERNAL_ERROR,
    });
  });
});

describe('toServiceError', () => {
  it('reads the code, the message and the details off an exception', () => {
    const error = ApiException.declined('The card was declined.', { failureCode: 'card_declined' });

    expect(toServiceError(error)).toEqual({
      code: ErrorCode.PAYMENT_DECLINED,
      message: 'The card was declined.',
      details: { failureCode: 'card_declined' },
    });
  });

  it('does not leak an unknown error', () => {
    expect(toServiceError(new Error('boom'))).toEqual({
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Something went wrong.',
    });
  });
});
