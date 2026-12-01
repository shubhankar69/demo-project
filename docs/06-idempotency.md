# 06 — Idempotency

A payment request may arrive twice. This document describes how the platform guarantees that the
customer is charged once.

Related documents: [API contracts](03-api-contracts.md) · [Data model](04-data-model.md) ·
[Security](05-security.md) · [Frontend](07-frontend.md) · [Testing strategy](09-testing-strategy.md)

The decision to let the client supply the key is recorded in
[ADR-0004](adr/0004-client-supplied-idempotency-key.md).

---

## 1. Why this matters

Taking a payment is not a read. A repeated request is not a harmless read, it is a second debit.
The situations that produce a duplicate request are ordinary, not exotic:

| Situation | What happens |
|---|---|
| Double-click on the Pay button | The first request is in flight and the button is still enabled. The second request is sent before the first returns. |
| A network retry | The client library retries a request whose response was lost in transit. The charge succeeded on the server; the client never saw it. |
| A mobile network resend | The radio dropped during the response and the stack retransmits the request. |
| The user presses Back then Forward | The browser restores the form and the client re-submits it. |
| The client retries after a timeout | The client waited for its timeout, gave up, and re-sent the request. The server was still working on the first one. |
| A proxy or gateway replay | Infrastructure in the path resends a request it could not confirm was delivered. |

Each of these is a normal occurrence on a network, and each one produces the same outcome: the
same logical payment arrives at the payment service more than once. Without a mechanism, the
customer is charged twice.

The mechanism has three parts:

1. The client sends a key that identifies the logical payment attempt.
2. The server records the key, together with a fingerprint of what was requested, before it
   touches the card.
3. A database constraint refuses a second row with the same key, so the server can detect the
   repeat and respond with the stored outcome instead of charging again.

---

## 2. The one-time key

| Property | Value |
|---|---|
| Header | `Idempotency-Key` |
| Format | UUIDv4 |
| Maximum length | 128 characters |
| Required on | `POST /api/v1/payments` and `POST /internal/v1/payments` |
| Created by | The client, not the server |

The client generates one UUIDv4 per payment attempt, before the first request is sent, and keeps
it in UI state for the lifetime of that attempt. The key travels with every transmission of that
attempt:

- The **first** attempt carries the key.
- An automatic network retry carries **the same** key.
- A manual **Retry** button in the UI carries **the same** key.

The client only mints a new key when the user starts a genuinely new payment — a new amount, a
new card, a new charge. The key stays in UI state precisely so that a manual Retry is a replay
and not a second charge. If the key were regenerated per attempt, the whole mechanism would do
nothing, because the server would see a new key each time and treat each request as a new
payment.

The aggregator forwards the browser's `Idempotency-Key` to the payment service unchanged. The
payment service sends that same key to the gateway as well, so the gateway is protected by the
same rule: a retried create returns the original intent instead of charging twice.

---

## 3. The request fingerprint

The key identifies the attempt. It does not, by itself, say whether a repeated request is the same
request. A client that reuses a key by mistake for a different payment must not silently have the
old outcome returned, and it must not have the new payment charged under the old key.

So the payment service also computes a fingerprint:

```
request_fingerprint = sha256("{amountCents}:{currency}:{cardToken}")
```

stored as a 64-character hex digest in `payment_db.transactions.request_fingerprint`.

| Included | Why |
|---|---|
| `amountCents` | The amount is what moves money. A different amount is a different payment. |
| `currency` | The currency decides what the amount means. 2599 USD and 2599 EUR are not the same payment. |
| `cardToken` | The card is what is charged. A different card is a different payment. |

| Excluded | Why |
|---|---|
| `description` | A free-text label. It may legitimately differ between a first attempt and a retry — the user might reword it, or a client might attach a display name that changed. It carries no money. |
| `requestId`, timestamps, user agent, session id | Per-transport metadata that is different on every transmission by definition. Including any of it would make every retry look like a different request. |
| The client IP | A mobile user changing networks would break the match. |

The fingerprint therefore covers exactly the fields that determine what is charged, and nothing
else. If two requests share a key but differ in any of the three included fields, they are
different payments and the second one is refused.

---

## 4. The database constraint is the enforcement point

The check happens in the database, not in application code. The payment service inserts the row
first and charges the card second. The unique constraint `UNIQUE (user_id, idempotency_key)` on
`payment_db.transactions` is what refuses the second insert.

