export interface ErrorMessageProps {
  children: React.ReactNode;
  /** The request id, quoted in a bug report. */
  requestId?: string;
}

/**
 * An error message.
 *
 * It is a `role="alert"` region, so it is announced when it appears.
 */
export function ErrorMessage({ children, requestId }: ErrorMessageProps) {
  return (
    <div className="error-message" role="alert">
      <span>{children}</span>
      {requestId ? <span className="error-message__request-id"> ({requestId})</span> : null}
    </div>
  );
}
