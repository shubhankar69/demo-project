/**
 * Where the tokens live.
 *
 * The access token is a bearer credential for the whole API, so it is held in
 * memory only: it is never written to `localStorage`, `sessionStorage`, a
 * cookie or the URL. It lives fifteen minutes, so holding it in memory costs
 * one silent refresh after a reload and removes a class of theft.
 *
 * The refresh token is long lived and revocable server side, so it is
 * mirrored to `localStorage` under a single key. That is what keeps a user
 * signed in across a browser restart.
 */

const REFRESH_TOKEN_KEY = 'primerica-demo.refreshToken';

export interface TokenStore {
  getAccessToken(): string | null;
  setAccessToken(token: string | null): void;
  getRefreshToken(): string | null;
  setRefreshToken(token: string | null): void;
  clear(): void;
}

/** The store the running app uses. */
export function createTokenStore(): TokenStore {
  let accessToken: string | null = null;

  return {
    getAccessToken: () => accessToken,

    setAccessToken: (token) => {
      accessToken = token;
    },

    getRefreshToken: () => {
      try {
        return window.localStorage.getItem(REFRESH_TOKEN_KEY);
      } catch {
        // A browser with storage disabled still works for the session; it
        // just does not survive a reload.
        return null;
      }
    },

    setRefreshToken: (token) => {
      try {
        if (token === null) {
          window.localStorage.removeItem(REFRESH_TOKEN_KEY);
          return;
        }
        window.localStorage.setItem(REFRESH_TOKEN_KEY, token);
      } catch {
        // Nothing to do: the token stays in memory for this page.
      }
    },

    clear: () => {
      accessToken = null;
      try {
        window.localStorage.removeItem(REFRESH_TOKEN_KEY);
      } catch {
        // Nothing to do.
      }
    },
  };
}

/** A store held entirely in memory, for the tests. */
export function createMemoryTokenStore(initial: {
  accessToken?: string | null;
  refreshToken?: string | null;
} = {}): TokenStore {
  let accessToken: string | null = initial.accessToken ?? null;
  let refreshToken: string | null = initial.refreshToken ?? null;

  return {
    getAccessToken: () => accessToken,
    setAccessToken: (token) => {
      accessToken = token;
    },
    getRefreshToken: () => refreshToken,
    setRefreshToken: (token) => {
      refreshToken = token;
    },
    clear: () => {
      accessToken = null;
      refreshToken = null;
    },
  };
}
