# 02 - Workflows

Seven flows, end to end. Each one has a sequence diagram, a short narrative and a
table of what can go wrong.

The public surface is the aggregator on `:3000` with the prefix `/api/v1`. The
internal services use `/internal/v1`. The browser sends
`Authorization: Bearer <accessToken>`; the aggregator forwards the same token
internally and every service verifies it locally.

## 1. Signing in and receiving a token

```mermaid
sequenceDiagram
    participant Browser
    participant Aggregator
    participant Identity
    participant identity_db
    Browser->>Aggregator: POST /api/v1/auth/login {email, password}
    Aggregator->>Identity: POST /internal/v1/auth/token {email, password}
    Identity->>identity_db: SELECT user WHERE email = ?
    identity_db-->>Identity: user row with password_hash
    Identity->>Identity: bcrypt compare against hash, cost 12
    Identity->>identity_db: INSERT refresh_tokens (token_hash, expires_at)
    Identity-->>Aggregator: {accessToken, refreshToken, expiresIn, user}
    Aggregator-->>Browser: 200 {accessToken, refreshToken, expiresIn, user}
```

The aggregator does not authenticate anything itself. It forwards the credentials to
identity and returns what identity produced.

Identity issues two things. The access token is a JWT signed with HS256 and carries
`sub`, `email`, `name`, `role`, `iat`, `exp` and `jti`. It lives 15 minutes. The
refresh token is opaque, lives 7 days, and is stored hashed with sha256 in
`identity_db.refresh_tokens` together with its expiry. Only the hash is stored, so a
read of that table does not yield a usable token, and `revoked_at` makes it
revocable.

The browser keeps the access token in memory and sends it as a Bearer token on every
call. The refresh token is what `POST /api/v1/auth/refresh` exchanges for a new
access token, and what `POST /api/v1/auth/logout` revokes.

| Stage | Failure | Result | User sees | Data effect |
|---|---|---|---|---|
| Aggregator to identity | Identity unreachable or slow beyond 3s | `502 UPSTREAM_ERROR` | Sign-in unavailable | Nothing written |
| Identity lookup | No user with that email | `401 UNAUTHENTICATED` | Wrong email or password | Nothing written |
| Identity lookup | Password does not match | `401 UNAUTHENTICATED` | Wrong email or password | Nothing written |
| Identity lookup | Account suspended | `403 FORBIDDEN` | Account suspended | Nothing written |
| Token issue | Signing key missing or malformed | `500 INTERNAL_ERROR` | Sign-in failed | Nothing written |
| Refresh call | Refresh token unknown, revoked or expired | `401 TOKEN_EXPIRED` | Session expired, back to sign-in | Nothing written |
| Logout call | Refresh token already revoked | `204` | Signed out | Idempotent, no error |

## 2. An aggregated read

The auth gate first, then a parallel fan-out, then a merge.

```mermaid
sequenceDiagram
    participant Browser
    participant Aggregator
    participant Identity
    participant Payment
    participant identity_db
    participant payment_db
    Browser->>Aggregator: GET /api/v1/dashboard (Bearer)
    Aggregator->>Aggregator: verify JWT locally, read the role claim
    par fetch identity and payment in parallel
        Aggregator->>Identity: GET /internal/v1/users/:id (Bearer)
        Identity->>identity_db: SELECT user WHERE id = ?
        identity_db-->>Identity: user row
        Identity-->>Aggregator: user profile
    and
        Aggregator->>Payment: GET /internal/v1/payments?userId=..&limit=20 (Bearer)
        Payment->>payment_db: SELECT transactions WHERE user_id = ? ORDER BY created_at DESC
        payment_db-->>Payment: rows plus nextCursor
        Payment-->>Aggregator: {items, nextCursor}
    end
    Aggregator->>Aggregator: merge into {user, recentTransactions}
    Aggregator-->>Browser: 200 {data, meta, partial: false, services}
```

