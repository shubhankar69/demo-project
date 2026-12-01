# ADR-0008: Retry with exponential backoff, and a circuit breaker, on every outbound call
- Status: Accepted
- Date: 2026-12-01
- Deciders: Backend lead and technical account manager

## Context

The platform makes four kinds of outbound call, and they were not treated the same way.

The aggregator calls the identity service and the payment service. Those calls had a
timeout and nothing else. The first failure — a connection refused, a dropped
connection, one slow response — ended the request. A dependency that was down cost
every caller its full timeout: three seconds for identity, five for payment. With the
browser's own budget at ten seconds, a single unlucky call could eat most of it.

The payment service calls the card gateway. That path had a timeout, a retry, and a
circuit breaker, but all three were written by hand inside one class. The backoff was a
fixed list of two delays rather than a rule, so changing it meant changing code. The
breaker counted failed *attempts* rather than failed *calls*, and it had no half-open
state: once the reset time passed it let every caller through at once, so a dependency
that was just coming back took the full weight of the traffic. The real Stripe gateway
had none of it, because the retry had been written into the mock.

Three problems followed from this. The same idea was implemented twice, in two shapes.
The parts that were implemented were not the parts that were needed most: the aggregator
made the calls with the most users behind them and had the least protection. And the
one place where a retry could be *unsafe* — the write path — had no rule about it at
all.

The last point needs stating plainly, because it decides everything else. A retry of a
read is obviously safe. A retry of a write is only safe if the server can tell that the
second request is the same intent as the first. ADR-0004 is what makes that possible:
the client generates a one-time key, the aggregator forwards it unchanged, and the
payment service replays the stored outcome under it. Without that key, retrying a
write would double-charge a card.

## Decision

Every call that leaves a service for another service in this platform goes through one
shared adapter in `@demo/platform`, and the adapter applies the same five rules.

1. **A deadline.** The whole call has a budget, and the budget is also the cap on any
   one attempt. The attempts share what is left of it.
2. **Bounded retries with exponential backoff.** A failure that is worth another go is
   tried again, up to a maximum number of attempts, with a gap that doubles each time
   and is capped. Half of each gap is random, so a recovering dependency is not hit by
   every caller at the same instant.
3. **A circuit breaker.** After a run of failures the breaker opens, and calls are
   refused without being made at all. A dependency that is down should cost a
   millisecond, not a timeout.
4. **A rejected request is never retried.** A decline, a validation failure and a
   conflict are final answers: the same request will get the same answer next time.
   Only a request that got no answer, or a server error, is worth another go.
5. **A retried write carries the same one-time key.** The retry either creates the
   payment once or replays the stored outcome. It never charges twice.

Two rules about how the budget is spent, which follow from the first:

6. **The budget is the caller's constraint, and it is not exceeded.** The aggregator
   gives the payment service five seconds in total, so the aggregator's calls never
   take longer than that, however many attempts they make. The browser's ten seconds
   is the outer bound, and the identity gate is inside it.
7. **A failure that used the whole budget is not retried.** This is not a gap in the
   retry; it is the rule. A request that consumed the budget is a request whose
   outcome is in doubt, and an in-doubt write should be settled by the caller — which
   holds the one-time key — rather than by another attempt here. A failure that comes
   back *fast*, on the other hand, leaves room for another attempt, and that is
   exactly the case a retry is for.

The implementation is a thin adapter over two libraries rather than a hand-written
mechanism: **opossum** for the circuit breaker and **axios-retry** for the retry with
exponential backoff. The adapter is what gives them the semantics above — the shared
budget across attempts, the rule about which failures are worth another go, and the
rule that a rejected request does not count against the breaker. The libraries do the
state machine and the timing.

The breaker is per dependency and per process. A shared breaker would need a store, and
the aggregator deliberately has none.

Two consequences of the breaker are worth naming:

- **The auth gate fails closed.** If the identity circuit is open, the aggregator
  cannot confirm who the caller is, so it answers `401` and no charge is attempted.
  A dependency that is down must not turn into a request that moves money on a guess.