```mermaid
sequenceDiagram
    participant Client
    participant Aggregator as Aggregator service
    participant Payment as Payment service
    participant DB as payment_db
    participant Gateway as Gateway

    Client->>Aggregator: POST /api/v1/payments with Idempotency-Key
    Aggregator->>Payment: POST /internal/v1/payments with the same key and Bearer token
    Payment->>Payment: fingerprint equals sha256 of amountCents currency cardToken
    Payment->>DB: INSERT transactions with status PENDING

    alt Insert succeeds
        DB-->>Payment: row created
        Payment->>DB: INSERT transaction_events payment_started
        Payment->>Gateway: POST /v1/payment_intents with an Idempotency-Key
        Gateway-->>Payment: status succeeded
        Payment->>DB: UPDATE transactions status SUCCEEDED with card fields and gateway_ref
        Payment->>DB: INSERT transaction_events payment_succeeded
        Payment-->>Aggregator: transaction and replayed false
        Aggregator-->>Client: 200 with the transaction
    else Unique violation
        DB-->>Payment: duplicate key on user_id and idempotency_key
        Payment->>DB: SELECT the existing row
        DB-->>Payment: existing row
        alt Fingerprint matches
            Payment->>DB: INSERT transaction_events payment_replayed
            Payment-->>Aggregator: stored transaction and replayed true
            Aggregator-->>Client: 200 with the transaction and replayed true
        else Fingerprint differs
            Payment-->>Aggregator: conflict
            Aggregator-->>Client: 409 IDEMPOTENCY_KEY_REUSED
        end
    end
```

Why insert first and charge second:

- If the insert fails, the card is never touched. The uniqueness check happens before any money
  moves.
- If the process dies after the insert but before the charge, the row is left `PENDING`. A later
  request with the same key finds that row, sees the fingerprint match, and replays it. The
  client is told the outcome of a payment that never completed. Resolving the stranded row is
  an operational task outside the demo; what the design guarantees is that it is never charged
  again.
- The converse order — charge the card, then record it — leaves a window in which the card is
  charged and the record does not exist. A retry in that window charges the card again. The
  insert-first order closes that window.

---

## 5. The decision table

The key is scoped to a user. The unique constraint is `UNIQUE (user_id, idempotency_key)`, so two
different users may use the same key value.

| Key | Fingerprint | Stored row | Action | Response |
|---|---|---|---|---|
| New | – | None | Insert a `PENDING` row, then charge the card. | `200` with `replayed: false`. On a decline, `402 PAYMENT_DECLINED`. |
| Same | Same | `SUCCEEDED` | Do not charge. Replay the stored outcome. Append a `payment_replayed` event. | `200` with `replayed: true`. |
| Same | Same | `FAILED` | Do not charge. Replay the stored failure. Append a `payment_replayed` event. | `200` with `replayed: true`. The stored transaction is `FAILED`, so the client shows the original decline. |
| Same | Same | `PENDING` | A previous attempt is still in flight or was stranded. Do not charge. Replay the stored row. | `200` with `replayed: true`. |
| Same | Different | Any | Refuse. The key has been used for a different payment. | `409 IDEMPOTENCY_KEY_REUSED`. |

`replayed: true` tells the client that this response is a stored outcome and not a new charge.
The client renders it identically to a fresh charge, which is the point: the user does not have
to know which of the two happened.

A replay is always a `200`, including a replay of a stored failure. The outcome was decided
when the first attempt ran, so the request itself succeeded; the stored transaction carries the
status, and the client renders that status.

### Interaction with the transaction state machine

- A transaction that is already `SUCCEEDED` is **never charged again**. The state machine has no
  transition out of `SUCCEEDED`, and the replay path never calls the gateway.
- A transaction that is `FAILED` is also never retried under the same key. A retry with the same
  key replays the failure. A genuine second attempt at a failed payment must use a **new**
  `Idempotency-Key`.
- A `PENDING` row that was stranded by a crash is replayed, not re-charged. It is reconciled
  separately, by an operational task outside the demo that finds `PENDING` rows older than the
  gateway timeout. Until then, the replay path is what protects the customer.

### The `payment_replayed` event

Every replay appends a row to `payment_db.transaction_events` with `event_type =
'payment_replayed'`. The payload records the replay: the key that was repeated, the fingerprint
that was compared, the status that was stored, and the outcome that was returned.

The event trail is append-only, so the `payment_replayed` rows cannot be edited away. They are
the evidence that a second attempt did not move money, and they make a support question — "did
this customer get charged twice?" — answerable from the transaction record alone:

