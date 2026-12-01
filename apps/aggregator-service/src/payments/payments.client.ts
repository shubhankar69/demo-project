import { Injectable } from '@nestjs/common';

import { CreatePaymentRequest, CreatePaymentResult, TransactionPage } from '@demo/contracts';

import { toPublicException } from '../upstream/error-mapping';
import { UpstreamClient } from '../upstream/upstream.client';

/**
 * The payment service, as the aggregator sees it.
 *
 * The customer's own Bearer token is forwarded unchanged, and so is the
 * `Idempotency-Key` the browser generated. The payment service owns the
 * duplicate protection; the aggregator neither adds to it nor works around
 * it.
 */
@Injectable()
export class PaymentsClient {
  constructor(private readonly upstream: UpstreamClient) {}

  /** Charges a card, at most once per one-time key. */
  async create(
    body: CreatePaymentRequest,
    bearer: string,
    idempotencyKey: string,
  ): Promise<CreatePaymentResult> {
    try {
      return await this.upstream.send<CreatePaymentResult>({
        service: 'payment',
        method: 'POST',
        path: '/internal/v1/payments',
        body,
        bearer,
        idempotencyKey,
      });
    } catch (error) {
      throw toPublicException(error);
    }
  }

  /** Lists one account's transactions, newest first. */
  async list(
    userId: string,
    limit: number,
    cursor: string | undefined,
    bearer: string,
  ): Promise<TransactionPage> {
    try {
      return await this.upstream.send<TransactionPage>({
        service: 'payment',
        method: 'GET',
        path: '/internal/v1/payments',
        query: { userId, limit: String(limit), cursor },
        bearer,
      });
    } catch (error) {
      throw toPublicException(error);
    }
  }

  /** Returns one transaction and its event trail. */
  async findOne(
    id: string,
    bearer: string,
  ): Promise<{ transaction: TransactionPage['items'][number]; events: unknown[] }> {
    try {
      return await this.upstream.send<{
        transaction: TransactionPage['items'][number];
        events: unknown[];
      }>({
        service: 'payment',
        method: 'GET',
        path: `/internal/v1/payments/${id}`,
        bearer,
      });
    } catch (error) {
      throw toPublicException(error);
    }
  }
}
