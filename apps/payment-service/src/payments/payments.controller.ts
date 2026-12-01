import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import { VerifiedToken } from '@demo/contracts';
import { ApiException, BearerTokenGuard, REQUEST_TOKEN } from '@demo/platform';

import { CreatePaymentDto } from './dto/create-payment.dto';
import { PaymentCreationService, CreatePaymentResult } from './payment-creation.service';
import { PaymentHistoryService, PaymentPage } from './payment-history.service';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Payments. These routes are on the internal network: the browser cannot
 * reach them, and the aggregator is the only caller.
 *
 * Every route carries the customer's own Bearer token, forwarded by the
 * aggregator. The payment service verifies it here and takes the account
 * being charged from the token — never from an unverified request field.
 */
@Controller('internal/v1/payments')
@UseGuards(BearerTokenGuard)
export class PaymentsController {
  constructor(
    private readonly creation: PaymentCreationService,
    private readonly history: PaymentHistoryService,
  ) {}

  /** Charges a card. Needs the one-time key the browser generated. */
  @Post()
  @HttpCode(HttpStatus.OK)
  async create(
    @Req() request: Request,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() body: CreatePaymentDto,
  ): Promise<CreatePaymentResult> {
    if (!idempotencyKey || idempotencyKey.trim().length === 0) {
      throw ApiException.badRequest('An Idempotency-Key header is required.');
    }

    return this.creation.create(this.caller(request), idempotencyKey.trim(), body);
  }

  /** Lists one account's transactions, newest first. */
  @Get()
  async list(
    @Req() request: Request,
    @Query('userId', new ParseUUIDPipe()) userId: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<PaymentPage> {
    return this.history.list(
      this.caller(request),
      userId,
      this.parseLimit(limit),
      cursor,
    );
  }

  /** Returns one transaction and its trail. */
  @Get(':id')
  async findOne(
    @Req() request: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<unknown> {
    return this.history.findOne(this.caller(request), id);
  }

  /** The verified caller. The account charged is always the token's subject. */
  private caller(request: Request): VerifiedToken {
    return request[REQUEST_TOKEN] as VerifiedToken;
  }

  private parseLimit(raw?: string): number {
    if (raw === undefined || raw.trim() === '') return DEFAULT_LIMIT;

    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) {
      throw ApiException.badRequest(`limit must be a whole number between 1 and ${MAX_LIMIT}.`);
    }
    return parsed;
  }
}
