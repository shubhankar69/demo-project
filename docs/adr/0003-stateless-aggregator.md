# ADR-0003: Stateless aggregator
- Status: Accepted
- Date: 2026-11-30
- Deciders: Backend lead and technical account manager

## Context

The aggregator sits on the path of every request. It authenticates the
caller, calls identity for the profile and payment for the transactions, and
merges the answers. It is the natural place to make the system faster, and
there are obvious things to cache.

The customer profile is the obvious candidate. `GET /dashboard` needs the
user's name and role and the recent transactions. If the aggregator kept the
profile in memory after the first call, or in a local cache with a short
time-to-live, it would save one internal hop on every subsequent request.

There is also the question of session state. The aggregator could hold the
refresh token, or a server-side session, instead of the browser presenting a
token on every call. That would let it revoke access centrally.

The counter-argument is about ownership. The profile belongs to identity. The
transactions belong to payment. The moment the aggregator keeps a copy, there
are two copies, and the copy can be stale: a role changed in identity would
still be the old role in the aggregator's cache, and a suspended user could
keep their cached access for the length of the time-to-live. The stale copy
is not a bug that gets noticed later; it is a security problem that only shows
up when it matters.

A demo also gets restarted a lot. Anything held in a process's memory is lost
on restart, and anything held in a session store is another thing to run.

## Decision

The aggregator is stateless. No database, no session store, no cache.

- Every request is served fresh from the services that own the data. The
  aggregator calls identity for the profile and payment for the transactions
  on each read, and merges them into the response it returns.
- The only thing it holds between requests is configuration: the two base
  URLs, the shared JWT secret and the token lifetimes.
- The customer is identified by the access token on the request. The
  aggregator verifies that token locally, then forwards the same token to the
  internal services, which verify it themselves (see
  [ADR-0005](0005-single-jwt-service-auth.md)).
- Nothing is written to `identity_db` or `payment_db` by the aggregator. It
  has no database URL in its configuration.

## Consequences

### Positive

- The aggregator scales horizontally with no sticky sessions and no session
  affinity. Any instance can serve any request, because the request carries
  everything needed to serve it.
- It can be restarted at any moment with no loss of state and no reconciliation
  afterwards. There is nothing to rebuild and nothing to migrate.
- There is no stale copy of anything. A role change, a suspension or a new
  transaction takes effect on the next request, because the next request asks
  the owning service.
- It cannot accidentally become a second source of truth. There is no place
  for business data to accumulate.
- Two database owners, one clear boundary each. A reader asking "who owns
  this table?" gets one answer per table.
- Deployment is simple. A new instance needs the same environment variables
  as any other and is ready to serve.

### Negative / trade-offs

- One extra hop on every request. The aggregator's own latency is added to
  the user-visible latency of every screen, and the fan-out to two services
  makes it two hops on the read paths.
- Reads cost more than they would with a cache. `GET /dashboard` is two
  internal calls every time, not one call plus a cache lookup.
- The load on identity and payment is proportional to the traffic, since
  nothing is served from a local copy.
- The aggregator cannot work offline or in a degraded mode. If identity is
  down, there is no profile, even though the aggregator is running perfectly.
  The partial response covers that case but does not remove it.
- Some of the work that would be done by a cache - eviction, invalidation,
  stampede protection - is avoided, but the equivalent work - timeouts,
  circuit breaking, backpressure - has to be done instead.

## Alternatives considered

| Alternative | Why it was rejected |
|---|---|
| An in-memory cache of the customer profile with a short time-to-live. | The cached profile can disagree with identity. A role downgrade or a suspension would not take effect until the entry expired, which is a window of incorrect authorisation, and it is the kind of bug that is very hard to reproduce on a demo and easy to miss in production. |
| A shared cache such as Redis in front of identity. | It has the same staleness problem as a local cache, plus a new component to run, and the cached object is still owned by identity. It solves a latency problem the demo does not have. |
| Server-side sessions held by the aggregator, with the refresh token kept server-side. | The aggregator would need a store, and the store would become a session and revocation surface that has to be secured, scaled and expired. The stateless bearer-token model already gives revocation, because the refresh token is hashed and revocable in `identity_db.refresh_tokens`. |
| A read-through cache with event-driven invalidation from identity and payment. | This is the sophisticated version of the same idea and it is the right answer at a scale where the extra hop actually costs something. It needs a reliable event channel to invalidate on, which the demo deliberately does not have (see [ADR-0002](0002-synchronous-http-over-async.md)). It is a production step, not a demo step. |