`GET /api/v1/dashboard` returns `{user, recentTransactions}`. `GET /api/v1/me`
returns `{user, summary}` and follows the same pattern, with the summary derived
from the payment list the aggregator already fetched.

The role claim decides the scope. A `customer` and an `agent` see their own data on
`/me` and `/dashboard`; an `admin` sees any account. On the list routes a `customer`
sees only their own transactions, an `agent` or `admin` sees any.

The two internal calls start after the gate and run at the same time, so the read
costs the slower of the two, not the sum.

When one of the two read-only calls fails, the aggregator still answers. The
response carries `partial: true`, the failed service is named in the `services`
block with `{"ok": false, "error": {"code", "message"}}`, and the service that
succeeded still returns its data.

| Stage | Failure | Result | User sees | Data effect |
|---|---|---|---|---|
| JWT verification | Signature invalid | `401 UNAUTHENTICATED` | Session invalid | Nothing read |
| JWT verification | Expired | `401 TOKEN_EXPIRED` | Session expired | Nothing read |
| RBAC | Role not allowed on this account | `403 FORBIDDEN` | Not allowed | Nothing read |
| Identity call | Identity down or slow beyond 3s | `401 UNAUTHENTICATED` | Cannot confirm the caller | Nothing read, no partial response |
| Identity call | Profile missing | `404 NOT_FOUND` | User not found | Nothing read |
| Payment call | Payment down or slow beyond 5s | `200` with `partial: true` | Transactions section empty or marked incomplete | Nothing read |
| Payment call | Payment returns 5xx | `200` with `partial: true` | Transactions section empty or marked incomplete | Nothing read |
| Both calls succeed | - | `200`, `partial: false` | Full view | Nothing written |

## 3. The payment happy path

```mermaid
sequenceDiagram
    participant Browser
    participant Aggregator
    participant Identity
    participant Payment
    participant Gateway
    participant payment_db
    Browser->>Aggregator: POST /api/v1/payments + Idempotency-Key + Bearer
    Aggregator->>Identity: POST /internal/v1/auth/verify (Bearer)
    Identity-->>Aggregator: {userId, email, name, role}
    Aggregator->>Aggregator: RBAC check for POST /payments
    Aggregator->>Payment: POST /internal/v1/payments + Idempotency-Key + Bearer
    Payment->>payment_db: INSERT transaction (PENDING) with request_fingerprint
    Payment->>Gateway: POST /v1/payment_intents + Idempotency-Key
    Gateway-->>Payment: {id, status: succeeded, amount, currency, last4, brand}
    Payment->>payment_db: UPDATE transaction SET status = SUCCEEDED, gateway_ref, card_brand, card_last4
    Payment->>payment_db: INSERT transaction_events (payment_started, payment_succeeded)
    Payment-->>Aggregator: 200 {transaction, replayed: false}
    Aggregator-->>Browser: 200 {data: {transaction, replayed: false}, meta, services}
```

The body is `{amountCents, currency, cardToken, description?}`. Amounts are integers
in minor units. `currency` is a three letter ISO-4217 code.

The browser generates the `Idempotency-Key` as a UUIDv4 before the first attempt and
keeps it in UI state. The duplicate check happens in the payment service before any
call leaves it: the service looks for an existing row with the same
`(user_id, idempotency_key)`, and the insert of a `PENDING` row is guarded by
`UNIQUE (user_id, idempotency_key)`. The constraint, not the lookup, is the
enforcement point - a race between two identical requests still ends with one row.

The transaction is written before the gateway is called, so there is always a
record, even if the process dies between the two. `request_fingerprint` is the
sha256 of `amountCents:currency:cardToken`, computed once and stored alongside the
row.

In the demo the raw card number is exchanged for an opaque token at the mock gateway
before the payment is submitted, so `cardToken` is always an opaque token and never a
card number. The payment service resolves it at the gateway, which is the only
component that ever sees the raw number.

