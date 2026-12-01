import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { Request } from 'express';

import { CreatePaymentResult, TransactionPage } from '@demo/contracts';
import { ApiException, BearerTokenGuard } from '@demo/platform';

import { AccessPolicy } from '../common/access-policy';
import { Aggregate, serviceOk } from '../common/aggregate';
import { bearerOf, callerOf } from '../common/caller';
import { EnvelopeInterceptor } from '../common/envelope.interceptor';
import { RateLimit, RateLimitGuard } from '../common/rate-limit.guard';
import { IdentityClient } from '../identity/identity.client';

import { CreatePaymentDto } from './dto/create-payment.dto';
import { PaymentsClient } from './payments.client';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/** The shape of a one-time key: a UUID, at most 128 characters. */
const IDEMPOTENCY_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The shape of a user id. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Payments, on the public API.
 *
 * The browser reaches these routes and nothing else. Each one forwards the
 * customer's own Bearer token to the payment service, and the one-time key
 * unchanged.
 */
@Controller('api/v1/payments')
@UseGuards(BearerTokenGuard)
@UseInterceptors(EnvelopeInterceptor)
export class PaymentsController {
  constructor(
    private readonly identity: IdentityClient,
    private readonly payments: PaymentsClient,
    private readonly policy: AccessPolicy,
  ) {}

  /**
   * Charges a card.
   *
   * The identity service is asked to confirm the caller first. If it cannot,
   * the request stops here: no charge is attempted and the answer is `401`.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit('default')
  async create(
    @Req() request: Request,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: CreatePaymentDto,
  ): Promise<Aggregate<CreatePaymentResult>> {
    const bearer = bearerOf(request);
    const key = this.parseIdempotencyKey(idempotencyKey);

    // The gate in front of the money. The payment service is not called
    // until the caller has been confirmed.
    await this.identity.verify(bearer);

    const result = await this.payments.create(body, bearer, key);

    return new Aggregate(result, false, {
      identity: { ok: true },
      payment: serviceOk(),
    });
  }

  /** Lists transactions, newest first. */
  @Get()
  @UseGuards(RateLimitGuard)
  @RateLimit('default')
  async list(
    @Req() request: Request,
    @Query('userId') userId?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<Aggregate<TransactionPage>> {
    const caller = callerOf(request);
    const bearer = bearerOf(request);

    const target = userId ? this.parseUserId(userId) : caller.userId;

    // A customer is confined to their own account. An agent or an
    // administrator may read any account's transactions.
    this.policy.assertMayReadAccount(caller, target);

    const page = await this.payments.list(
      target,
      this.parseLimit(limit),
      cursor,
      bearer,
    );

    return new Aggregate(page, false, { payment: serviceOk() });
  }

  /** Returns one transaction and its event trail. */
  @Get(':id')
  @UseGuards(RateLimitGuard)
  @RateLimit('default')
  async findOne(
    @Req() request: Request,
    @Param('id') id: string,
  ): Promise<Aggregate<{ transaction: unknown; events: unknown[] }>> {
    const bearer = bearerOf(request);

    if (!UUID.test(id)) {
      throw ApiException.badRequest('The transaction id is not a valid id.');
    }

    const result = await this.payments.findOne(id, bearer);

    return new Aggregate(result, false, { payment: serviceOk() });
  }

  /** The one-time key, checked at the edge before anything is forwarded. */
  private parseIdempotencyKey(raw: string | undefined): string {
    if (!raw || raw.trim().length === 0) {
      throw ApiException.badRequest('An Idempotency-Key header is required.');
    }

    const key = raw.trim();

    if (key.length > 128 || !IDEMPOTENCY_KEY.test(key)) {
      throw ApiException.badRequest(
        'The Idempotency-Key must be a UUID of at most 128 characters.',
      );
    }

    return key;
  }

  /** The account whose transactions are listed. */
  private parseUserId(raw: string): string {
    if (!UUID.test(raw)) {
      throw ApiException.badRequest('userId is not a valid id.');
    }
    return raw;
  }

  /** How many transactions a page holds. */
  private parseLimit(raw?: string): number {
    if (raw === undefined || raw.trim() === '') return DEFAULT_LIMIT;

    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) {
      throw ApiException.badRequest(`limit must be a whole number between 1 and ${MAX_LIMIT}.`);
    }

    return parsed;
  }
}
