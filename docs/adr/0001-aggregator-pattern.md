# ADR-0001: Aggregator pattern
- Status: Accepted
- Date: 2026-11-30
- Deciders: Backend lead and technical account manager

## Context

The demo is built from three services: an aggregator, an identity service and
a payment service. They exist as separate services because they have separate
responsibilities and separate data ownership, not because the client asked for
three processes on three ports. Identity owns users and passwords. Payment
owns money and the transaction trail. The aggregator coordinates.

That leaves a question the browser has to be answered in one of two ways.
Either the browser learns about all three services, or it does not.

If the browser learns about all three, it has to hold three base URLs and
handle three response shapes. Worse, each service needs its own authentication
mechanism, because the browser is the only thing in front of them. The
services are on different ports, so the browser's same-origin policy stops
covering them and every service needs CORS configured. The customer ends up
with a browser application that is the integration point, which is exactly the
layer that should be thinnest.

There is a second pressure. The demo has to be legible to someone reading it
in an interview. A system where the entry point is obvious, and where the
rules about who may call what are enforced in one place, is worth more than a
system with more moving parts and no obvious front door.

## Decision

The aggregator is the only public entry point.

- The browser talks to the aggregator on `:3000` under the prefix `/api/v1`,
  and to nothing else.
- The identity service (`:3001`) and the payment service (`:3002`) are
  internal. They are not reachable from the browser and are protected by the
  network boundary.
- The aggregator authenticates the caller, fans out to the internal services,
  merges what they return, and shapes the response into the aggregate
  envelope: `data`, `meta`, `partial` and `services`.
- The internal services keep their own route prefixes (`/internal/v1`) and
  their own contracts. They are not written to be called by a browser.
- The aggregator owns no data. It stores nothing, caches nothing and holds no
  session (see [ADR-0003](0003-stateless-aggregator.md)).

## Consequences

### Positive

- The browser has one address, one token format and one error envelope. There
  is a single place where the API surface is described.
- The attack surface is smaller. One service is exposed to the internet; two
  are not. A flaw in an internal service is not reachable by an anonymous
  caller.
- Authentication, rate limiting, request ids, timeouts and error mapping are
  enforced in one place instead of three, so they cannot drift apart.
- Logging and tracing have a natural join point. The request id the
  aggregator generates is passed inward, so one call can be followed through
  the whole fan-out.
- The fan-out is where the partial-failure rules live: if payment is
  unavailable but identity answered, the aggregator returns what it has with
  `partial: true` and names the failed service.
- It reads well. "One entry point" is a sentence, and the demo can be
  explained with it.

### Negative / trade-offs

- Every request through the aggregator costs an extra network hop. The
  aggregator's own latency is added to the user's.
- The aggregator has to stay up for the system to work. It is the single point
  of failure even though it holds no data, and its restart is visible to every
  user at once.
- The aggregator can become a place where logic piles up: mapping, merging,
  envelope shaping and error translation all land there. It needs discipline
  to stay a coordinator rather than a second business-logic service.
- The internal APIs are exposed as a second surface, one hop in from the
  public one. Anything reachable internally has to be treated as sensitive.
- Because the aggregator is the only door, a bug in it blocks every feature,
  not just one.

## Alternatives considered

| Alternative | Why it was rejected |
|---|---|
| The browser calls all three services directly. | The browser would need three base URLs, three CORS configurations and three auth flows. The customer-facing application would become the integration layer, and the request id could no longer be traced across the fan-out. It also puts identity and payment directly on the public network. |
| A BFF with per-screen endpoints, for example one endpoint that returns exactly the dashboard screen. | It moves the fan-out to the endpoint layer, which means one endpoint per screen and a growing pile of bespoke response shapes. It also couples the API to the current UI layout, so a second client - an agent tool, a mobile app - would need its own set of endpoints. The aggregator returns composed resources instead, which serves more than one client. |
| An API gateway plus a separate BFF per client. | Two layers of indirection and two places to enforce the auth rules, for a demo with one client and a handful of endpoints. The gateway would forward traffic to the internal services and the BFF would call the same services, which doubles the failure modes without adding a capability. |
