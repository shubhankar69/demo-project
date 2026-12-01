# 05 — Security

The authentication and authorisation model of the Primerica demo platform, the trust boundaries
around it, and what has to change before this runs in production.

Related documents: [API contracts](03-api-contracts.md) · [Data model](04-data-model.md) ·
[Idempotency](06-idempotency.md)

---

## 1. The authentication model

There is exactly one credential in the system: the customer's JSON Web Token. A user signs in with
an email and password, and the identity service returns a signed access token and an opaque
refresh token. The browser sends the access token as `Authorization: Bearer <accessToken>` on
every call to the aggregator. The aggregator forwards that same token, unchanged, to the identity
and payment services on their internal routes, and each of those services verifies the signature
and the expiry locally. There is no second credential of any kind: no separate service-to-service
key, no shared secret between services, no service-to-service token. The identity and payment services are
not routable from the browser, and that is a network boundary rather than a credential: it keeps
attackers out of the internal surface, but it does not and must not replace verification. A
compromised aggregator must not be able to assert "this is customer 42" without a token that
proves it.

---

## 2. Token lifecycle

```mermaid
sequenceDiagram
    participant Browser
    participant Aggregator as Aggregator service port 3000
    participant Identity as Identity service port 3001
    participant Payment as Payment service port 3002

    Browser->>Aggregator: POST /api/v1/auth/login
    Aggregator->>Identity: POST /internal/v1/auth/token
    Identity->>Identity: Check bcrypt hash and user status
    Identity-->>Aggregator: accessToken 15 min and refreshToken 7 days
    Aggregator-->>Browser: accessToken and refreshToken

    Browser->>Aggregator: GET /api/v1/payments with Authorization Bearer
    Aggregator->>Identity: POST /internal/v1/auth/verify with same Bearer token
    Identity-->>Aggregator: userId, email, name, role
    Aggregator->>Payment: POST /internal/v1/payments with same Bearer token
    Payment->>Payment: Verify signature and exp locally
    Payment-->>Aggregator: transaction and replayed
    Aggregator-->>Browser: 200 transaction

    Note over Browser,Aggregator: Access token expires after 15 minutes
    Browser->>Aggregator: POST /api/v1/auth/refresh
    Aggregator->>Identity: POST /internal/v1/auth/refresh
    Identity->>Identity: Look up sha256 hash, rotate, revoke the old token
    Identity-->>Aggregator: new accessToken and new refreshToken
    Aggregator-->>Browser: New tokens
```

Steps in order:

1. **Sign in.** The browser posts email and password to the aggregator, which passes them to the
   identity service.
2. **Token issued.** The identity service verifies the bcrypt hash, checks that the account is
   `active`, signs an access token with HS256, stores the SHA-256 hash of a refresh token, and
   returns both.
3. **Attached to each request.** The browser sets `Authorization: Bearer <accessToken>` on every
   call to the aggregator.
4. **Verified by identity.** The aggregator forwards the same token to the identity service,
   which verifies the signature and the expiry locally and returns the subject's id, email, name
   and role.
5. **Expires.** After 15 minutes the access token is rejected with `401 TOKEN_EXPIRED`.
6. **Refreshed.** The browser posts the refresh token, the identity service rotates it, and a new
   access token is issued.

---

## 3. Access token claims

The access token is a JWT signed with HS256 and a shared `JWT_SECRET`. In production it is
replaced by RS256 with a published JWKS; see the hardening checklist in section 10.

| Claim | Type | Meaning | Example |
|---|---|---|---|
| `sub` | string (uuid) | The user id. The only identifier any service should trust about who the caller is. | `"11111111-1111-4111-8111-111111111111"` |
| `email` | string | The user's email address. | `"dana@example.com"` |
| `name` | string | The user's display name. | `"Dana Customer"` |
| `role` | string | The authorisation role. One of `customer`, `agent`, `admin`. | `"customer"` |
| `iat` | integer | Issued-at time, seconds since the Unix epoch. | `1764600000` |
| `exp` | integer | Expiry time, seconds since the Unix epoch. `iat` plus 900. | `1764600900` |
| `jti` | string (uuid) | A unique id for this token. Lets a specific token be identified in logs and, in a production system, revoked. | `"9b2f7c1e-4d3a-4f6b-8a2c-1e5d9f0a3b7c"` |

