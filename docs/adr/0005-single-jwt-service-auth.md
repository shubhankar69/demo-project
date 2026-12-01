# ADR-0005: Single JWT for service-to-service calls
- Status: Accepted
- Date: 2026-11-30
- Deciders: Backend lead and technical account manager

## Context

The aggregator calls identity and payment on the customer's behalf. Those
calls have to answer two questions: is this caller allowed to make this
request, and who is the caller. Two designs were considered.

**Design A: the customer's JWT alone.** The browser presents its access token
to the aggregator. The aggregator verifies it, then forwards the same token to
the internal services. Each internal service verifies the signature and the
expiry itself. There is one credential in the system.

**Design B: the customer's JWT plus a second credential for internal calls.**
The browser's token would still be the customer's identity, but every internal
hop would additionally carry a shared secret, so that only services holding
that secret could talk to the internal services.

Design B is a common pattern, and it is worth being precise about what it
buys and what it costs. It protects the internal services against a caller
who has a valid customer token but is not the aggregator. In this system, the
only party that holds a valid customer token and can reach the internal
services is the aggregator, because the internal services are not reachable
from the browser at all. The threat the second credential addresses is
therefore not one that the deployment currently has.

The cost of Design B is real and immediate. Two credentials means two
secrets to generate, store, rotate and distribute, and two to forget. It means
the internal services cannot be called with a token alone, so every internal
client has to assemble both, and every internal route has to check both. It
means a test has to carry both. It means that when something is rejected, the
question "which credential was wrong?" has to be answered before anything
else can be debugged.

The demo also needs to be explainable. "The customer's token is the only
credential in the system" is one sentence that a client can repeat. "There is
a token for the user and a separate key for the internal network" is a
sentence that starts a question.

There is a third dimension: the shape of the production upgrade. The demo
signs tokens with HS256 and a shared `JWT_SECRET`, because that is the
simplest thing that works with three processes on one machine. The production
step is RS256 with a published JWKS, where each service fetches the public
key and no service holds a secret that can mint tokens. That upgrade is much
easier when there is only one credential to upgrade.

## Decision

The customer's JWT is the only credential in the system.

- The browser sends `Authorization: Bearer <accessToken>` to the aggregator.
- The aggregator verifies the token locally and forwards the **same** Bearer
  token to identity and payment on their internal routes. It does not mint a
  second token and it does not add a second header.
- Each internal service verifies the signature and the expiry locally. There
  is no extra hop to an authorisation server, no introspection call, and no
  reliance on the aggregator having checked anything.
- Because the internal services verify the token themselves, every service
  independently knows who the customer is. Identity does not need to trust
  the aggregator's word about who is calling, and neither does payment.
- There is no separate service-to-service key. No internal shared secret is
  distributed, and none exists in the design.
- The internal services are protected by the network boundary: they are not
  reachable from the browser. The aggregator on `:3000` is the only way in.
- Tokens are signed with HS256 and a shared `JWT_SECRET` for the demo. The
  access token lives 15 minutes, the refresh token 7 days, and the refresh
  token is stored hashed (sha256) in `identity_db.refresh_tokens` and can be
  revoked.

## Consequences

### Positive

- One credential to understand, one secret to manage. There is no key
  distribution step, no second secret to leak, and no question about which
  credential a failing request is missing.
- Every service knows the customer. Each internal service verifies the token
  itself, so the identity of the caller is never a claim made by another
  service that has to be trusted. The security property does not depend on
  the aggregator being correct.
- No extra hop. Authorisation is a local signature check, so the internal
  calls cost one network round trip, not two.
- The forwarding is a straight pass-through. There is no token exchange, no
  claim rewriting and no mapping between the customer-facing claims and an
  internal representation, so there is nothing to get wrong in translation.
- Simpler tests. A test of an internal service needs a valid token, which it
  can mint from the same secret. It does not need a mock of the aggregator.
- The path to RS256 is clear. When the services move to RS256 with a
  published JWKS, there is one thing to change: how the signature is
  verified. The credential model does not change, because there is only one
  credential.

### Negative / trade-offs

- The internal services rely on the network boundary. They are protected by
  not being reachable from outside, not by anything in the code. If the
  network boundary is misconfigured, an internal route that trusts a valid
  customer token is exposed. There is no second layer to catch that.
- There is no proof that a caller is the aggregator. Any holder of a valid
  customer token that can reach the internal network can call the internal
  routes. In the demo that is not reachable, but it is a property of the
  deployment rather than of the code.
- HS256 needs a shared secret, and a shared secret is a secret that all three
  services hold, including any service that only ever needs to verify. The
  production answer is RS256 with a published JWKS, but the demo runs on
  HS256 and the shared secret has to be managed as a real secret in any
  environment that is not a laptop.
- The token travels further than a design where the aggregator exchanged it for
  an internal token. It reaches the internal services on every call, which
  means every internal service is a place where a leaked token is valid.
- There is no separate way to revoke a compromised internal caller. Revoking
  a session is a customer-level action; it does not distinguish between the
  aggregator and something else holding the same token.

### Next steps before launch

- Move to RS256 with a published JWKS, so no service holds a secret that can
  mint tokens.
- Add mutual TLS on the internal hops, so the internal boundary is enforced
  by cryptography rather than by network configuration alone.
- Keep the internal routes off the public network at the platform level, as
  an explicit network policy rather than a convention.

## Alternatives considered

| Alternative | Why it was rejected |
|---|---|
| The customer's JWT plus a separate internal shared secret, sent as an extra header on internal calls. | It protects against a threat the deployment does not currently have, because the internal services are not reachable from the browser and the only holder of a valid customer token that can reach them is the aggregator. In exchange it adds a second secret to generate, rotate and distribute, a second header for every internal client to carry, and a second thing for every internal route to check. The failure mode of forgetting it is an outage in the demo, not a breach. |
| Mutual TLS from the start, with client certificates for the internal hops. | It is the right long-term answer for the internal boundary, and it is on the list before launch. It was not built into the demo because it needs certificate issuance and rotation, a trust store in every service, and a debugging story for TLS errors that is considerably longer than "the token was rejected". It also does not solve the identity question on its own: a service still has to know who the customer is, which is what the forwarded token answers. |
| A service mesh handling the internal authentication. | It moves the internal trust question out of the services, but it introduces an infrastructure dependency that has to be run, upgraded and explained, and the services would still need the token to know the customer. For three processes on one machine it is a large amount of machinery for one boundary. |
| The aggregator exchanges the customer token for a separate internal token minted by identity. | It gives a token scoped to the internal hop, but it adds a token exchange on every request, a second token lifetime to reason about, and a dependency: if identity is down, no internal call can be authorised at all. It also means the internal services trust identity's signature instead of the customer's, which makes the token chain longer for no gain in the demo. |
| OAuth 2.0 client credentials for service-to-service calls. | It is designed for a service acting on its own behalf. Here every internal call is on behalf of a named customer, and the customer's token already carries that identity. A client-credentials token would identify the aggregator, not the customer, and would need to be combined with the customer identity - two credentials again. |
