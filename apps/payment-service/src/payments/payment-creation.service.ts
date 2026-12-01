import { Inject, Injectable } from '@nestjs/common';

import { UserRole } from '@demo/contracts';
import { ApiException } from '@demo/platform';

import { PAYMENT_GATEWAY, PaymentGateway } from '../gateway/payment-gateway';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { fingerprintOf } from './idempotency';
import { TransactionPresenter, TransactionView } from './transaction.presenter';
import { TransactionWithEvents, TransactionsRepository } from './transactions.repository';

export interface CreatePaymentResult {
  transaction: TransactionView;
  replayed: boolean;
}

/**
 * Making a payment happen — exactly once.
 *
 * This is the whole of the write side of the payment service: record the
 * attempt, guard it against a repeat, charge the card, and write down what
 * happened. Reading payments is a different job and lives elsewhere.
 */
@Injectable()
export class PaymentCreationService {
  constructor(
    private readonly transactions: TransactionsRepository,
    private readonly presenter: TransactionPresenter,
    @Inject(PAYMENT_GATEWAY)
    private readonly gateway: PaymentGateway,
  ) {}

  /**
   * Charges a card, at most once for a given one-time key.
   *
   * The row is written before the card is charged, so there is always a
   * record even if the process dies in between. The unique constraint on
   * `(user_id, idempotency_key)` is what stops a second charge: if the insert
   * fails, the existing row is loaded and either replayed or refused.
   */
  async create(
    caller: { userId: string; role: UserRole },
    idempotencyKey: string,
    body: CreatePaymentDto,
  ): Promise<CreatePaymentResult> {
    const fingerprint = fingerprintOf({
      amountCents: body.amountCents,
      currency: body.currency,
      cardToken: body.cardToken,
    });

    let transaction: TransactionWithEvents;

    try {
      transaction = await this.transactions.create({
        userId: caller.userId,
        idempotencyKey,
        requestFingerprint: fingerprint,
        amountCents: body.amountCents,
        currency: body.currency,
        gateway: 'mock-stripe',
      });
    } catch (error) {
      if (TransactionsRepository.isUniqueViolation(error)) {
        return this.replayOrRefuse(caller.userId, idempotencyKey, fingerprint);
      }
      throw error;
    }

    await this.transactions.appendEvent(transaction.id, 'payment_started', {
      description: body.description ?? null,
      amountCents: body.amountCents,
      currency: body.currency,
      idempotencyKey,
    });

    return this.charge(transaction, body);
  }

  /**
   * The key has been used before. The same fingerprint means the same payment
   * and the stored outcome is replayed; a different fingerprint means the key
   * was reused for a different payment and is refused.
   */
  private async replayOrRefuse(
    userId: string,
    idempotencyKey: string,
    fingerprint: string,
  ): Promise<CreatePaymentResult> {
    const existing = await this.transactions.findByIdempotencyKey(userId, idempotencyKey);

    if (!existing) {
      // The row vanished between the constraint firing and this read. Treat it
      // as a conflict rather than charging on a guess.
      throw ApiException.idempotencyKeyReused(
        'This payment key was already used for a different payment.',
      );
    }

    if (existing.requestFingerprint !== fingerprint) {
      throw ApiException.idempotencyKeyReused(
        'This payment key was already used for a different amount.',
        { idempotencyKey },
      );
    }

    await this.transactions.appendEvent(existing.id, 'payment_replayed', {
      idempotencyKey,
      originalStatus: existing.status,
    });

    return { transaction: this.presenter.present(existing), replayed: true };
  }

  /** Charges the card and writes down what happened. */
  private async charge(
    transaction: TransactionWithEvents,
    body: CreatePaymentDto,
  ): Promise<CreatePaymentResult> {
    let result;

    try {
      result = await this.gateway.charge({
        idempotencyKey: transaction.idempotencyKey,
        amountCents: Number(transaction.amountCents),
        currency: transaction.currency,
        cardToken: body.cardToken,
      });
    } catch (error) {
      // The gateway did not answer. The attempt is recorded as failed so that
      // a retry replays the stored outcome rather than charging again.
      const failureCode =
        error instanceof ApiException && error.getStatus() === 504
          ? 'gateway_timeout'
          : 'gateway_error';

      const failed = await this.transactions.markFailed(transaction.id, {
        failureCode,
        failureMessage: 'The card could not be charged.',
      });

      await this.transactions.appendEvent(failed.id, 'payment_failed', { failureCode });

      throw error;
    }

    if (result.status === 'succeeded') {
      const succeeded = await this.transactions.markSucceeded(transaction.id, {
        cardBrand: result.cardBrand,
        cardLast4: result.cardLast4,
        gatewayRef: result.reference,
      });

      await this.transactions.appendEvent(succeeded.id, 'payment_succeeded', {
        gatewayRef: result.reference,
        cardBrand: result.cardBrand,
        cardLast4: result.cardLast4,
      });

      return { transaction: this.presenter.present(succeeded), replayed: false };
    }

    const failureCode = result.failureCode ?? 'card_declined';
    const failureMessage = result.failureMessage ?? 'The card was declined.';

    const failed = await this.transactions.markFailed(transaction.id, {
      failureCode,
      failureMessage,
      gatewayRef: result.reference,
    });

    await this.transactions.appendEvent(failed.id, 'payment_failed', {
      failureCode,
      gatewayRef: result.reference,
    });

    throw ApiException.declined(failureMessage, {
      transactionId: failed.id,
      failureCode,
      cardBrand: result.cardBrand,
      cardLast4: result.cardLast4,
    });
  }
}