Roles:

| Role | Summary of what it grants |
|---|---|
| `customer` | Acts on their own account. |
| `agent` | Acts on their own account, and may read any account's transactions. |
| `admin` | Acts on any account. |

The token carries no permissions list and no scopes. Authorization is decided from `role` against
the matrix in section 7.

---

## 4. Token lifetimes and storage

| Token | TTL | Signed | Stored where | Revocable |
|---|---|---|---|---|
| Access token | 15 minutes | Yes, HS256 with `JWT_SECRET` | Nowhere. It is stateless and held only by the browser. | Not directly. Short TTL bounds the damage; `jti` is recorded so a production revocation list is possible. |
| Refresh token | 7 days | No. It is an opaque random string. | `identity_db.refresh_tokens`, hashed. | Yes. |

Refresh token storage:

| Column | Value |
|---|---|
| `token_hash` | SHA-256 hex digest of the token. The token itself is never written to the database. |
| `expires_at` | Issue time plus 7 days. |
| `revoked_at` | `NULL` while active. Set on refresh (rotation) and on logout. |
| `user_id` | The owning user. `ON DELETE CASCADE` from `users`. |

A refresh request hashes the presented token with SHA-256, looks up the digest, and rejects it if
it is unknown, expired or already revoked. Refresh rotates: the old row is stamped with
`revoked_at` and a new token is issued. Logging out sets `revoked_at` and stops the access token
from working only when it expires, at most 15 minutes later.

Storing only the hash means a leaked database dump does not yield usable refresh tokens. SHA-256
is used rather than bcrypt because the input is already high-entropy random data, so there is
nothing for a slow hash to defend against, and lookups must be fast.

---

## 5. How each service verifies the token

Every service that receives a Bearer token performs the same two checks itself, using the shared
`JWT_SECRET`:

1. Recompute the signature with HS256 and compare it with the one on the token.
2. Compare the current time with `exp` and reject the token if it has passed.

The aggregator additionally calls `POST /internal/v1/auth/verify` on the identity service when it
needs profile data beyond the token, such as the `summary` on `/me`.

Why no service trusts another's say-so:

| Reason | Effect |
|---|---|
| The aggregator is not a security boundary. | It is a router and a policy point. If it said "trust me, this is customer 42", a compromised aggregator would be able to charge any account. |
| Defence in depth. | The payment service verifies the token and derives the owning user from `sub`. It does not accept a `userId` from an unverified field on the write path. |
| Local verification is cheap. | A signature check and a comparison cost microseconds. A network hop to ask another service who the caller is would add latency and a new failure mode to every request. |
| The internal network is not a credential. | Compromise of an internal host is a real scenario. Authentication that depends on network position alone collapses the moment that host is reached. |

The internal routes are protected by the same Bearer token as the public routes, not by anything
extra.

---

## 6. Trust boundary

```mermaid
flowchart TB
    subgraph browserzone["Untrusted - the browser"]
        webapp["web - React app port 5173"]
    end

    subgraph edge["Public edge - the only public-facing service"]
        agg["aggregator-service port 3000 - prefix /api/v1"]
    end

    subgraph internalzone["Internal network - not routable from the browser"]
        idsvc["identity-service port 3001 - prefix /internal/v1"]
        paysvc["payment-service port 3002 - prefix /internal/v1"]
        gateway["mock-gateway port 3003 - prefix /v1"]
    end

    subgraph datatier["Data tier - one container, two databases"]
        iddb[("identity_db port 5432 - users and refresh_tokens")]
        pdb[("payment_db port 5432 - transactions and transaction_events")]
    end

    webapp -->|"HTTPS and Authorization Bearer"| agg
    agg -->|"Same Bearer token forwarded"| idsvc
    agg -->|"Same Bearer token forwarded"| paysvc
    paysvc -->|"Idempotency-Key and cardToken"| gateway
    idsvc --> iddb
    paysvc --> pdb
```

