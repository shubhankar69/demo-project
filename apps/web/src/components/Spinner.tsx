export interface SpinnerProps {
  /** The words a screen reader reads while the work is happening. */
  label?: string;
  /** Rendered larger, for a page that is loading. */
  large?: boolean;
}

/**
 * A spinner.
 *
 * A spinner alone is not announced, so it carries a visually hidden label and
 * the region around it is marked busy.
 */
export function Spinner({ label = 'Processing', large = false }: SpinnerProps) {
  return (
    <span className={`spinner${large ? ' spinner--large' : ''}`} role="status" aria-busy="true">
      <span className="spinner__dot" aria-hidden="true" />
      <span className="visually-hidden">{label}</span>
    </span>
  );
}
