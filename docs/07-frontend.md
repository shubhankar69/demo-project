# 07 — Frontend

Design record for the web application: `apps/web/`, React 18 + Vite + TypeScript, served on `:5173`.

The web app is the only browser-facing client in the demo. It talks to the aggregator on `:3000` and nothing else. The identity service (`:3001`) and the payment service (`:3002`) are on the internal network and are not reachable from the browser.

Related documents: [Idempotency](06-idempotency.md) covers the payment attempt lifecycle this app implements. [Testing strategy](09-testing-strategy.md) covers how the app is exercised. [API contracts](03-api-contracts.md) defines the endpoints this app calls, and [Local development](08-local-development.md) covers running it. The single-credential decision is recorded in [ADR-0005](adr/0005-single-jwt-service-auth.md).

---

## 1. Screen inventory

| Screen | Route | Purpose | Calls | States it must handle |
|---|---|---|---|---|
| Login | `/login` | Exchange credentials for a session. | `POST /api/v1/auth/login`; `POST /api/v1/auth/refresh` when a stored refresh token is present | idle, submitting, invalid credentials, suspended account, network error, server error |
| Dashboard | `/dashboard` | Show who is signed in, the account summary and recent activity. | `GET /api/v1/me`; `GET /api/v1/dashboard` | loading, loaded, partial (one fan-out failed), unauthenticated, error |
| New payment | `/payments/new` | Take a payment. | `POST /api/v1/payments` with an `Idempotency-Key` header | idle, validating, submitting, succeeded, replayed, declined, conflict, network error, upstream timeout |
| Payment history | `/payments` | List the account's transactions, newest first, with a keyset cursor. Expand one row for its event trail. | `GET /api/v1/payments?limit&cursor`; `GET /api/v1/payments/:id` for the expanded row | loading, loaded, empty, partial, forbidden for another account, error |

There is no separate detail route. The transaction detail is an expanded row inside the history screen, which keeps the route list to the four routes above.

---

## 2. Routes and the route guard

| Route | Guard | Behaviour |
|---|---|---|
| `/login` | Public | If a valid session already exists, redirect to `/dashboard`. Otherwise render the login form. |
| `/dashboard` | Requires a session | Redirect to `/login` if there is no usable access token and no usable refresh token. |
| `/payments/new` | Requires a session | Same as `/dashboard`. |
| `/payments` | Requires a session | Same as `/dashboard`. |

Guard behaviour in detail:

- The guard waits for the initial session restore to settle before deciding. It shows a loading state, not a redirect, while the app is checking the stored refresh token.
- The intended destination is carried in router state (`location.state.from`) so the user lands where they meant to go after signing in.
- If the access token is expired, the guard does **not** redirect. It lets the API client attempt one silent refresh; only a failed refresh sends the user to `/login`.
- A failed refresh redirects to `/login` with a "your session expired" message, distinct from a plain sign-out.
- The guard is a navigation convenience only. **Authorisation is enforced by the server.** The aggregator checks the role on every route; the client never decides what a user may see. The UI only hides actions that the server would reject anyway.

Roles in the UI: a `customer` and an `agent` can charge only their own account, while an `admin` can charge any account. For reading, a `customer` sees only their own transactions, while an `agent` and an `admin` can read any account's history. The client reads the role from the token and from `GET /api/v1/me` to decide which controls to show, but the aggregator is the authority.

---

## 3. Component tree

