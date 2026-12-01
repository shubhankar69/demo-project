import { Controller, Get, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';

import { ApiError, DashboardResponse, MeResponse, ServiceOutcome, TransactionView } from '@demo/contracts';
import { BearerTokenGuard } from '@demo/platform';

import { Aggregate, serviceOk } from '../common/aggregate';
import { bearerOf, callerOf } from '../common/caller';
import { EnvelopeInterceptor } from '../common/envelope.interceptor';
import { RateLimit, RateLimitGuard } from '../common/rate-limit.guard';
import { IdentityClient, toAuthUser } from '../identity/identity.client';
import { PaymentsClient } from '../payments/payments.client';
import { toServiceError } from '../upstream/error-mapping';

import { summarise } from './summary';

/** How many transactions the summary is derived from. */
const SUMMARY_LIMIT = 100;

/** How many transactions the dashboard shows. */
const RECENT_LIMIT = 20;

/** The result of the payment service call in a fan-out. */
interface PaymentFanOut {
  /** The transactions, when the call succeeded. */
  items: TransactionView[];
  /** The failure, when it did not. */
  error?: ApiError;
}

/**
 * The aggregated reads.
 *
 * Both routes fan out to the identity service and the payment service, and
 * the two calls run at the same time. The read costs the slower of the two,
 * not the sum.
 *
 * The two calls are not equal, though. Identity is the gate: if it cannot
 * answer, the caller cannot be confirmed and the request fails. The payment
 * call may degrade: the answer still comes back, marked `partial`, with the
 * payment service named in the `services` block.
 */
@Controller('api/v1')
@UseGuards(BearerTokenGuard)
@UseInterceptors(EnvelopeInterceptor)
export class AccountController {
  constructor(
    private readonly identity: IdentityClient,
    private readonly payments: PaymentsClient,
  ) {}

  /** The signed-in user and a summary of their transactions. */
  @Get('me')
  @UseGuards(RateLimitGuard)
  @RateLimit('default')
  async me(@Req() request: Request): Promise<Aggregate<MeResponse>> {
    const caller = callerOf(request);
    const bearer = bearerOf(request);

    const [identityOutcome, paymentOutcome] = await Promise.allSettled([
      this.identity.findUser(caller.userId, bearer),
      this.fetchTransactions(caller.userId, SUMMARY_LIMIT, bearer),
    ]);

    // The gate. If the caller cannot be confirmed, nothing is answered.
    if (identityOutcome.status === 'rejected') {
      throw identityOutcome.reason;
    }

    const payment = this.settle(paymentOutcome);

    return new Aggregate(
      {
        user: toAuthUser(identityOutcome.value),
        summary: summarise(payment.items),
      },
      payment.error !== undefined,
      {
        identity: serviceOk(),
        payment: this.paymentOutcome(payment),
      },
    );
  }

  /** The signed-in user and their most recent transactions. */
  @Get('dashboard')
  @UseGuards(RateLimitGuard)
  @RateLimit('default')
  async dashboard(@Req() request: Request): Promise<Aggregate<DashboardResponse>> {
    const caller = callerOf(request);
    const bearer = bearerOf(request);

    const [identityOutcome, paymentOutcome] = await Promise.allSettled([
      this.identity.findUser(caller.userId, bearer),
      this.fetchTransactions(caller.userId, RECENT_LIMIT, bearer),
    ]);

    // The gate. If the caller cannot be confirmed, nothing is answered.
    if (identityOutcome.status === 'rejected') {
      throw identityOutcome.reason;
    }

    const payment = this.settle(paymentOutcome);

    return new Aggregate(
      {
        user: toAuthUser(identityOutcome.value),
        recentTransactions: payment.items,
      },
      payment.error !== undefined,
      {
        identity: serviceOk(),
        payment: this.paymentOutcome(payment),
      },
    );
  }

  /**
   * The payment half of the fan-out.
   *
   * It never throws: a failed read is something the answer reports, not
   * something that ends the request.
   */
  private async fetchTransactions(
    userId: string,
    limit: number,
    bearer: string,
  ): Promise<PaymentFanOut> {
    try {
      const page = await this.payments.list(userId, limit, undefined, bearer);
      return { items: page.items };
    } catch (error) {
      return { items: [], error: toServiceError(error) };
    }
  }

  /** The payment call always settles; the identity call may not. */
  private settle(outcome: PromiseSettledResult<PaymentFanOut>): PaymentFanOut {
    if (outcome.status === 'rejected') {
      return { items: [], error: toServiceError(outcome.reason) };
    }
    return outcome.value;
  }

  /** How the payment service fared. */
  private paymentOutcome(payment: PaymentFanOut): ServiceOutcome {
    if (payment.error === undefined) return serviceOk();
    return { ok: false, error: payment.error };
  }
}