- **An open circuit is a `502`, not a hang.** The caller learns immediately that the
  dependency is refusing, rather than waiting for a timeout it already knows the
  answer to.

## Consequences

### Positive

- The aggregator's calls, which had no protection at all, now have the same protection
  as the gateway call. The part of the system with the most users behind it is the
  part that is best protected.
- A dependency that is down costs a millisecond instead of a timeout. On the identity
  gate that is the difference between a fast `401` and a three-second wait on every
  request.
- One implementation instead of two. The mock gateway and the real Stripe gateway now
  behave the same way, because they use the same client, and the change is a
  configuration value rather than a code change.
- The backoff is a rule rather than a list. Doubling it, capping it or changing the
  base is a configuration value.
- The breaker has a real half-open state. One probe goes through after the reset
  time, and it decides whether the dependency is healthy. A recovering service is not
  hit by every caller at once.
- A rejected request no longer counts against the breaker. A decline is the system
  working, not the dependency being sick, and it must not open the circuit.
- The retry on the write path is safe by construction rather than by luck, because
  rule 5 makes it carry the same key.

### Negative / trade-offs

- The retry makes a failure slower to report. A dependency that fails fast now takes
  the backoff before the answer comes back. That is the price of the second attempt,
  and it is bounded by the budget.
- A retried write can return a transaction that is still `PENDING`. If the first
  attempt reached the payment service and the connection dropped before the answer
  came back, the retry finds the row that is already there and replays it. That is the
  truthful answer — the charge is in flight — but the client has to be able to show
  it, and it is not the same shape as a success.
- The breaker counts failures over a window rather than consecutive failures. It opens
  when more than half the calls in the last ten seconds failed, once there have been
  at least five of them. In a burst that is three failures in a row; it is not the
  same rule as "three consecutive failures", and it is a deliberate choice of the
  library's semantics over a stricter rule.
- The circuit is per process. With more than one aggregator, each one has its own
  view of whether the dependency is healthy.
- Every call now goes through axios rather than the built-in `fetch`. That is one
  more dependency, and it is paid for in exchange for the retry behaviour, which
  `fetch` does not have.

## Alternatives considered

| Alternative | Why it was rejected |
|---|---|
| Retry only the reads, and leave the write path alone. | The write path is where a lost response hurts most: the customer does not know whether the card was charged. The one-time key is exactly what makes the write safe to retry, so refusing to retry it would leave the most valuable case unprotected. |
| Retry the write with a new key each time. | That is a second charge. The key is what identifies the intent, and it has to be the same one. |
| Put a queue in front of the internal services, so failures are absorbed by a broker. | A queue is a much larger change: it needs a broker, it turns a synchronous answer into an eventually-consistent one, and it does not solve the case where the dependency is simply down. The synchronous design was chosen deliberately in ADR-0002, and this decision does not reopen it. |
| Keep the hand-written breaker and retry, and extend them to the aggregator. | Two implementations of one idea, with the same drift the repository already has: the mock had a breaker and Stripe did not. The libraries are better tested than either, and the adapter that gives them the platform's semantics is small. |
| Use `p-retry` or `async-retry` rather than `axios-retry`. | They are good, but they are promise-level helpers with no notion of a per-attempt deadline, and they would sit beside `fetch` rather than replacing it. `axios-retry` gives the per-attempt timeout, the retry condition and the backoff in one place, on the HTTP client the services already use. |
| Share the circuit between aggregator instances. | It would need a store, and the aggregator holds no state at all — that is ADR-0003. A shared breaker is a production item, not a demo one. |
| Let the breaker count failed attempts rather than failed calls. | One call that exhausts its retries would open the circuit on its own. The dependency is then marked sick after a single bad call, which is too eager for a service that is merely slow. |

## Related records

- [ADR-0002](0002-synchronous-http-over-async.md) — why every call is synchronous HTTP.
- [ADR-0004](0004-client-supplied-idempotency-key.md) — the one-time key that makes a
  retried write safe.
- [ADR-0007](0007-solid-dry-srp.md) — why the mechanism lives in `@demo/platform`
  rather than in each service.