The outcome is recorded twice: the transaction row moves to `SUCCEEDED` with
`gateway_ref`, `card_brand` and `card_last4`, and two rows are appended to
`transaction_events`, `payment_started` and `payment_succeeded`. The event table is
append-only; no row is ever updated or deleted.

The response is `{transaction, replayed}` with `replayed: false`.

| Stage | Failure | Result | User sees | Data effect |
|---|---|---|---|---|
| Request validation | Missing field, non-positive amount, bad currency code | `400 VALIDATION_FAILED` | Form error | Nothing written |
| JWT verification | Invalid or expired token | `401 UNAUTHENTICATED` / `401 TOKEN_EXPIRED` | Session invalid | Nothing written |
| RBAC | Role may not charge this account | `403 FORBIDDEN` | Not allowed | Nothing written |
| Identity gate | Identity down or slow beyond 3s | `401 UNAUTHENTICATED` | Cannot confirm the caller | Nothing written, no charge attempted |
| Duplicate check | Same key, same fingerprint, stored transaction already `SUCCEEDED` | `200`, `replayed: true` | Result of the first attempt | No new row, no second charge |
| Duplicate check | Same key, different fingerprint | `409 IDEMPOTENCY_KEY_REUSED` | Key conflict | Nothing written |
| Insert | Unique violation from a concurrent identical request | Treated as a replay of the winner | Result of the winning request | One row |
| Gateway | Card declined | `402 PAYMENT_DECLINED` | Declined | Row in `FAILED`, event `payment_failed` |
| Gateway | Card expired | `402 PAYMENT_DECLINED` | Card expired | Row in `FAILED`, event `payment_failed` |
| Gateway | Timeout or 5xx after retries | `504 UPSTREAM_TIMEOUT` | Try again | Row in `FAILED`, event `payment_failed` |
| Response | Aggregator cannot reach payment within 5s | `504 UPSTREAM_TIMEOUT` | Try again | The transaction may still be recorded by payment |

## 4. The card is declined

```mermaid
sequenceDiagram
    participant Browser
    participant Aggregator
    participant Identity
    participant Payment
    participant Gateway
    participant payment_db
    Browser->>Aggregator: POST /api/v1/payments + Idempotency-Key + Bearer
    Aggregator->>Identity: POST /internal/v1/auth/verify (Bearer)
    Identity-->>Aggregator: {userId, email, name, role}
    Aggregator->>Payment: POST /internal/v1/payments + Idempotency-Key + Bearer
    Payment->>payment_db: INSERT transaction (PENDING)
    Payment->>Gateway: POST /v1/payment_intents (4000000000000002)
    Gateway-->>Payment: {status: failed, failureCode: card_declined}
    Payment->>payment_db: UPDATE transaction SET status = FAILED, failure_code, failure_message
    Payment->>payment_db: INSERT transaction_events (payment_started, payment_failed)
    Payment-->>Aggregator: 402 PAYMENT_DECLINED
    Aggregator-->>Browser: 402 {error: {code: PAYMENT_DECLINED, message, details}, requestId}
    Browser->>Browser: offer another card, start a new attempt with a new key
```

A decline is a completed attempt, not an error to be hidden. The transaction is
stored with `status = FAILED`, `failure_code = card_declined` and a human readable
`failure_message`, and the event trail records `payment_started` then
`payment_failed`. The decline is visible in the transaction list afterwards.

The browser then offers another card. That is a **new payment attempt**, so the web
app generates a **new** one-time key for it. Reusing the old key with a different
card would change the fingerprint and be rejected with `409
IDEMPOTENCY_KEY_REUSED` - which is the correct outcome, because that request is not
a retry, it is a different payment.

The declined attempt stays in the list as `FAILED`. It is not deleted and not
recharged.