```
payment_started    2026-11-04T10:15:00Z
payment_succeeded  2026-11-04T10:15:01Z
payment_replayed   2026-11-04T10:15:03Z
```

---

## 6. Test cases

| id | Setup | Action | Expected result |
|---|---|---|---|
| 1 | No transaction for the key. Card `4242424242424242`. | `POST /payments` with a fresh `Idempotency-Key`. | `200`, `replayed: false`, one `SUCCEEDED` transaction, gateway called once, events `payment_started` and `payment_succeeded`. |
| 2 | No transaction for the key. Card `4000000000000002`. | `POST /payments` with a fresh `Idempotency-Key`. | `402 PAYMENT_DECLINED`, one `FAILED` transaction with `failure_code = card_declined`, events `payment_started` and `payment_failed`. No money moved. |
| 3 | A `SUCCEEDED` transaction exists for the key. | `POST /payments` with the same key and the same body. | `200`, `replayed: true`, the same transaction id, no new row, **the gateway is not called**, one `payment_replayed` event appended. |
| 4 | A `SUCCEEDED` transaction exists for the key. | `POST /payments` with the same key but a different `amountCents`. | `409 IDEMPOTENCY_KEY_REUSED`. No new row, no event, the gateway is not called, the original transaction is untouched. |
| 5 | A `SUCCEEDED` transaction exists for the key. | `POST /payments` with the same key, the same amount and currency, but a different `cardToken`. | `409 IDEMPOTENCY_KEY_REUSED`. The fingerprint covers the card token. |
| 6 | None. | Two requests with the **same** key sent simultaneously. | Exactly one `transactions` row. One request inserts and charges; the other hits the unique violation, matches the fingerprint and replays: `200` with `replayed: true`. The gateway is called **once**. One `payment_replayed` event. |
| 7 | A `FAILED` transaction exists for the key. | `POST /payments` with the same key and the same body. | `200` with `replayed: true` and the stored `FAILED` transaction. The stored failure is replayed, the gateway is not called, a `payment_replayed` event is appended. |
| 8 | A `SUCCEEDED` transaction exists for the key. | A **new** key, the same amount and card. | `200`, `replayed: false`, a second, separate transaction. The key is what makes a request idempotent, not the amount. |
| 9 | Dana has a transaction for key K. | Sam sends a request with the same key value K. | `200`, `replayed: false`, a separate transaction for Sam. The constraint is on `(user_id, idempotency_key)`, so keys are scoped per user. |
| 10 | Any. | `POST /payments` with no `Idempotency-Key` header. | `400 VALIDATION_FAILED`. The header is mandatory; a request without one is never charged. |
| 11 | The gateway charged the card, but the response was lost and the payment service crashed before recording the outcome. The row is left `PENDING`. | The client retries with the same key. | `200`, `replayed: true`, the stranded `PENDING` row. No second charge. The row is reconciled separately. |

---

## 7. What could still go wrong

| Risk | How the design limits it |
|---|---|
| The charge succeeds at the gateway, but the gateway's response is lost before the payment service records the outcome. | The row stays `PENDING`. The retry with the same key finds the row, matches the fingerprint, and replays the stored state instead of charging again. The gateway also received the same key, so a re-issued create returns the original intent rather than creating a second one. The customer is never charged twice for the same key. |
| The payment service crashes between the insert and the charge. | The row is `PENDING`. The retry replays it. No second charge, because the gateway is never called for an existing key. |
| The client generates a new key for what the user thinks is the same payment. | The server cannot detect this. This is why the key lives in UI state and is reused by the manual Retry button: the guarantee depends on the client reusing it. The server-side rule is what protects against the network, and the client-side rule is what protects against the user. |
| Two requests with the same key arrive at two different payment service instances at the same time. | The unique constraint is enforced by PostgreSQL, not by a process. One insert wins; the other gets the violation and takes the replay path. This is why the constraint, and not an in-memory check, is the enforcement point. |
| A key is reused across different users. | Harmless. The constraint includes `user_id`, so the two requests are separate transactions. |
| A transaction is `PENDING` forever after a crash. | Resolving the stranded row is an operational task outside the demo. Until it is resolved, the retry path replays the `PENDING` state rather than charging, so the failure mode is a stuck transaction rather than a duplicate charge. |
| A client reuses a key by mistake for a different amount. | The fingerprint differs and the request is refused with `409 IDEMPOTENCY_KEY_REUSED`. Nothing is charged and the original transaction is untouched. |