```mermaid
flowchart TD
  subgraph API["API layer"]
    ApiClient["apiClient: fetch wrapper, base URL, error normalisation"]
    ReqInt["Request interceptor: attach Authorization Bearer token"]
    ResInt["Response interceptor: on 401 refresh once then retry"]
    RefreshPool["Refresh coordinator: one shared refresh promise"]
    TokenStore["TokenStore: access token in memory, refresh token in localStorage"]
    CardTokenize["cardTokenize: raw card number to opaque token via mock gateway"]
  end

  subgraph Layout["Layout"]
    Router["Router with RequireAuth guard"]
    AppShell["AppShell: header, nav, account menu, sign out"]
    ErrorBoundary["ErrorBoundary"]
  end

  subgraph Features["Feature components"]
    LoginForm["LoginForm: email, password, submit"]
    SummaryCard["SummaryCard: account summary from GET me"]
    RecentList["RecentTransactionsList: from GET dashboard"]
    PaymentForm["PaymentForm: amount, currency, card reference, submit"]
    ResultBanner["PaymentResultBanner: succeeded, replayed, declined"]
    TxTable["TransactionTable: rows with cursor pagination"]
    TxDetail["TransactionDetailPanel: transaction plus events"]
  end

  subgraph Shared["Shared components"]
    TextField["TextField"]
    AmountField["AmountField"]
    CurrencySelect["CurrencySelect"]
    CardField["CardReferenceField"]
    ErrorMessage["ErrorMessage"]
    Spinner["Spinner"]
    StatusBadge["StatusBadge"]
    Pagination["CursorPagination"]
    Toast["Toast"]
  end

  Router --> LoginForm
  Router --> AppShell
  AppShell --> SummaryCard
  AppShell --> RecentList
  AppShell --> PaymentForm
  AppShell --> TxTable
  TxTable --> TxDetail
  PaymentForm --> ResultBanner
  PaymentForm --> AmountField
  PaymentForm --> CurrencySelect
  PaymentForm --> CardField
  LoginForm --> TextField
  TxTable --> StatusBadge
  TxTable --> Pagination
  TxDetail --> ErrorMessage
  ApiClient --> ReqInt
  ApiClient --> ResInt
  ReqInt --> TokenStore
  ResInt --> RefreshPool
  RefreshPool --> TokenStore
  PaymentForm --> CardTokenize
```

---

## 4. State management

Three kinds of state, three homes.

| Data | Where it lives | Lifetime | Persisted |
|---|---|---|---|
| Access token | Memory only, in the auth store behind `TokenStore` | Until logout, expiry or refresh | **No** |
| Refresh token | Memory in the auth store, mirrored to `localStorage` under a single key | Up to 7 days, revocable server side | **Yes**, `localStorage` |
| Signed-in user | Auth store plus the query cache under the key `me` | Session | No |
| Payment form fields | Local component state in `PaymentForm` | Until the form is abandoned | No |
| Idempotency key for the current attempt | Local component state in `PaymentForm`, via a `usePaymentAttempt` hook | Until the attempt reaches a terminal state | No |
| Payments list, transaction detail | Query cache (`payments` with a cursor, `payment` with an id) | Until invalidated | No |
| Toasts, banners, inline field errors | Local component state | Until dismissed | No |

**Why the access token is in memory only.** It is a bearer credential for the whole API. Anything in `localStorage` or `sessionStorage` is readable by any script that runs on the origin, and it survives the tab. The access token lives 15 minutes, so holding it in memory costs the user one silent refresh after a reload and removes a class of theft. It is never written to `localStorage`, `sessionStorage`, a cookie, or the URL.

**Why the refresh token is persisted.** It is long lived (7 days) and revocable in `identity_db.refresh_tokens`. Persisting it is what keeps a user signed in across a browser restart. It is stored under one `localStorage` key and nowhere else. The trade-off is accepted because the origin runs no third-party scripts and the app never injects HTML from user data. `Secure` and `HttpOnly` cookie storage would be the stronger option; it is not available to a pure SPA that calls the aggregator cross-origin, and the demo does not run a BFF.

**What is deliberately not persisted.**

- The access token, for the reason above.
- The idempotency key. It belongs to one attempt in one open form. Persisting it would let a stale key be sent weeks later, which reads as a replay of an old payment rather than a new attempt.
- Server data. The payments list and the dashboard are refetched on mount rather than restored from a cache on disk, so a reload shows current data.