| Stage | Failure | Result | User sees | Data effect |
|---|---|---|---|---|
| Gateway | `4000000000000002`, declined | `402 PAYMENT_DECLINED` | Declined, offer another card | Row in `FAILED`, event `payment_failed` |
| Gateway | `4000000000000069`, expired card | `402 PAYMENT_DECLINED` | Card expired, offer another card | Row in `FAILED`, event `payment_failed` |
| Payment mapping | Gateway failure code not recognised | `500 INTERNAL_ERROR` | Something went wrong | Row in `FAILED`, event `payment_failed` |
| Retry with the same key | Same card, same amount | `200`, `replayed: true` | The original decline | No new row, no new charge |
| Retry with the same key and a different card | Fingerprint differs | `409 IDEMPOTENCY_KEY_REUSED` | Key conflict | Nothing written |
| Retry with a new key and a different card | New attempt | `200`, `replayed: false` | New transaction | New row, one charge |

## 5. The idempotent retry

The same key arrives twice. The second one is answered from storage, and no second
charge happens.

```mermaid
sequenceDiagram
    participant Browser
    participant Aggregator
    participant Identity
    participant Payment
    participant Gateway
    participant payment_db
    Browser->>Aggregator: POST /api/v1/payments + Idempotency-Key + Bearer
    Aggregator->>Identity: POST /internal/v1/auth/verify (Bearer)
    Identity-->>Aggregator: {userId, email, name, role}
    Aggregator->>Payment: POST /internal/v1/payments + Idempotency-Key + Bearer
    Payment->>payment_db: INSERT transaction (PENDING) with same user_id and idempotency_key
    payment_db-->>Payment: unique violation
    Payment->>payment_db: SELECT transaction WHERE user_id = ? AND idempotency_key = ?
    payment_db-->>Payment: existing row, status SUCCEEDED
    Payment->>Payment: compare request_fingerprint, it matches
    Payment->>payment_db: INSERT transaction_events (payment_replayed)
    Payment-->>Aggregator: 200 {transaction, replayed: true}
    Aggregator-->>Browser: 200 {data: {transaction, replayed: true}, meta, services}
    Note over Browser,Gateway: the gateway is not called a second time
```

The rule the client follows is simple: one UUIDv4 per payment attempt, held in UI
state for as long as the attempt lasts. A manual Retry on the same amount, currency
and card reuses that key. That is what makes a double click, a refresh, or a retry
after a timeout safe.

The payment service does the rest. The insert of the `PENDING` row hits
`UNIQUE (user_id, idempotency_key)` and fails. The service then loads the existing
row and compares the stored `request_fingerprint` with the one it just computed:

| Stored fingerprint | New fingerprint | Result | Status | Body |
|---|---|---|---|---|
| same | same | Replay the stored outcome | `200` | `{transaction, replayed: true}` |
| different | different | The key is being reused for a different payment | `409` | `IDEMPOTENCY_KEY_REUSED` |

On a replay the service appends a `payment_replayed` event and returns the stored
transaction unchanged. The gateway is not called, the card is not charged again,
and the original `gateway_ref` and `last4` are still there.

A transaction that is already `SUCCEEDED` is never charged again, whatever the key
looks like.

| Stage | Failure | Result | User sees | Data effect |
|---|---|---|---|---|
| First attempt | Gateway declines | `402 PAYMENT_DECLINED` | Declined | Row in `FAILED` |
| Retry, same key and same fingerprint | Stored row is `FAILED` | `200`, `replayed: true` | The original decline | No new row, event `payment_replayed` |
| Retry, same key and same fingerprint | Stored row is `SUCCEEDED` | `200`, `replayed: true` | The original success | No new row, event `payment_replayed` |
| Retry, same key, different amount or currency | Fingerprint differs | `409 IDEMPOTENCY_KEY_REUSED` | Key conflict | Nothing written |
| Two identical requests at the same time | Both reach the insert | One wins, the other sees the unique violation and replays | One transaction | One row, one charge |
| Stored row missing but the key was used | Row deleted or database reset | The insert succeeds | A new transaction | A new row, one charge |

## 6. An upstream timeout

Two different failures with two different outcomes.

### 6a. Identity is down

