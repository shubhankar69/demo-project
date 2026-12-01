import { Injectable } from '@nestjs/common';

import { UserRole } from '@demo/contracts';
import { ApiException } from '@demo/platform';

import { PaymentCursor } from './payment-cursor';
import { TransactionEventView, TransactionPresenter, TransactionView } from './transaction.presenter';
import { TransactionsRepository } from './transactions.repository';

export interface PaymentPage {
  items: TransactionView[];
  nextCursor: string | null;
}

/**
 * Reading payments: one account's history, and one transaction's trail.
 *
 * The write side lives in `PaymentCreationService`. This class never changes
 * anything.
 */
@Injectable()
export class PaymentHistoryService {
  constructor(
    private readonly transactions: TransactionsRepository,
    private readonly presenter: TransactionPresenter,
    private readonly cursor: PaymentCursor,
  ) {}

  /** Lists one account's transactions, newest first. */
  async list(
    caller: { userId: string; role: UserRole },
    userId: string,
    limit: number,
    cursor?: string,
  ): Promise<PaymentPage> {
    if (caller.role === 'customer' && caller.userId !== userId) {
      throw ApiException.forbidden('You may only see your own transactions.');
    }

    const cursorId = cursor ? this.cursor.decode(cursor) : undefined;

    // One more than asked for, so we know whether there is another page.
    const rows = await this.transactions.listForUser(userId, limit + 1, cursorId);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];

    return {
      items: page.map((row) => this.presenter.present(row)),
      nextCursor: hasMore && last ? this.cursor.encode(last.id) : null,
    };
  }

  /** Returns one transaction and its trail. */
  async findOne(
    caller: { userId: string; role: UserRole },
    id: string,
  ): Promise<{ transaction: TransactionView; events: TransactionEventView[] }> {
    const transaction = await this.transactions.findById(id);

    if (!transaction) {
      throw ApiException.notFound('No transaction with that id exists.');
    }

    if (caller.role === 'customer' && transaction.userId !== caller.userId) {
      throw ApiException.forbidden('That transaction belongs to another account.');
    }

    return {
      transaction: this.presenter.present(transaction),
      events: transaction.events.map((event) => this.presenter.presentEvent(event)),
    };
  }
}
