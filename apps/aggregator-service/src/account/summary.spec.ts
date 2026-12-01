import { TransactionView } from '@demo/contracts';

import { summarise } from './summary';

const transaction = (overrides: Partial<TransactionView> = {}): TransactionView => ({
  id: '11111111-1111-4111-8111-111111111111',
  userId: '22222222-2222-4222-8222-222222222222',
  amountCents: 2599,
  currency: 'USD',
  status: 'SUCCEEDED',
  cardBrand: 'visa',
  cardLast4: '4242',
  description: null,
  gateway: 'mock-stripe',
  gatewayRef: 'pi_mock_0001',
  failureCode: null,
  failureMessage: null,
  createdAt: '2026-11-30T09:41:00.000Z',
  updatedAt: '2026-11-30T09:41:00.000Z',
  ...overrides,
});

describe('summarise', () => {
  it('counts nothing for an empty list', () => {
    expect(summarise([])).toEqual({
      totalTransactions: 0,
      succeededCount: 0,
      failedCount: 0,
      lastTransactionAt: null,
    });
  });

  it('counts the transactions by outcome', () => {
    const summary = summarise([
      transaction({ status: 'SUCCEEDED' }),
      transaction({ status: 'FAILED' }),
      transaction({ status: 'SUCCEEDED' }),
    ]);

    expect(summary.totalTransactions).toBe(3);
    expect(summary.succeededCount).toBe(2);
    expect(summary.failedCount).toBe(1);
  });

  it('reports the most recent transaction', () => {
    const summary = summarise([
      transaction({ createdAt: '2026-11-30T09:00:00.000Z' }),
      transaction({ createdAt: '2026-11-30T11:00:00.000Z' }),
      transaction({ createdAt: '2026-11-30T10:00:00.000Z' }),
    ]);

    expect(summary.lastTransactionAt).toBe('2026-11-30T11:00:00.000Z');
  });

  it('does not count a pending transaction as either outcome', () => {
    const summary = summarise([transaction({ status: 'PENDING' })]);

    expect(summary.totalTransactions).toBe(1);
    expect(summary.succeededCount).toBe(0);
    expect(summary.failedCount).toBe(0);
  });
});