```mermaid
sequenceDiagram
    participant Browser
    participant Aggregator
    participant Identity
    participant Payment
    participant Gateway
    participant payment_db
    Browser->>Aggregator: POST /api/v1/payments + Idempotency-Key + Bearer
    Aggregator->>Identity: POST /internal/v1/auth/verify (Bearer)
    Note over Identity: not running, no answer
    Aggregator->>Aggregator: 3s deadline exceeded, fail closed
    Aggregator-->>Browser: 401 {error: {code: UNAUTHENTICATED, message, details}, requestId}
    Note over Payment,Gateway: payment is never called, no card is charged
```

The auth gate fails closed. The aggregator cannot confirm the caller, so it does
not proceed, and it answers `401 UNAUTHENTICATED`. The payment service is never
called, the gateway is never called, and no transaction row is created. The 3 second
budget is the deadline for aggregator to identity.

`401` rather than `504` is the honest code here: the failure is not "the request
took too long", it is "we do not know who you are". The user is asked to sign in
again.

### 6b. The gateway is slow

```mermaid
sequenceDiagram
    participant Browser
    participant Aggregator
    participant Identity
    participant Payment
    participant Gateway
    participant payment_db
    Browser->>Aggregator: POST /api/v1/payments + Idempotency-Key + Bearer
    Aggregator->>Identity: POST /internal/v1/auth/verify (Bearer)
    Identity-->>Aggregator: {userId, email, name, role}
    Aggregator->>Payment: POST /internal/v1/payments + Idempotency-Key + Bearer
    Payment->>payment_db: INSERT transaction (PENDING)
    Payment->>Gateway: POST /v1/payment_intents
    Note over Gateway: slower than the 3s attempt timeout
    Gateway-->>Payment: timeout
    Payment->>Gateway: retry after 250ms
    Gateway-->>Payment: timeout
    Payment->>Gateway: retry after 750ms
    Gateway-->>Payment: timeout
    Payment->>payment_db: UPDATE transaction SET status = FAILED, failure_code, failure_message
    Payment->>payment_db: INSERT transaction_events (payment_started, payment_failed)
    Payment-->>Aggregator: 504 UPSTREAM_TIMEOUT
    Aggregator-->>Browser: 504 {error: {code: UPSTREAM_TIMEOUT, message, details}, requestId}
```

The transaction is written before the gateway is called, so the timeout leaves a
record. The transaction moves to `FAILED` with the failure code and message, and
`payment_started` and `payment_failed` are appended to the event trail. The user
sees `504 UPSTREAM_TIMEOUT` and is offered another attempt.

The retry budget is 3 seconds per attempt with at most 2 retries, backing off 250ms
then 750ms. After 3 consecutive failures the circuit breaker opens and rejects
calls for 30 seconds, and then closes again.

Two budgets meet here, and the demo resolves them by capping the payment service's
total gateway budget inside the 5 second aggregator to payment budget. If the
gateway budget is allowed to run to its literal end - three 3 second attempts plus
the backoffs, about 10 seconds - the aggregator's own 5 second deadline expires
first and it answers `504 UPSTREAM_TIMEOUT` to the browser while the payment
service continues in the background and still records the transaction as `FAILED`.
Both answers are `504` to the browser; only the timing of the record differs.

| Stage | Failure | Result | User sees | Data effect |
|---|---|---|---|---|
| Identity call | Identity not running | `401 UNAUTHENTICATED` | Sign in again | No transaction, no charge |
| Identity call | Identity slow beyond 3s | `401 UNAUTHENTICATED` | Sign in again | No transaction, no charge |
| Gateway | First attempt slower than 3s | Retry after 250ms, then after 750ms | Spinner | Row in `PENDING` until the outcome is written |
| Gateway | All attempts time out | `504 UPSTREAM_TIMEOUT` | Try again | Row in `FAILED`, event `payment_failed` |
| Gateway | 3 consecutive failures | Circuit breaker opens for 30s | Try again later | Further attempts are rejected without a call |
| Payment call | Payment does not answer within 5s | `504 UPSTREAM_TIMEOUT` | Try again | The transaction may still be recorded by payment |
| Browser call | Aggregator does not answer within 10s | `504 UPSTREAM_TIMEOUT` | Try again | Depends on how far the request got |

