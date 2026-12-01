export interface StatusBadgeProps {
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
}

/**
 * The status of a transaction.
 *
 * The status is never conveyed by colour alone: the word is always there
 * next to the colour.
 */
export function StatusBadge({ status }: StatusBadgeProps) {
  const label =
    status === 'SUCCEEDED' ? 'Succeeded' : status === 'FAILED' ? 'Declined' : 'Pending';

  return <span className={`badge badge--${status.toLowerCase()}`}>{label}</span>;
}