| Zone | What is exposed | Who may reach it |
|---|---|---|
| Browser | The web app, and the public API on `:3000`. | Anyone on the internet. |
| Public edge | The aggregator's `/api/v1` routes. | The browser, and the internal services that call the aggregator. |
| Internal network | The identity and payment services on `:3001` and `:3002`, and the gateway on `:3003`. | The aggregator, the payment service. Not the browser. |
| Data tier | `identity_db` and `payment_db` on `:5432`. | The identity service and the payment service, each with its own credentials. Not the aggregator. |

The aggregator has no database access and holds no schema. The identity service cannot reach
`payment_db`, and the payment service cannot reach `identity_db`.

---

## 7. Role-based access control

| Route | `customer` | `agent` | `admin` |
|---|---|---|---|
| `POST /payments` | own account | own account | any account |
| `GET /payments` | own | any | any |
| `GET /me`, `GET /dashboard` | own | own | any |

Notes on the matrix:

- The charged account is always the subject of the token. The payment routes take no target user
  field, so in this demo the write path always acts on the caller's own account. The admin's
  broader scope is visible on the read path, where `GET /payments?userId=` names another account.
  Supporting an administrator charging a different account would need a target-user field added
  to the route contract; it is deliberately not there now.
- `GET /me` and `GET /dashboard` return the caller's own data. For a `customer` or `agent` that
  is their account; an administrator sees their own account the same way, and uses
  `GET /payments?userId=` to read another account.

Where the checks happen:

| Layer | What it enforces |
|---|---|
| Aggregator, guard | A JWT guard verifies the signature and expiry on every protected route and attaches the claims to the request. A roles guard then compares the `role` claim against the route's allowed roles. This is the first line, and it is the line that decides what the browser can ask for. |
| Aggregator, ownership | On routes that name a resource, the aggregator compares the resource's `userId` with the token's `sub` and rejects a mismatch with `403 FORBIDDEN` or hides it behind `404 NOT_FOUND`. |
| Payment service, guard | The payment service runs its own JWT guard on its internal routes and derives the owning user from `sub`. It does not accept a `userId` on the write path, so the charge cannot be redirected by a caller who has tampered with the body. |
| Payment service, ownership | Read queries are scoped by the token's `sub` unless the role permits a broader scope, so a `customer` listing payments only ever sees their own rows. |
| Identity service, guard | The identity service verifies the token on `/auth/verify` and returns the subject's own claims. It never returns data for an id the caller did not present. |

The check is deliberately made twice — once in the aggregator and again in the payment service.
The aggregator's guard protects the platform. The payment service's guard protects the money, and
it holds even if the aggregator is misconfigured or compromised.

---

## 8. Input validation and card data

### 8.1 Where validation happens

| Layer | What it validates |
|---|---|
| Edge, in the aggregator | The shape of the public request: body types, required fields, string lengths, UUID format, query parameters, and the presence of `Authorization` and `Idempotency-Key`. |
| Payment service | The same rules again, plus the rules that matter to money, applied to the values it actually stores. |

The aggregator validates for the client's benefit, with fast, friendly `400 VALIDATION_FAILED`
responses. The payment service validates because it is the service that writes the row, and it
cannot assume the caller was careful. A request that reaches the payment service with
`amountCents` of `-1` is rejected there, not stored.

### 8.2 The rules

| Field | Rule | Failure |
|---|---|---|
| `amountCents` | A positive integer. Zero and negatives are rejected. No floating point. | `400 VALIDATION_FAILED` |
| `currency` | Exactly three letters, uppercase, from the ISO-4217 list. | `400 VALIDATION_FAILED` |
| `cardToken` | A non-empty opaque string from the gateway tokeniser. | `400 VALIDATION_FAILED` |
| `description` | Optional, at most 280 characters. | `400 VALIDATION_FAILED` |
| `Idempotency-Key` | A UUIDv4, at most 128 characters. | `400 VALIDATION_FAILED` |
| `limit` | An integer from 1 to 100. | `400 VALIDATION_FAILED` |
| `cursor` | An opaque string the client did not construct. | `400 VALIDATION_FAILED` |
| `email` | A valid email address, at most 254 characters. | `400 VALIDATION_FAILED` |
| `password` | 1 to 128 characters. | `400 VALIDATION_FAILED` |

### 8.3 Card data

