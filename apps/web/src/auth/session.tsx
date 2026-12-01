import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import type { AuthUser } from '@demo/contracts';

import { ApiClient } from '../api/api-client';
import { createTokenStore } from '../api/token-store';

/**
 * Where the session is.
 *
 * `restoring` is the state the route guard waits for: the app must not
 * decide whether the user is signed in before the stored refresh token has
 * had its chance.
 */
export type SessionStatus = 'restoring' | 'signed-in' | 'signed-out';

export interface SessionValue {
  status: SessionStatus;
  user: AuthUser | null;
  /** The client every screen uses. */
  client: ApiClient;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  /** Called when the session ends by itself, so the screens can react. */
  setUser: (user: AuthUser | null) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

/**
 * Holds the session and the API client.
 *
 * The access token is in memory and the refresh token is in `localStorage`,
 * both inside the token store the client owns. Nothing else reads them.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const tokens = useMemo(() => createTokenStore(), []);

  const [status, setStatus] = useState<SessionStatus>('restoring');
  const [user, setUser] = useState<AuthUser | null>(null);

  // The client needs to be able to end the session when a refresh fails.
  // A ref keeps the callback from being rebuilt on every render.
  const endSession = useRef(() => {
    setStatus('signed-out');
    setUser(null);
  });

  const client = useMemo(
    () => new ApiClient(tokens, () => endSession.current()),
    [tokens],
  );

  // Restore the session from the stored refresh token, if there is one.
  useEffect(() => {
    let cancelled = false;

    const restore = async () => {
      if (!tokens.getRefreshToken()) {
        if (!cancelled) setStatus('signed-out');
        return;
      }

      try {
        // The refresh happens through the client, so the access token is set
        // before the profile is fetched.
        await client.restoreSession();
      } catch {
        // The fallthrough below handles it: the profile request will fail
        // with a 401 and the client will try one refresh of its own.
      }

      try {
        const me = await client.request<{ user: AuthUser }>('/me');
        if (cancelled) return;
        setUser(me.user);
        setStatus('signed-in');
      } catch {
        if (cancelled) return;
        tokens.clear();
        setStatus('signed-out');
      }
    };

    void restore();

    return () => {
      cancelled = true;
    };
  }, [client, tokens]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      await client.signIn(email, password);
      const me = await client.request<{ user: AuthUser }>('/me');
      setUser(me.user);
      setStatus('signed-in');
    },
    [client],
  );

  const signOut = useCallback(async () => {
    await client.signOut();
    setUser(null);
    setStatus('signed-out');
  }, [client]);

  const value = useMemo<SessionValue>(
    () => ({ status, user, client, signIn, signOut, setUser }),
    [status, user, client, signIn, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** The session, from anywhere in the tree. */
export function useSession(): SessionValue {
  const value = useContext(SessionContext);

  if (!value) {
    throw new Error('useSession must be used inside a SessionProvider.');
  }

  return value;
}
