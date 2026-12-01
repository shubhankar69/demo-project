import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { ErrorCode } from '@demo/contracts';

import { ApiException } from '../errors/api-exception';
import { REQUEST_ID } from '../middleware/request-id.middleware';

/**
 * Turns any thrown error into the documented error envelope:
 *
 *   { "error": { "code": "...", "message": "...", "details": {} }, "requestId": "..." }
 *
 * Nothing internal is leaked — a 500 returns a fixed message and the detail
 * stays in the log.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const requestId = request[REQUEST_ID] ?? 'unknown';
    const { status, body } = this.toEnvelope(exception, requestId);

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `${request.method} ${request.url} -> ${status} (requestId ${requestId})`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json(body);
  }

  private toEnvelope(
    exception: unknown,
    requestId: string,
  ): {
    status: number;
    body: { error: { code: string; message: string; details?: unknown }; requestId: string };
  } {
    if (exception instanceof ApiException) {
      const payload = exception.getResponse() as {
        code: string;
        message: string;
        details?: unknown;
      };
      return {
        status: exception.getStatus(),
        body: {
          error: {
            code: payload.code,
            message: payload.message,
            ...(payload.details ? { details: payload.details } : {}),
          },
          requestId,
        },
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();

      if (typeof payload === 'string') {
        return {
          status,
          body: { error: { code: this.defaultCode(status), message: payload }, requestId },
        };
      }

      const record = payload as Record<string, unknown>;
      const message = Array.isArray(record.message)
        ? (record.message as string[]).join('; ')
        : typeof record.message === 'string'
          ? record.message
          : exception.message;

      return {
        status,
        body: {
          error: {
            code: this.defaultCode(status),
            message,
            ...(record.details ? { details: record.details } : {}),
          },
          requestId,
        },
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: {
        error: { code: ErrorCode.INTERNAL_ERROR, message: 'Something went wrong.' },
        requestId,
      },
    };
  }

  /** Picks the default code for a status that arrived without one. */
  private defaultCode(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return ErrorCode.VALIDATION_FAILED;
      case HttpStatus.UNAUTHORIZED:
        return ErrorCode.UNAUTHENTICATED;
      case HttpStatus.FORBIDDEN:
        return ErrorCode.FORBIDDEN;
      case HttpStatus.NOT_FOUND:
        return ErrorCode.NOT_FOUND;
      case HttpStatus.TOO_MANY_REQUESTS:
        return ErrorCode.RATE_LIMITED;
      case HttpStatus.BAD_GATEWAY:
        return ErrorCode.UPSTREAM_ERROR;
      case HttpStatus.GATEWAY_TIMEOUT:
        return ErrorCode.UPSTREAM_TIMEOUT;
      default:
        return ErrorCode.INTERNAL_ERROR;
    }
  }
}