A raw card number never enters the platform. The browser collects card details through a gateway
tokeniser and receives an opaque `cardToken`. Only the gateway ever sees a card number.

| Layer | What it holds |
|---|---|
| Browser | The card token, and transiently the card details inside the tokeniser frame. |
| Aggregator | The card token, in transit only. It is not logged and not stored. |
| Payment service | The card token, in transit only. It is not logged and not stored. |
| Gateway | The card reference. This is the only component that can resolve it. |
| Database | `card_brand` and `card_last4`, and nothing else. No PAN, no CVV, no expiry. |

The stored fields are enough to show "Visa ending 4242" in the transaction list, and not enough
to reconstruct a card. The database schema has no column that could hold a PAN, so a mistake in
the service code cannot leak one.

---

## 9. Secrets and environment variables

| Variable | Used by | Purpose | Handling |
|---|---|---|---|
| `JWT_SECRET` | identity, aggregator, payment | Signs and verifies access tokens. | In an environment file or a secret manager. Never in source, never in the browser bundle. Rotated by rotating the secret and re-issuing tokens; see section 10. |
| `PORT` | each service | The port the service listens on. | Not a secret. |
| `DATABASE_URL` | identity, payment | The connection string for that service's own database. | Per-service credentials. The aggregator does not have one. |
| `GATEWAY_MODE` | payment | `mock` uses the mock gateway on `:3003`; `stripe` uses the real gateway. | Not a secret. |
| `GATEWAY_BASE_URL` | payment | The gateway base URL. | Not a secret. |
| `STRIPE_SECRET_KEY` | payment | The real gateway's API key. Only set when `GATEWAY_MODE=stripe`. | Never committed. Never sent to the browser. |
| `CORS_ALLOWED_ORIGINS` | aggregator, mock gateway | The origins allowed to call the API, in this demo `http://localhost:5173,http://localhost:4173`. | Not a secret. |
| `NODE_ENV` | all | Environment name. | Not a secret. |
| `LOG_LEVEL` | all | Log verbosity. | Not a secret. |

Rules:

- A secret never enters the source tree. There is no default value for `JWT_SECRET`; the service
  refuses to start without one.
- A secret never enters the browser bundle. The web app has no secret of its own. `VITE_`-prefixed
  variables are compiled into the bundle and are public by definition, so no secret ever uses
  that prefix.
- Every secret is per environment. Development, test and production have different values.
- The identity and payment services use different database credentials, so a leak of one does not
  open the other.
- Tokens, passwords, card tokens and card numbers are redacted in logs.

---

## 10. Production hardening checklist

| Item | Status in this demo | What it means |
|---|---|---|
| RS256 with a published JWKS | Designed in | Replace HS256 and the shared `JWT_SECRET` with an asymmetric key pair. Services verify with the issuer's public key, so a compromised service cannot mint tokens. Rotate keys without redeploying every service. |
| Mutual TLS between services | To add before launch | The aggregator, identity and payment services present certificates to each other, so a process on the internal network cannot simply call an internal route. |
| Rate limiting | To add before launch | Per-IP and per-account limits on the auth routes in particular, so credential stuffing is stopped before it becomes an incident. The `429 RATE_LIMITED` code is already part of the API contract. |
| Secret rotation | Designed in | `JWT_SECRET` and the database credentials can be rotated without a full stop. The identity service supports two valid secrets during a rotation window. |
| Key revocation | To add before launch | A revocation list keyed on the `jti` claim, so a leaked access token can be invalidated before its 15-minute expiry. |
| Content Security Policy | To add before launch | A strict CSP served by the web app, with no inline scripts and no third-party script origins. |
| Audit logging | Designed in | The payment service already writes an append-only event trail per transaction, and every request carries a `requestId` that all three services log. |
| Dependency scanning | To add before launch | Automated scanning of the build for known vulnerable packages, and a lockfile that is reviewed on every change. |
| TLS everywhere | To add before launch | TLS from the browser to the aggregator and between all internal services. The demo runs over plain HTTP on localhost only. |
| Least-privilege database roles | To add before launch | The identity service's role can read and write `identity_db` only; the payment service's role can read and write `payment_db` only, and has no `UPDATE` or `DELETE` on `transaction_events`. |

---

## 11. Upstream resilience

