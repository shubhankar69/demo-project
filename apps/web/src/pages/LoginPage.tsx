import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { ApiError } from '../api/api-error';
import { useSession } from '../auth/session';

import { ErrorMessage } from '../components/ErrorMessage';
import { Spinner } from '../components/Spinner';
import { TextField } from '../components/TextField';

/**
 * The sign-in screen.
 *
 * A valid session already in place sends the user straight on to the
 * dashboard. Otherwise the form asks for an email and a password.
 */
export function LoginPage() {
  const { status, signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  const intended = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? '/dashboard';

  if (status === 'signed-in') {
    navigate(intended, { replace: true });
    return null;
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();

    const next: typeof fieldErrors = {};
    if (email.trim().length === 0) next.email = 'Enter your email address.';
    if (password.length === 0) next.password = 'Enter your password.';

    setFieldErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    setError(null);

    try {
      await signIn(email.trim(), password);
      navigate(intended, { replace: true });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught
          : new ApiError(0, 'UNKNOWN', 'Something went wrong. Please try again.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const suspended = error?.status === 403;

  return (
    <div className="login">
      <form className="panel login__panel" onSubmit={submit} noValidate>
        <h1 className="login__heading">Sign in</h1>

        {error ? (
          <ErrorMessage requestId={error.requestId}>
            {suspended
              ? 'This account is suspended.'
              : error.status === 401
                ? 'The email or password is incorrect.'
                : error.message}
          </ErrorMessage>
        ) : null}

        <TextField
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="username"
          required
          disabled={submitting}
          error={fieldErrors.email}
        />

        <TextField
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          required
          disabled={submitting}
          error={fieldErrors.password}
        />

        <button type="submit" className="button" disabled={submitting} aria-busy={submitting}>
          {submitting ? <Spinner label="Signing in" /> : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
