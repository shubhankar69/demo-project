export interface CursorPaginationProps {
  /** The cursor for the next page, or null when this is the last one. */
  nextCursor: string | null;
  /** Whether a page is being fetched. */
  isFetching: boolean;
  onNext(): void;
  onPrevious(): void;
  /** How many pages have been loaded, for the summary. */
  page: number;
}

/**
 * The pagination.
 *
 * The cursor is opaque and comes from the server. The client never builds
 * one, so it only ever moves back and forth.
 */
export function CursorPagination({
  nextCursor,
  isFetching,
  onNext,
  onPrevious,
  page,
}: CursorPaginationProps) {
  return (
    <nav className="pagination" aria-label="Transaction pages">
      <button type="button" className="button button--secondary" onClick={onPrevious} disabled={page <= 1 || isFetching}>
        Previous
      </button>

      <span className="pagination__position" aria-live="polite">
        Page {page}
      </span>

      <button
        type="button"
        className="button button--secondary"
        onClick={onNext}
        disabled={!nextCursor || isFetching}
      >
        Next
      </button>
    </nav>
  );
}
