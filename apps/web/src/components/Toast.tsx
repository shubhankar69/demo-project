import { useEffect } from 'react';

export interface ToastProps {
  message: string | null;
  onDismiss(): void;
  /** How long the message stays up, in milliseconds. */
  durationMs?: number;
}

/**
 * A transient message.
 *
 * It lives in a polite live region, so it is announced without interrupting
 * whatever the user is doing.
 */
export function Toast({ message, onDismiss, durationMs = 5000 }: ToastProps) {
  useEffect(() => {
    if (!message) return;

    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [message, durationMs, onDismiss]);

  return (
    <div className="toast-region" role="status" aria-live="polite">
      {message ? (
        <div className="toast">
          <span>{message}</span>
          <button type="button" className="toast__close" onClick={onDismiss}>
            <span aria-hidden="true">×</span>
            <span className="visually-hidden">Dismiss</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