**Query cache.** Server state lives in a query cache (TanStack Query style) rather than in a hand-rolled store. Query keys: `me`, `dashboard`, `payments` with the cursor, and `payment` with the transaction id. A successful `POST /api/v1/payments` invalidates `payments` and `dashboard`; the history screen refetches on focus so a payment made in another tab shows up.

---

## 5. The API client

One module owns all traffic to the aggregator.

**Base URL.** `import.meta.env.VITE_API_BASE_URL`, default `http://localhost:3000/api/v1`. Every request is built from it.

**Request interceptor.** Before the request leaves the client:

1. Read the access token from `TokenStore`.
2. If there is one, set `Authorization: Bearer <accessToken>`.
3. If the call is the payment create call, set the `Idempotency-Key` header from the attempt state.

No other header carries a credential. There is no internal key, no shared secret between services and no second token.

**Response interceptor.** On a non-2xx response, the client reads the error envelope `{ "error": { "code", "message", "details" }, "requestId" }` and normalises it into an `ApiError` object with `code`, `message`, `details` and `requestId`.

For 401 responses with code `UNAUTHENTICATED` or `TOKEN_EXPIRED`:

1. Mark the request as attempted-refresh (a flag on the request config).
2. Ask the refresh coordinator for a refresh.
3. If the refresh succeeds, store the new access token and refresh token and **replay the original request once**, with the new `Authorization` header.
4. If the refresh fails, clear the session, and send the user to `/login` with a "session expired" message.
5. If the request is already marked as attempted-refresh, do not refresh again. Return the 401 to the caller. The flag makes an infinite 401 loop impossible.

**Avoiding a refresh storm.** When a dashboard load fires six requests and the access token has just expired, six 401s arrive at once. Without coordination each would send its own refresh, and the refresh tokens rotate, so five of the six would fail and log the user out.

The refresh coordinator solves this with a single shared promise:

- The first 401 calls `refresh()`. There is no in-flight refresh, so it creates one and starts `POST /api/v1/auth/refresh`.
- Every other 401 that arrives while that promise is pending attaches to the same promise instead of starting a new refresh.
- When the refresh settles, the promise is cleared, so a later expiry starts a fresh one.
- If the refresh rejects, all attached requests receive the same rejection and the session is cleared once.

The result is exactly one `POST /api/v1/auth/refresh` per expiry, however many requests were in flight.

**Card tokenisation call.** The one call the web app makes that does not go to the aggregator. It goes to the same origin as the app by default and is proxied through to the gateway, so it is not a second origin. See section 8.

---

## 6. The idempotency UX

This is the part of the client that the server depends on. The server can make a repeated *key* safe; it cannot make a repeated *intent* safe if the client invents a new key each time.

**Generating the key.** `crypto.randomUUID()`. It is called once, at the moment the user submits a valid form, and the result is stored in the `usePaymentAttempt` hook's state alongside the submitted amount, currency and card token.

**Where it is held.** In React state for the duration of the attempt. It is not in the query cache, not in `localStorage`, and not in the URL.

**When the same key is reused.**

| Situation | Key |
|---|---|
| The request failed with a network error, 500, 502, 504 or 429 and the user presses "Try again" | Reused |
| The user edits the form after such a failure and submits again | Reused, if amount, currency and card token are unchanged. The fingerprint is unchanged, so the server replays. If the amount or the card changed, the fingerprint changes and the server answers 409 |
| The user presses "Try again" after a success | Not possible. The screen shows the result, not a retry button |
| The user presses "Try again" after a decline | A **new** key. A decline is a terminal outcome, and the server replays a stored failure under the same key. A new attempt needs a new key |

**When a fresh key is minted.**

- On the first submit of a new attempt.
- After a terminal outcome (success or decline) when the user starts another payment.
- When the form's amount, currency or card token changes after a terminal outcome.
- After a page reload, because the attempt state is gone.

**Telling the user the payment was already made.** When the response comes back with `replayed: true`, the client does not treat it as an error. It renders the `PaymentResultBanner` in an informational style:

