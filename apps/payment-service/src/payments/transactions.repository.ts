import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/client';

import { PrismaService } from '../database/prisma.service';

/** A transaction with its trail. */
export type TransactionWithEvents = Prisma.TransactionGetPayload<{
  include: { events: true };
}>;

export type TransactionEventRow = Prisma.TransactionEventGetPayload<Record<string, never>>;

export interface NewTransaction {
  userId: string;
  idempotencyKey: string;
  requestFingerprint: string;
  amountCents: number;
  currency: string;
  gateway: string;
}

export interface OutcomeFields {
  cardBrand?: string | null;
  cardLast4?: string | null;
  gatewayRef?: string | null;
  failureCode?: string | null;
  failureMessage?: string | null;
}

/**
 * All the database work for transactions.
 *
 * The service above it deals in transactions and outcomes; this class is the
 * only thing that knows how they are stored.
 */
@Injectable()
export class TransactionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Writes the row that records the attempt, before the card is charged. */
  async create(data: NewTransaction): Promise<TransactionWithEvents> {
    return this.prisma.transaction.create({
      data: {
        userId: data.userId,
        idempotencyKey: data.idempotencyKey,
        requestFingerprint: data.requestFingerprint,
        amountCents: BigInt(data.amountCents),
        currency: data.currency,
        status: 'PENDING',
        gateway: data.gateway,
      },
      include: { events: true },
    });
  }

  /** Finds the row a one-time key belongs to. */
  async findByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<TransactionWithEvents | null> {
    return this.prisma.transaction.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: { events: true },
    });
  }

  async findById(id: string): Promise<TransactionWithEvents | null> {
    return this.prisma.transaction.findUnique({
      where: { id },
      include: { events: { orderBy: { createdAt: 'asc' } } },
    });
  }

  /** Marks a transaction as charged. */
  async markSucceeded(id: string, outcome: OutcomeFields): Promise<TransactionWithEvents> {
    return this.prisma.transaction.update({
      where: { id },
      data: {
        status: 'SUCCEEDED',
        cardBrand: outcome.cardBrand ?? null,
        cardLast4: outcome.cardLast4 ?? null,
        gatewayRef: outcome.gatewayRef ?? null,
      },
      include: { events: true },
    });
  }

  /** Marks a transaction as failed. */
  async markFailed(id: string, outcome: OutcomeFields): Promise<TransactionWithEvents> {
    return this.prisma.transaction.update({
      where: { id },
      data: {
        status: 'FAILED',
        failureCode: outcome.failureCode ?? null,
        failureMessage: outcome.failureMessage ?? null,
        gatewayRef: outcome.gatewayRef ?? null,
      },
      include: { events: true },
    });
  }

  /** A page of one account's transactions, newest first. */
  async listForUser(
    userId: string,
    limit: number,
    cursorId?: string,
  ): Promise<TransactionWithEvents[]> {
    return this.prisma.transaction.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      include: { events: true },
    });
  }

  /** Appends to the trail. Events are never updated or deleted. */
  async appendEvent(
    transactionId: string,
    eventType: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await this.prisma.transactionEvent.create({
      data: { transactionId, eventType, payload: payload as Prisma.InputJsonValue },
    });
  }

  /** True when the error is the unique constraint on (user_id, idempotency_key). */
  static isUniqueViolation(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
    );
  }
}
