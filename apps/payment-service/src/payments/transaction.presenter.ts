import { Injectable } from '@nestjs/common';

import { TransactionEventType, TransactionEventView, TransactionView } from '@demo/contracts';

import { TransactionWithEvents } from './transactions.repository';

/**
 * The shape a transaction takes on the wire.
 *
 * These types live in `@demo/contracts` so the aggregator and the web app
 * share one definition with this service. They are re-exported here because
 * that is where the code that produces them lives.
 */
export type { TransactionEventView, TransactionView };

/**
 * Turns stored rows into the shape the API returns.
 *
 * One responsibility, and no rules in it: it does not decide whether a
 * transaction may be seen, and it does not touch the database.
 */
@Injectable()
export class TransactionPresenter {
  present(transaction: TransactionWithEvents): TransactionView {
    const started = transaction.events?.find(
      (event) => event.eventType === 'payment_started',
    );
    const description = (started?.payload as Record<string, unknown> | null)?.description;

    return {
      id: transaction.id,
      userId: transaction.userId,
      amountCents: Number(transaction.amountCents),
      currency: transaction.currency,
      status: transaction.status as TransactionView['status'],
      cardBrand: transaction.cardBrand,
      cardLast4: transaction.cardLast4,
      description: typeof description === 'string' ? description : null,
      gateway: transaction.gateway,
      gatewayRef: transaction.gatewayRef,
      failureCode: transaction.failureCode,
      failureMessage: transaction.failureMessage,
      createdAt: transaction.createdAt.toISOString(),
      updatedAt: transaction.updatedAt.toISOString(),
    };
  }

  presentEvent(event: {
    id: string;
    transactionId: string;
    eventType: string;
    payload: unknown;
    createdAt: Date;
  }): TransactionEventView {
    return {
      id: event.id,
      transactionId: event.transactionId,
      type: event.eventType as TransactionEventType,
      payload: (event.payload ?? {}) as Record<string, unknown>,
      createdAt: event.createdAt.toISOString(),
    };
  }
}
