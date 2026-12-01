import { PaymentSummary, TransactionView } from '@demo/contracts';

/**
 * The counters over a caller's transactions.
 *
 * They are derived from the list the aggregator already fetched, so they
 * describe that list rather than a separate count. A caller with more
 * transactions than one page holds sees the counters for the page.
 */
export function summarise(transactions: TransactionView[]): PaymentSummary {
  let succeededCount = 0;
  let failedCount = 0;
  let lastTransactionAt: string | null = null;

  for (const transaction of transactions) {
    if (transaction.status === 'SUCCEEDED') succeededCount += 1;
    if (transaction.status === 'FAILED') failedCount += 1;

    if (lastTransactionAt === null || transaction.createdAt > lastTransactionAt) {
      lastTransactionAt = transaction.createdAt;
    }
  }

  return {
    totalTransactions: transactions.length,
    succeededCount,
    failedCount,
    lastTransactionAt,
  };
}