Every call that leaves a service for another service in this platform is bounded the
same way: a deadline, bounded retries with exponential backoff, and a circuit breaker.
The rules and the reasoning are in
[ADR-0008](adr/0008-retry-backoff-circuit-breaker.md); the implementation is one shared
adapter in `@demo/platform`, built on `opossum` for the breaker and `axios-retry` for
the retry.

| Control | Value |
|---|---|
| Deadline | The budget for the whole call, and the cap on any one attempt. |
| Attempts | At most 3, including the first. |
| Backoff | Exponential, doubling each time and capped. Half of each gap is random. |
| Circuit breaker | Opens when more than half the calls in the last 10 seconds failed, once there have been at least 5. One probe goes through after 30 seconds. |
| Browser to aggregator | 10 seconds. |
| Aggregator to identity service | 3 seconds. A failure here is `401 UNAUTHENTICATED`: the auth gate failed, so no charge is attempted. |
| Aggregator to payment service | 5 seconds. A failure here is `504 UPSTREAM_TIMEOUT`. |
| Payment to gateway | 3 seconds. |

The 5-second aggregator-to-payment deadline is the binding outer bound. The payment service
sizes its gateway budget to fit inside it, so on a slow gateway the aggregator's deadline is
reached first and the browser sees `504 UPSTREAM_TIMEOUT`, and the payment service records the
attempt as failed.

Three properties make this safe:

- Every retry carries the same `Idempotency-Key`, so a retried gateway call cannot create a
  second charge. The gateway is given an `Idempotency-Key` as well. The same holds for a
  retried charge at the aggregator: it carries the browser's key unchanged, so it either
  creates the payment once or replays the stored outcome.
- The circuit breaker fails closed. While it is open the payment service does not call the
  gateway at all and returns `502 UPSTREAM_ERROR`. It does not guess an outcome. The same
  holds for the aggregator's auth gate: an open identity circuit answers `401`, because a
  dependency that is down must not turn into a request that moves money on a guess.
- A rejected request is never retried and never counts against the breaker. A decline, a
  validation failure and a conflict are final answers; the same request will get the same
  answer next time.

## 12. Threats

| Threat | What the design does |
|---|---|
| **Token theft.** An attacker obtains a valid access token from a stolen browser session, a log, or a shared machine. | The token is short-lived: 15 minutes, after which it is rejected with `401 TOKEN_EXPIRED` and a refresh is needed. The refresh token is stored hashed and can be revoked, so the session can be cut off without waiting. Revoking the refresh token does not kill the access token immediately, which is the gap the revocation list closes. |
| **Replay of a captured request.** An attacker captures a payment request and sends it again. | The `Idempotency-Key` is the defence. A repeated key with the same fingerprint replays the stored outcome instead of charging again, and a repeated key with a different body is rejected with `409 IDEMPOTENCY_KEY_REUSED`. See [Idempotency](06-idempotency.md). |
| **Forged tokens.** An attacker crafts a token with an elevated role or another user's `sub`. | HS256 is signed with a secret the attacker does not have, so a forged token fails the signature check and is rejected with `401 UNAUTHENTICATED`. In production, RS256 plus a published JWKS removes the shared-secret risk and adds key rotation. |
| **The browser reaches an internal service.** An attacker targets `:3001` or `:3002` directly. | The internal services are not routable from the browser; only the aggregator is exposed. Even if they are reached, they still verify the Bearer token themselves, so a request without a valid token is rejected. Mutual TLS and the service-to-service network policy close this further in production. |
| **A leaked database password.** An attacker obtains the `DATABASE_URL` for one of the services. | Each service has its own credentials and its own database, so a leak reaches one domain only. Password hashes are bcrypt at cost 12, and refresh tokens are stored as SHA-256 digests, so a dump of `identity_db` yields no usable credentials. Least-privilege roles stop the holder of the payment service's password from reading `identity_db` at all. |

Two further notes:

- The identity service is the only component that ever sees a password, and it compares a
  bcrypt hash. No plaintext password is stored, logged or returned.
- The payment service is the only component that talks to the gateway. If the aggregator is
  compromised, the attacker can ask for charges but cannot mint tokens for other users, and every
  attempt is attributable through the transaction event trail.
