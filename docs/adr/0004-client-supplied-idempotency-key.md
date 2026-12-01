# ADR-0004: Client-supplied idempotency key
- Status: Accepted
- Date: 2026-11-30
- Deciders: Backend lead and technical account manager

## Context

A customer presses Pay. The request travels to the aggregator, on to the
payment service, and the payment service calls the gateway, which charges a
card. Somewhere in that path the connection can fail: the browser loses
wifi, the response times out, or the user presses the button twice because
the screen did not update. In each case the customer may be charged twice for
one intention.

The failure is not hypothetical and it is not the server's fault in any
interesting sense. The client cannot tell the difference between "the request
never arrived" and "the request arrived, was charged, and the response was
lost". The only safe answer is to make the retry safe.

There are three places a duplicate-protection mechanism could live:

- **In the browser**, by disabling the button while a payment is in flight.
  This helps against a double-click but nothing else. A page reload, a
  browser refresh, a mobile client that was killed and restarted, or a
  network retry all bypass it.
- **In the payment service**, by remembering recent requests. This requires
  the service to hold state and to decide what counts as the same request.
- **In the client**, by generating a key for an attempt and repeating it on
  every retry of that attempt. The server then has an explicit identifier
  for the intent.

The last one puts the identifier where the intent is, which is the only place
it survives a page reload, and it lets the server enforce the rule with a
database constraint instead of with application logic.

## Decision

The client generates a UUIDv4 per payment attempt, keeps it in UI state, and
sends it in the `Idempotency-Key` header. The payment service stores it and
enforces uniqueness in the database.

The full rule:

1. The client generates a UUIDv4 for a payment attempt and keeps it in UI
   state. A manual Retry of that attempt reuses the same value. A new
   payment, even for the same amount and card, gets a new value.
2. The payment service computes a `request_fingerprint` as the sha256 of
   `amountCents:currency:cardToken`.
3. It inserts a `PENDING` row carrying the `(user_id, idempotency_key)`
   pair. The unique constraint on that pair is the enforcement point.
4. On a unique violation, it loads the existing row and compares
   fingerprints:
   - the fingerprints match, so this is a retry of the same intent: the stored
     outcome is replayed, the response is `200` with `replayed: true`, and a
     `payment_replayed` event is written;
   - the fingerprints differ, so the same key was used for a different
     payment: the response is `409 IDEMPOTENCY_KEY_REUSED`.
5. A transaction that is already `SUCCEEDED` is never charged again.

The key is scoped per user. The unique constraint is on
`(user_id, idempotency_key)`, so two customers cannot collide and one
customer's key says nothing about another's.

## Consequences

### Positive

- The retry is free for the client. Sending the same request again is
  correct, and the caller does not have to know whether the first attempt
  succeeded.
- The database is the enforcement point. The guarantee does not depend on the
  application being perfectly reliable, on a lock being held correctly, or on
  two replicas coordinating. A unique constraint either holds or it does not.
- A repeated key replays the stored outcome instead of charging again. The
  client sees a success and the transaction it already has, so a retry after
  a lost response is indistinguishable from a first success.
- A key reused with different parameters is caught explicitly, as
  `409 IDEMPOTENCY_KEY_REUSED`, rather than silently charging the wrong
  amount or silently doing nothing.
- The mechanism covers every way a duplicate happens: double-clicks,
  retries, network timeouts, page reloads and a second browser tab.
- The key is visible end to end, so it can be logged and correlated across the
  aggregator, the payment service and the gateway.

### Negative / trade-offs

- The client must hold the key. If the web app mints a new key on every
  attempt, it gets no protection at all. The correctness of the guarantee
  depends on a client-side rule that a server cannot enforce.
- The client must be able to distinguish a retry from a new payment. That is
  a small amount of UI state that has to be got right, and it is the part of
  this design most likely to be implemented incorrectly by a new client
  author.
- The transaction row carries two extra columns, `idempotency_key` and
  `request_fingerprint`, and the fingerprint has to be computed on every
  attempt, including the ones that turn out to be replays.
- A replay is not free for the server: the request still reaches the payment
  service, which still has to load the row and compare fingerprints. It is
  free of a *charge*, not free of work.
- Two genuinely separate payments of the same amount and card, if the client
  reuses a key for both, are rejected. The key must be per attempt, not per
  intent shape.

## Alternatives considered

| Alternative | Why it was rejected |
|---|---|
| The server generates the key and returns it to the client. | A retry then looks like a new request. The server has no way to tell a retry from a second real payment, because the only difference between them is on the client side. It moves the problem rather than solving it. |
| A hash of the request body as the deduplication key. | It blocks legitimate repeat payments. A customer paying 25.00 USD with the same card twice, on purpose, produces the same hash and the second payment would be rejected or silently replayed. The key has to identify an attempt, not a shape of request. |
| A time-window dedupe, for example ignoring an identical payment within 30 seconds. | It needs a clock, a store and a policy, and it produces two failure modes: a legitimate second payment inside the window is dropped, and a retry after the window is charged twice. The window is a guess about user behaviour; the unique constraint is a fact about the database. |
| Disabling the submit button while the request is in flight. | It handles the double-click and nothing else. It does not survive a page reload, a retry from a proxy, or a second tab, and it puts the guarantee in the browser rather than in the system that moves money. It is worth doing in the UI as well, but it is not a substitute. |
| A distributed lock held during the payment, released on completion. | Locks have to expire, they have to be released when a process dies, and a lock that expires early reopens the double-charge window. The unique constraint has no such failure mode. |
