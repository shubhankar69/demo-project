# Web app

The only browser-facing client in the demo. It talks to the aggregator on
`:3000` and nothing else — the identity service (`:3001`) and the payment
service (`:3002`) are on the internal network and are not reachable from the
browser.

- **Port:** 5173
- **Framework:** React 18 + Vite + TypeScript
- **Design record:** [frontend](../../docs/07-frontend.md),
  [API contracts](../../docs/03-api-contracts.md),
  [idempotency](../../docs/06-idempotency.md)

## The screens

| Route | Purpose | Calls |
|---|---|---|
| `/login` | Sign in, or restore the session from the stored refresh token. | `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh` |
| `/dashboard` | Who is signed in, the account summary and the recent activity. | `GET /api/v1/me`, `GET /api/v1/dashboard` |
| `/payments/new` | Take a payment. | `POST /api/v1/payments` with an `Idempotency-Key` |
| `/payments` | The transaction history, with the event trail in an expanded row. | `GET /api/v1/payments`, `GET /api/v1/payments/:id` |

There is no separate transaction detail route. The detail is an expanded row
inside the history screen.

## Running it

```bash
# From the repo root, once.
npm install

# The dev server, on :5173.
npm run start:web

# Or the built app, served by the preview server on :4173.
npm run build --workspace @demo/web
npm run preview --workspace @demo/web
```

The aggregator (`:3000`), the identity service (`:3001`), the payment service
(`:3002`) and the mock gateway (`:3003`) have to be running as well.
Configuration is read from the environment — see `.env.example`.

| Variable | Purpose | Default |
|---|---|---|
| `VITE_API_BASE_URL` | The base URL of the aggregator's public API. | `http://localhost:3000/api/v1` |
| `VITE_GATEWAY_BASE_URL` | The mock gateway, for the one card tokenisation call. Empty by default, so the call goes to the same origin as the app and the Vite server proxies it through to the gateway. | empty |

A `VITE_`-prefixed variable is compiled into the browser bundle and is public
by definition. No secret ever uses that prefix.

Two setups are supported, and the app behaves the same in both:

| Setup | Configuration |
|---|---|
| Direct, cross-origin | `VITE_API_BASE_URL=http://localhost:3000/api/v1` and `CORS_ALLOWED_ORIGINS` on the aggregator. The default. |
| Dev proxy, same-origin | `VITE_API_BASE_URL=/api/v1` and the `server.proxy` entry in `vite.config.ts`. CORS is not involved. |

The card tokenisation call is same-origin either way, because it is proxied
through `/v1` rather than called cross-origin.

### The two web origins

The app runs on `:5173` as a dev server and on `:4173` as a preview server.
The browser sends the origin it was served from, so **both** have to be on
the aggregator's `CORS_ALLOWED_ORIGINS`:

```
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://localhost:4173
```

Both are in the default. If the browser console shows a CORS error, the
origin it is complaining about is not on that list. To see what the server
answers:

```bash
curl -i -X OPTIONS http://localhost:3000/api/v1/auth/login \
  -H 'Origin: http://localhost:4173' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: content-type' | grep -i access-control
```

No `Access-Control-Allow-Origin` line means the origin is not allowed.

## Tests

```bash
npm test --workspace @demo/web        # unit and component, Vitest
npm run e2e --workspace @demo/web     # end to end, Playwright
```

The Vitest suite covers the money rules and the idempotency behaviour in
isolation, and then drives the whole app through the journeys a user takes:
signing in, reading the dashboard, taking a payment, seeing a decline, and
retrying a failed attempt.

The Playwright suite drives a real browser against the whole stack. It needs
the browser binaries, once:

```bash
npm run e2e:install --workspace @demo/web
```

It needs the aggregator, the identity service, the payment service and the
mock gateway running. Playwright starts the web server itself.

## The parts worth knowing

**The access token is in memory.** It is a bearer credential for the whole
API, so it is never written to `localStorage`, `sessionStorage`, a cookie or
the URL. It lives fifteen minutes, so holding it in memory costs one silent
refresh after a reload and removes a class of theft. The refresh token *is*
persisted, under one `localStorage` key, because it is what keeps a user
signed in across a browser restart.

**One refresh at a time.** When a dashboard load fires six requests and the
access token has just expired, six 401s arrive at once. The refresh
coordinator holds a single promise: the first 401 starts it, every other 401
that arrives while it is pending attaches to the same promise, and the result
is exactly one refresh per expiry.

**The one-time key belongs to the attempt.** It is minted when a valid form
is submitted and it is reused on a retry, so a double-click or a retry after
a timeout cannot charge the card twice. A success or a decline is a terminal
outcome, and the next attempt mints a new key.

**The card token is part of the fingerprint.** The raw card number is
exchanged for an opaque token at the gateway, and only the token is sent to
the aggregator. The token is kept for the life of the attempt, because a
retry with the same card has to carry the same token — otherwise the server
would see a different payment.

**The guard is a convenience.** It waits for the session restore to settle
before it decides, and it sends the user to the sign-in screen with the
destination in the router state. Authorisation is enforced by the server:
the aggregator checks the role on every route, and the client never decides
what a user may see.

**A partial answer is still an answer.** When the aggregator answers with
`partial: true`, the affected panel says so and the rest of the page still
renders. The page never goes blank because one fan-out failed.