## 7. Error propagation

An internal service returns an error. The aggregator maps it onto the public error
envelope.

```mermaid
sequenceDiagram
    participant Browser
    participant Aggregator
    participant Payment
    Browser->>Aggregator: POST /api/v1/payments + Idempotency-Key + Bearer
    Aggregator->>Payment: POST /internal/v1/payments + Idempotency-Key + Bearer
    Payment-->>Aggregator: 402 PAYMENT_DECLINED
    Aggregator->>Aggregator: map to the public error envelope
    Aggregator-->>Browser: 402 {error: {code, message, details}, requestId}
```

The public error body is always the same shape. The identity auth gate is left out
of this diagram for brevity; it is shown in [the payment happy path](#3-the-payment-happy-path)
and it runs before the call to payment.

```json
{
  "error": { "code": "PAYMENT_DECLINED", "message": "human sentence", "details": {} },
  "requestId": "uuid"
}
```

The aggregator does not pass internal error text through. It maps the internal
status onto a public status and code, and writes its own message. The `requestId` is
the same uuid that appears in `meta.requestId` on success responses, so a user
reporting a failure can be tied to the aggregator's log line and to the internal
call that caused it.

| Internal outcome | Public status | Public code | Notes |
|---|---|---|---|
| Payment returns 400 | 400 | `VALIDATION_FAILED` | The aggregator validates the request body before forwarding it |
| Payment returns 402 | 402 | `PAYMENT_DECLINED` | The decline reason goes in `details` |
| Payment returns 409 | 409 | `IDEMPOTENCY_KEY_REUSED` | Same key, different fingerprint |
| Payment returns 404 | 404 | `NOT_FOUND` | Unknown transaction id |
| Payment returns 429 | 429 | `RATE_LIMITED` | Passed through |
| Payment returns 500 | 502 | `UPSTREAM_ERROR` | The aggregator does not blame the caller |
| Payment does not answer within 5s | 504 | `UPSTREAM_TIMEOUT` | Aggregator deadline on payment |
| Payment returns a status the aggregator cannot map | 502 | `UPSTREAM_ERROR` | The internal status is not leaked |
| Identity returns 401 | 401 | `UNAUTHENTICATED` | The gate fails closed |
| Identity returns 403 | 403 | `FORBIDDEN` | The account is suspended or the role is not allowed |
| Identity returns 5xx | 502 | `UPSTREAM_ERROR` | No charge is attempted |
| Identity does not answer within 3s | 401 | `UNAUTHENTICATED` | No charge is attempted |
| Access token invalid | 401 | `UNAUTHENTICATED` | The aggregator does not call any internal service |
| Access token expired | 401 | `TOKEN_EXPIRED` | The client refreshes or signs in again |
| RBAC check fails | 403 | `FORBIDDEN` | Role is not allowed on this account |
| Anything unexpected in the aggregator | 500 | `INTERNAL_ERROR` | Logged with the request id |
| Rate limit hit at the edge | 429 | `RATE_LIMITED` | |

## Related documents

| Document | Contents |
|---|---|
| [Overview](00-overview.md) | Purpose, goals, actors, glossary, tech stack and its rationale. |
| [Architecture](01-architecture.md) | System and container diagrams, service responsibilities, the request flow and the trade-offs behind it. |
| [API contracts](03-api-contracts.md) | Every endpoint with its body, response and error codes. |
| [Data model](04-data-model.md) | Tables, columns, the append-only rule and the state machine. |
| [Security](05-security.md) | The authentication model, token lifecycle and claims. |
| [Idempotency](06-idempotency.md) | The one-time key, the fingerprint and the replay decision table. |
