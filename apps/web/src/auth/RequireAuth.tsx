import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';

import { Spinner } from '../components/Spinner';

import { useSession } from './session';

/**
 * The route guard.
 *
 * It is a navigation convenience only. Authorisation is enforced by the
 * server: the aggregator checks the role on every route, and the client
 * never decides what a user may see.
 *
 * The guard waits for the session restore to settle before deciding. It
 * shows a loading state, not a redirect, while the app is checking the
 * stored refresh token.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const location = useLocation();

  if (status === 'restoring') {
    return (
      <div className="page">
        <Spinner label="Checking your session" large />
      </div>
    );
  }

  if (status === 'signed-out') {
    // The intended destination is carried in the router state, so the user
    // lands where they meant to go after signing in.
    return <Navigate to="/login" replace state={{ from: location, expired: true }} />;
  }

  return <>{children}</>;
}