> This payment was already submitted. We are showing the original result rather than charging again.

The banner shows the transaction id, amount, currency, status and timestamp from the stored transaction, plus the `requestId` for support. The gateway was not called again, and no second charge exists.

A replay is a `200` whatever the stored outcome was. If the stored transaction is `FAILED`, the banner shows the original decline and says that it is the earlier outcome, so the user is never told a payment succeeded when it did not.

**Failure handling.** The submit button is disabled while a request is in flight, so a double-click cannot produce two requests. That is a usability measure, not the safety guarantee: the idempotency key is the guarantee, and the key survives the button being re-enabled after a failure.

---

## 7. Error and loading handling

| Code | HTTP | What the user sees | What the user can do |
|---|---|---|---|
| `VALIDATION_FAILED` | 400 | Inline messages under each field, plus an error summary at the top of the form | Fix the highlighted fields and submit again. The key is reused if amount, currency and card are unchanged |
| `UNAUTHENTICATED` | 401 | "Please sign in again." The app returns to `/login` | Sign in again |
| `TOKEN_EXPIRED` | 401 | Nothing visible if the silent refresh succeeds. Otherwise "Your session expired." | Sign in again |
| `FORBIDDEN` | 403 | "You do not have access to this account." | Go back to the dashboard |
| `NOT_FOUND` | 404 | "That transaction does not exist." | Go back to the history list |
| `PAYMENT_DECLINED` | 402 | The decline banner with the reason from `failure_message`, and the card brand and last four digits. If `details.replayed` is true, the banner says this is the earlier outcome | Start a new attempt with a new key, using a different card if needed |
| `IDEMPOTENCY_KEY_REUSED` | 409 | "This payment attempt conflicts with an earlier one. Start a new payment." | Start a new attempt, which mints a new key |
| `RATE_LIMITED` | 429 | "Too many requests. Try again in a moment." | Wait and press "Try again". The key is reused, so the retry cannot double charge |
| `INTERNAL_ERROR` | 500 | "Something went wrong on our side." | Press "Try again". The key is reused |
| `UPSTREAM_ERROR` | 502 | "The payment provider could not be reached." | Press "Try again". The key is reused |
| `UPSTREAM_TIMEOUT` | 504 | "The request timed out. We are checking the payment." | Press "Try again". The key is reused, so the server replays the stored outcome rather than charging again |

**Loading states.**

| Place | Behaviour |
|---|---|
| Route level | The route renders a spinner while the session restore or the first query is in flight. No redirect is shown until the restore settles. |
| Buttons | The label changes to a spinner and the button is disabled while the request is in flight. `aria-disabled` and `aria-busy` are set as well. |
| Lists | The previous data stays visible while a background refetch runs, with a subtle "updating" hint. A first load shows skeletons. |
| Partial data | When the aggregator returns `partial: true`, the affected panel shows its own error and the rest of the page still renders. The page never goes blank because one fan-out failed. |

**Offline and slow network.** The client distinguishes "no response" from "a response that said no". A network error produces the retry path with the same key. A 4xx or 5xx produces the code-specific behaviour above.

---

## 8. Form validation on the payment screen

| Field | Rules | Error message |
|---|---|---|
| Amount | Required. Positive. At most two decimal places. Converted to integer minor units (cents) before it is sent. `125.50` becomes `12550`. Zero and negative values are rejected. | "Enter an amount greater than zero." / "Use at most two decimal places." |
| Currency | Required. A three-letter uppercase ISO 4217 code chosen from the list the demo supports. | "Choose a currency." |
| Card reference | Required. A card number that passes a Luhn check before it is exchanged for a token. | "Enter a valid card number." |
| Description | Optional. Free text. Excluded from the request fingerprint, so it may change between attempts without causing a 409. | n/a |

Client validation is a convenience. The server enforces the same rules and answers `VALIDATION_FAILED` with a `details` object naming the offending fields.

**The card rule.** A raw card number is never sent to the aggregator or the payment service. The web app exchanges the raw number for an opaque token through the mock gateway, and only that token is sent to `POST /api/v1/payments` as `cardToken`. The payment service stores only `card_brand` and `card_last4`, which come back from the gateway.

In the demo this tokenisation call goes from the browser to the mock gateway on `:3003`, which returns the token together with the brand and the last four digits. In a real deployment the same step is performed by the card network's client-side SDK, and the raw number never reaches the platform at all.

The token-issuing call is a mock-gateway detail. It is not part of the platform API. The platform contract only requires that `cardToken` is an opaque string and that no raw card number is ever sent to `POST /api/v1/payments`.

**The key and validation.** The idempotency key is minted when the form passes validation and the user submits. A validation failure never reaches the network and never consumes a key.

---

## 9. Accessibility

- Every field has a visible `<label>` bound with `htmlFor` and matching `id`. Placeholders are not labels and are never the only name of a control.
- Fields that fail validation get `aria-invalid="true"` and their message is linked with `aria-describedby`.
- Form errors are announced. An error summary at the top of the form is a `role="alert"` region, and the summary receives focus when a submit fails, so a keyboard user is taken to the problem instead of hunting for it.
- Submission results are announced in a polite `role="status"` live region. The `PaymentResultBanner` reads "Payment succeeded", "This payment was already submitted", or "Payment declined" as it appears.
- Focus order follows the visual order. The submit button is the last control in the form. After a terminal outcome, focus moves to the result banner.
- Loading regions carry `aria-busy="true"` and a visually hidden "Processing" label. A spinner alone is not announced.
- Buttons are real `<button>` elements. A disabled button during submit is also `aria-disabled`, and the button is not re-enabled by a duplicate click.
- Status is never conveyed by colour alone. `StatusBadge` pairs the colour with the status word, for example "Succeeded" or "Declined".
- The expanded transaction panel traps focus while open and closes on `Escape`, returning focus to the row that opened it.
- Text contrast meets at least 4.5:1 against its background, including the muted text on the dashboard.
- The transaction table is keyboard navigable: rows are focusable, the expanded panel is reachable with `Enter` or `Space`.

---

## 10. Reaching the aggregator from the dev server

The dev server runs on `http://localhost:5173`. The aggregator runs on `http://localhost:3000` and is configured with `CORS_ORIGIN=http://localhost:5173,http://localhost:4173`.

Two supported setups:

| Setup | Configuration | Notes |
|---|---|---|
| Direct, cross-origin | `VITE_API_BASE_URL=http://localhost:3000/api/v1` and `CORS_ORIGIN=http://localhost:5173` on the aggregator | The default in the demo. The browser makes a cross-origin request and the aggregator answers with the right CORS headers |
| Dev proxy, same-origin | `VITE_API_BASE_URL=/api/v1` and a Vite `server.proxy` entry mapping `/api` to `http://localhost:3000` | Requests are same-origin, so CORS is not involved in development. Useful when the aggregator's CORS list has not been updated |

The app uses the same base URL and headers in both cases, so no component changes between them.

The mock gateway on `:3003` is reached for the one card tokenisation call. By
default that call goes to the **same origin** as the app, and the Vite server
proxies it through to the gateway, so there is no second origin to allow and
no CORS to get wrong on any port. Set `VITE_GATEWAY_BASE_URL` to an absolute
URL for a static deployment that does not proxy `/v1`; the gateway then has
to allow the app's origin.

### The two web origins

The app is served on `:5173` by the Vite dev server and on `:4173` by the
Vite preview server, which serves the built app. The browser sends the origin
it was served from, so **both** have to be on the aggregator's
`CORS_ALLOWED_ORIGINS`:

```
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://localhost:4173
```

Both are in the default. When the app is served from an origin that is not on
the list, the browser blocks the request and the console shows a CORS error.
The symptom is a sign-in that never answers, because the login call is the
first one to be blocked.
