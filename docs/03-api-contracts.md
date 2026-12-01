# 03 — API Contracts

The full REST reference for the Primerica demo platform. Three NestJS services sit behind these
contracts: the **aggregator** (`:3000`, the only public-facing service), the **identity** service
(`:3001`, internal) and the **payment** service (`:3002`, internal). A mocked Stripe-shaped gateway
runs on `:3003`.

Related documents: [Data model](04-data-model.md) · [Security](05-security.md) ·
[Idempotency](06-idempotency.md)

---

## 1. Service map

| Service | Port | Reachable from | Base path | Purpose |
|---|---|---|---|---|
| `web` | `:5173` | browser | – | React + Vite + TypeScript client |
| `aggregator-service` | `:3000` | browser, internal services | `/api/v1` | Public API, fan-out, RBAC, orchestration |
| `identity-service` | `:3001` | aggregator only | `/internal/v1` | Users, sign-in, token issue/verify |
| `payment-service` | `:3002` | aggregator only | `/internal/v1` | Charges, transaction history, event trail |
| `mock-gateway` | `:3003` | payment service only | `/v1` | Test double for the Stripe API |

Data stores: PostgreSQL 16 on `:5432`, one container, two databases — `identity_db` (owned by the
identity service) and `payment_db` (owned by the payment service). The aggregator stores nothing.

---

## 2. Conventions

| Concern | Rule |
|---|---|
| JSON casing | `camelCase` in every JSON body and header value. |
| SQL casing | `snake_case` for every column and table name. |
| Dates and times | ISO-8601 in UTC, e.g. `2026-11-30T09:41:00.000Z`. |
| Amounts | Integer minor units. `amountCents: 2599` means 25.99 in the stated currency. No floating point. |
| Currency | ISO-4217 alphabetic code, exactly three uppercase letters (`USD`, `EUR`, `GBP`). |
| Card data | Never a PAN. The client sends an opaque `cardToken` produced by a gateway tokeniser. |
| Null vs missing | `null` means "known to be absent". Optional fields may be omitted entirely. |
| Empty lists | `[]`, never `null`. |
| Identifiers | UUIDv4 strings for `id`, `userId`, `transactionId`, `requestId`. |
| `Idempotency-Key` | UUIDv4 string, maximum 128 characters. |
| Pagination | Opaque cursor. `GET /payments` takes `limit` and `cursor` and returns `nextCursor`. |
| Cursor semantics | `nextCursor: null` means the last page was reached. Cursors are opaque and are not to be constructed by clients. |
| `limit` | Optional integer, default 20, maximum 100. A non-positive or over-maximum value is a `400 VALIDATION_FAILED`. |
| Traceability | Every response carries a `requestId` (UUID). The same value appears in `meta.requestId` on success and in `requestId` on error, and is logged by every service. |
| Authentication | `Authorization: Bearer <accessToken>` on every protected route. See [Security](05-security.md). |
| Content type | `Content-Type: application/json` on every request with a body. |

---

## 3. Response envelopes

### 3.1 Aggregate envelope

Every successful response from the aggregator uses the aggregate envelope. The endpoint payload
lives under `data`. On the fan-out routes (`GET /me`, `GET /dashboard`) the `services` map records
what each internal service answered; on the other routes it records only the service that was
called.

> The internal services return plain payloads. The aggregator is the only service that wraps a
> response, so there is exactly one response shape to handle on the client.
>
> Every public route uses it, including the sign-in routes. `POST /api/v1/auth/logout` is the
> exception: it answers `204 No Content`, so there is no body to wrap.

```json
{
  "data": {},
  "meta": { "requestId": "uuid", "durationMs": 42 },
  "partial": false,
  "services": { "identity": { "ok": true }, "payment": { "ok": true } }
}
```

| Field | Type | Meaning |
|---|---|---|
| `data` | object | The endpoint payload. See the per-endpoint tables. |
| `meta.requestId` | uuid | Correlation id, echoed in error bodies as `requestId`. |
| `meta.durationMs` | integer | Milliseconds spent handling the request in the aggregator. |
| `partial` | boolean | `true` when a read-only fan-out failed but the request is still answered. |
| `services` | object | Per-service outcome map. Keys are the services consulted. |

`services` entries:

| Shape | Meaning |
|---|---|
| `{"ok": true}` | The service answered in time. |
| `{"ok": false, "error": {"code": "...", "message": "..."}}` | The service failed or timed out. The failed service contributes no data. |

`partial: true` applies only to read-only fan-outs. When `partial` is `true`, the service that
failed reports `{"ok": false, "error": {...}}` and the service that succeeded still returns its
data. A write path never returns `partial: true`: a failed write is an error response.

### 3.2 Error envelope

```json
{
  "error": { "code": "PAYMENT_DECLINED", "message": "human sentence", "details": {} },
  "requestId": "uuid"
}
```

| Field | Type | Meaning |
|---|---|---|
| `error.code` | string | Stable machine-readable code. See the table below. |
| `error.message` | string | Human-readable sentence. Safe to show in the UI. |
| `error.details` | object | Optional structured context. Empty object when there is nothing to add. |
| `requestId` | uuid | Same value as `meta.requestId` on success. Quote it in bug reports. |

### 3.3 Status code to error code

| Status | Error code | Meaning |
|---|---|---|
| 400 | `VALIDATION_FAILED` | The body, query or header failed validation. |
| 401 | `UNAUTHENTICATED` | The token is missing, malformed, has a bad signature, or is otherwise unverifiable. |
| 401 | `TOKEN_EXPIRED` | The token was valid but `exp` has passed. |
| 403 | `FORBIDDEN` | The caller is authenticated but not permitted to perform this action. |
| 404 | `NOT_FOUND` | The addressed resource does not exist, or is not visible to the caller. |
| 402 | `PAYMENT_DECLINED` | The gateway declined the charge. |
| 409 | `IDEMPOTENCY_KEY_REUSED` | The `Idempotency-Key` was already used for a different request body. |
| 429 | `RATE_LIMITED` | The caller exceeded the rate limit for this route. |
| 500 | `INTERNAL_ERROR` | An unhandled failure inside the service that answered. |
| 502 | `UPSTREAM_ERROR` | A downstream service or the gateway returned an unusable answer. |
| 504 | `UPSTREAM_TIMEOUT` | A downstream service or the gateway did not answer in time. |

`429 RATE_LIMITED` is part of the published contract. In this demo it is returned only where rate
limiting is switched on; see the hardening checklist in [Security](05-security.md).

---

## 4. Public API — aggregator `:3000`, prefix `/api/v1`

Every route below is called by the browser with `Authorization: Bearer <accessToken>` where
marked. The aggregator forwards **the same** Bearer token to the identity and payment services on
their internal routes; each service verifies the signature and expiry locally.

### 4.1 `POST /api/v1/auth/login`

Signs a customer in. This is the only route that does not require an existing token.

| | |
|---|---|
| Method and path | `POST /api/v1/auth/login` |
| Called by | browser |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Content-Type` | yes | `application/json` |

Request body:

| Field | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `email` | string | yes | Valid email, at most 254 characters, lower-cased on lookup | `"dana@example.com"` |
| `password` | string | yes | 1 to 128 characters | `"Password123!"` |

Response `200` body (aggregate envelope, `data` shown below):

| Field | Type | Meaning |
|---|---|---|
| `accessToken` | string | JWT signed with HS256. TTL 15 minutes. |
| `refreshToken` | string | Opaque token. The server keeps only its SHA-256 hash. TTL 7 days. |
| `expiresIn` | integer | Access-token lifetime in seconds. `900`. |
| `user` | object | The signed-in user. |

`user` object:

| Field | Type | Meaning |
|---|---|---|
| `id` | uuid | User id. Equal to the `sub` claim of the access token. |
| `email` | string | Login email. |
| `name` | string | Display name. |
| `role` | string | `customer`, `agent` or `admin`. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | Signed in. Tokens issued. |
| 400 | Body failed validation (missing `email` or `password`, malformed email). |
| 401 | Email or password is wrong. The message does not say which. |
| 403 | The account exists but its status is `suspended`. |

```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"dana@example.com","password":"Password123!"}'
```

### 4.2 `POST /api/v1/auth/refresh`

Exchanges a refresh token for a new access token. The refresh token is rotated: the old one is
revoked and a new one is returned.

| | |
|---|---|
| Method and path | `POST /api/v1/auth/refresh` |
| Called by | browser |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Content-Type` | yes | `application/json` |

Request body:

| Field | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `refreshToken` | string | yes | The refresh token issued at login or by a previous refresh | `"9f2c...` |

Response `200` body (aggregate envelope, `data` shown below):

| Field | Type | Meaning |
|---|---|---|
| `accessToken` | string | New JWT. TTL 15 minutes. |
| `refreshToken` | string | New refresh token. The previous one is revoked. |
| `expiresIn` | integer | Access-token lifetime in seconds. `900`. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | New tokens issued. |
| 400 | `refreshToken` missing or empty. |
| 401 | The refresh token is unknown, expired, revoked, or does not match its stored hash. |

```bash
curl -X POST http://localhost:3000/api/v1/auth/refresh \
  -H 'Content-Type: application/json' \
  -d '{"refreshToken":"<refreshToken>"}'
```

### 4.3 `POST /api/v1/auth/logout`

Revokes a refresh token. The access token stays valid until it expires.

| | |
|---|---|
| Method and path | `POST /api/v1/auth/logout` |
| Called by | browser |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Content-Type` | yes | `application/json` |

Request body:

| Field | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `refreshToken` | string | yes | The refresh token to revoke | `"9f2c..."` |

Response: `204 No Content`. No body.

Status codes:

| Status | Meaning |
|---|---|
| 204 | The token is revoked. Idempotent — logging out twice is not an error. |
| 400 | `refreshToken` missing or empty. |
| 401 | The refresh token is unknown, expired, or already revoked. |

```bash
curl -X POST http://localhost:3000/api/v1/auth/logout \
  -H 'Content-Type: application/json' \
  -d '{"refreshToken":"<refreshToken>"}' -i
```

### 4.4 `GET /api/v1/me`

Returns the signed-in user and a payment summary. Fans out to the identity service and the payment
service, so it uses the aggregate envelope.

| | |
|---|---|
| Method and path | `GET /api/v1/me` |
| Called by | browser |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Authorization` | yes | `Bearer <accessToken>` |

Request body: none.

Response `200` body (aggregate envelope, `data` shown below):

| Field | Type | Meaning |
|---|---|---|
| `user` | object | The caller's own user record. Same shape as the `user` object on login. |
| `summary` | object | Counters over the caller's transactions. |

`summary` object:

| Field | Type | Meaning |
|---|---|---|
| `totalTransactions` | integer | Number of transactions recorded for the caller. |
| `succeededCount` | integer | How many of those are `SUCCEEDED`. |
| `failedCount` | integer | How many of those are `FAILED`. |
| `lastTransactionAt` | string or null | ISO-8601 timestamp of the caller's most recent transaction, `null` if there is none. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | The caller and summary are returned. `partial` may be `true` if the payment summary could not be fetched. |
| 401 | Missing, malformed or unverifiable token, or the token has expired. |

```bash
curl http://localhost:3000/api/v1/me \
  -H 'Authorization: Bearer <accessToken>'
```

### 4.5 `GET /api/v1/dashboard`

Returns the signed-in user and the caller's most recent transactions. Fans out to the identity
service and the payment service, so it uses the aggregate envelope.

| | |
|---|---|
| Method and path | `GET /api/v1/dashboard` |
| Called by | browser |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Authorization` | yes | `Bearer <accessToken>` |

Request body: none.

Response `200` body (aggregate envelope, `data` shown below):

| Field | Type | Meaning |
|---|---|---|
| `user` | object | The caller's own user record. |
| `recentTransactions` | array | The caller's most recent transactions, newest first. Each item is a transaction object. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | The caller and recent transactions are returned. `partial` may be `true` if the transaction list could not be fetched. |
| 401 | Missing, malformed or unverifiable token, or the token has expired. |

```bash
curl http://localhost:3000/api/v1/dashboard \
  -H 'Authorization: Bearer <accessToken>'
```

### 4.6 `POST /api/v1/payments`

Charges the card. This is the only write route, and the only route that takes an
`Idempotency-Key`.

| | |
|---|---|
| Method and path | `POST /api/v1/payments` |
| Called by | browser |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Content-Type` | yes | `application/json` |
| `Authorization` | yes | `Bearer <accessToken>` |
| `Idempotency-Key` | yes | UUIDv4, maximum 128 characters. Generated by the client and reused on a manual retry. |

Request body:

| Field | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `amountCents` | integer | yes | Greater than 0. Integer minor units. | `2599` |
| `currency` | string | yes | Exactly three uppercase letters, ISO-4217. | `"USD"` |
| `cardToken` | string | yes | Opaque token from the gateway tokeniser. A raw card number is rejected. | `"tok_visa_4242"` |
| `description` | string | no | Free text, at most 280 characters. | `"Monthly premium"` |

The charged account is the subject of the Bearer token (`sub`). The route takes no target user
field, so the charge is always attributed to the caller. See the RBAC matrix in
[Security](05-security.md).

Response `200` body (aggregate envelope, `data` shown below):

| Field | Type | Meaning |
|---|---|---|
| `transaction` | object | The stored transaction. See the transaction object below. |
| `replayed` | boolean | `false` for a fresh charge, `true` when an existing outcome was replayed for a repeated `Idempotency-Key`. |

`200` is returned for a fresh charge and for a replay; `replayed` carries the distinction. A decline
is a `402` and uses the error envelope instead of this body.

Transaction object:

| Field | Type | Meaning |
|---|---|---|
| `id` | uuid | Transaction id. |
| `userId` | uuid | The account charged. |
| `amountCents` | integer | Amount in minor units. |
| `currency` | string | ISO-4217 code. |
| `status` | string | `PENDING`, `SUCCEEDED` or `FAILED`. |
| `cardBrand` | string or null | Card brand, e.g. `visa`. |
| `cardLast4` | string or null | Last four digits. The PAN is never stored. |
| `description` | string or null | Echoed from the `payment_started` event payload. |
| `gateway` | string | `mock-stripe` in the demo, `stripe` in production. |
| `gatewayRef` | string or null | The gateway's intent id. |
| `failureCode` | string or null | e.g. `card_declined`. Set only on `FAILED`. |
| `failureMessage` | string or null | Human-readable decline reason. Set only on `FAILED`. |
| `createdAt` | string | ISO-8601 UTC. |
| `updatedAt` | string | ISO-8601 UTC. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | The charge succeeded, or an existing outcome was replayed. Check `transaction.status` and `replayed`. |
| 400 | Body failed validation. `amountCents` not a positive integer, `currency` not a three-letter ISO-4217 code, `cardToken` missing or malformed, `description` too long. |
| 401 | Missing, malformed or unverifiable token, or the token has expired. |
| 403 | The caller's role is not permitted to perform this charge. |
| 402 | The gateway declined the charge. The transaction is stored as `FAILED`. `error.details` carries `failureCode`. A stored failure replayed under the same key is not re-raised as a 402 — it returns `200` with `replayed: true` and the stored `FAILED` transaction. |
| 409 | The `Idempotency-Key` was already used with a different request body. |
| 500 | The payment service failed to store the transaction. |
| 502 | The gateway returned an unusable answer. |
| 504 | The payment service did not answer within 5 seconds. |

```bash
curl -X POST http://localhost:3000/api/v1/payments \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <accessToken>' \
  -H 'Idempotency-Key: 3f1c7d6e-2b48-4a91-9c0e-1a2b3c4d5e6f' \
  -d '{"amountCents":2599,"currency":"USD","cardToken":"tok_visa_4242","description":"Monthly premium"}'
```

### 4.7 `GET /api/v1/payments`

Lists transactions. Cursor-paginated, newest first.

| | |
|---|---|
| Method and path | `GET /api/v1/payments?limit&cursor` |
| Called by | browser |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Authorization` | yes | `Bearer <accessToken>` |

Query parameters:

| Name | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `limit` | integer | no | 1 to 100. Default 20. | `20` |
| `cursor` | string | no | Opaque cursor taken from a previous `nextCursor`. | `"eyJjcmVhdGVkQXQiOiIyMDI2...` |
| `userId` | uuid | no | Agents and administrators only. Selects another account's transactions. Not permitted for `customer`. | `"6b1e...` |

Response `200` body (aggregate envelope, `data` shown below):

| Field | Type | Meaning |
|---|---|---|
| `items` | array | Transaction objects, newest first. |
| `nextCursor` | string or null | Cursor for the next page. `null` on the last page. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | A page of transactions is returned. `items` may be empty. |
| 400 | `limit` or `cursor` is malformed. |
| 401 | Missing, malformed or unverifiable token, or the token has expired. |
| 403 | The caller is a `customer` and passed `userId`. |

```bash
curl 'http://localhost:3000/api/v1/payments?limit=20' \
  -H 'Authorization: Bearer <accessToken>'
```

### 4.8 `GET /api/v1/payments/:id`

Returns one transaction and its event trail.

| | |
|---|---|
| Method and path | `GET /api/v1/payments/:id` |
| Called by | browser |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Authorization` | yes | `Bearer <accessToken>` |

Path parameters:

| Name | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `id` | uuid | yes | The transaction id. | `"0c9f1f6e-...` |

Response `200` body (aggregate envelope, `data` shown below):

| Field | Type | Meaning |
|---|---|---|
| `transaction` | object | The transaction object. |
| `events` | array | The event trail, oldest first. Each item is an event object. |

Event object:

| Field | Type | Meaning |
|---|---|---|
| `id` | uuid | Event id. |
| `transactionId` | uuid | The transaction the event belongs to. |
| `type` | string | `payment_started`, `payment_succeeded`, `payment_failed` or `payment_replayed`. |
| `payload` | object | Event-specific detail. Never null. |
| `createdAt` | string | ISO-8601 UTC. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | The transaction and its events are returned. |
| 401 | Missing, malformed or unverifiable token, or the token has expired. |
| 403 | The transaction belongs to another account and the caller is a `customer`. |
| 404 | No transaction with that id exists. |

```bash
curl http://localhost:3000/api/v1/payments/0c9f1f6e-8a2b-4c3d-9e1f-2a3b4c5d6e7f \
  -H 'Authorization: Bearer <accessToken>'
```

---

## 5. Internal API — identity service `:3001`, prefix `/internal/v1`

These routes are on the internal network. The browser cannot reach them. The aggregator is the only
caller. The aggregator forwards the customer's own Bearer token, so the identity service verifies
the caller's identity locally rather than trusting the aggregator.

### 5.1 `POST /internal/v1/auth/token`

Exchanges email and password for tokens. Used by the aggregator's `/auth/login`.

| | |
|---|---|
| Method and path | `POST /internal/v1/auth/token` |
| Called by | aggregator only |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Content-Type` | yes | `application/json` |

Request body:

| Field | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `email` | string | yes | Valid email | `"dana@example.com"` |
| `password` | string | yes | 1 to 128 characters | `"Password123!"` |

Response `200` body:

| Field | Type | Meaning |
|---|---|---|
| `accessToken` | string | JWT signed with HS256. |
| `refreshToken` | string | Opaque refresh token. |
| `expiresIn` | integer | Access-token lifetime in seconds. `900`. |
| `user` | object | `{id, email, name, role}`. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | Tokens issued. |
| 400 | Body failed validation. |
| 401 | Email or password is wrong. |
| 403 | The account exists but its status is `suspended`. |

### 5.2 `POST /internal/v1/auth/refresh`

Exchanges a refresh token for a new access token and rotates the refresh token.

| | |
|---|---|
| Method and path | `POST /internal/v1/auth/refresh` |
| Called by | aggregator only |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Content-Type` | yes | `application/json` |

Request body:

| Field | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `refreshToken` | string | yes | The refresh token to exchange | `"9f2c..."` |

Response `200` body:

| Field | Type | Meaning |
|---|---|---|
| `accessToken` | string | New JWT. TTL 15 minutes. |
| `refreshToken` | string | New refresh token. The previous one is revoked. |
| `expiresIn` | integer | Access-token lifetime in seconds. `900`. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | New tokens issued. |
| 400 | `refreshToken` missing or empty. |
| 401 | The refresh token is unknown, expired, revoked, or does not match its stored hash. |

### 5.3 `POST /internal/v1/auth/logout`

Revokes a refresh token.

| | |
|---|---|
| Method and path | `POST /internal/v1/auth/logout` |
| Called by | aggregator only |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Content-Type` | yes | `application/json` |

Request body:

| Field | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `refreshToken` | string | yes | The refresh token to revoke | `"9f2c..."` |

Response: `204 No Content`. No body.

Status codes:

| Status | Meaning |
|---|---|
| 204 | The token is revoked. Idempotent. |
| 400 | `refreshToken` missing or empty. |
| 401 | The refresh token is unknown, expired, or already revoked. |

### 5.4 `POST /internal/v1/auth/verify`

Verifies a Bearer token and returns the identity behind it. This is the route that lets the
aggregator resolve "who is this?" without a second service-to-service credential.

| | |
|---|---|
| Method and path | `POST /internal/v1/auth/verify` |
| Called by | aggregator only |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Authorization` | yes | `Bearer <accessToken>` |

Request body: none.

Response `200` body:

| Field | Type | Meaning |
|---|---|---|
| `userId` | uuid | The `sub` claim. |
| `email` | string | The `email` claim. |
| `name` | string | The `name` claim. |
| `role` | string | The `role` claim. One of `customer`, `agent`, `admin`. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | The token is valid and the subject exists. |
| 401 | The token is missing, malformed, has a bad signature, or has expired. |
| 404 | The token is valid but the subject no longer exists. |

```bash
curl -X POST http://localhost:3001/internal/v1/auth/verify \
  -H 'Authorization: Bearer <accessToken>'
```

### 5.5 `GET /internal/v1/users/:id`

Returns a user profile.

| | |
|---|---|
| Method and path | `GET /internal/v1/users/:id` |
| Called by | aggregator only |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Authorization` | yes | `Bearer <accessToken>` |

Path parameters:

| Name | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `id` | uuid | yes | The user id. | `"6b1e2a3c-..."` |

Response `200` body:

| Field | Type | Meaning |
|---|---|---|
| `id` | uuid | User id. |
| `email` | string | Login email. |
| `name` | string | Display name. |
| `role` | string | `customer`, `agent` or `admin`. |
| `status` | string | `active` or `suspended`. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | The profile is returned. |
| 401 | The token is missing, malformed, has a bad signature, or has expired. |
| 404 | No user with that id exists. |

---

## 6. Internal API — payment service `:3002`, prefix `/internal/v1`

The payment service verifies the caller's Bearer token itself and derives `userId` from the token.
It never accepts a `userId` on the write path from an unverified source.

### 6.1 `POST /internal/v1/payments`

Charges the card. Mirrors the public route and adds the same idempotency guarantee.

| | |
|---|---|
| Method and path | `POST /internal/v1/payments` |
| Called by | aggregator only |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Content-Type` | yes | `application/json` |
| `Authorization` | yes | `Bearer <accessToken>` — the customer's own token, forwarded by the aggregator. |
| `Idempotency-Key` | yes | UUIDv4, maximum 128 characters. The aggregator forwards the browser's key unchanged. |

Request body:

| Field | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `amountCents` | integer | yes | Greater than 0. | `2599` |
| `currency` | string | yes | Exactly three uppercase letters, ISO-4217. | `"USD"` |
| `cardToken` | string | yes | Opaque gateway token. | `"tok_visa_4242"` |
| `description` | string | no | At most 280 characters. | `"Monthly premium"` |

The charged account is derived from the verified token's `sub` claim. The payment service never
takes the owning user from an unverified request field.

Response `200` body: `{transaction, replayed}` — same objects as the public route.

Status codes:

| Status | Meaning |
|---|---|
| 200 | The charge succeeded, or an existing outcome was replayed. |
| 400 | Body failed validation. |
| 401 | The forwarded token is missing, malformed, unverifiable, or expired. |
| 402 | The gateway declined the charge. |
| 403 | The caller's role is not permitted to perform this charge. |
| 409 | The `Idempotency-Key` was already used with a different request body. |
| 500 | The transaction could not be stored. |
| 502 | The gateway returned an unusable answer. |
| 504 | The gateway did not answer within the retry budget. |

### 6.2 `GET /internal/v1/payments?userId&limit&cursor`

Lists transactions for one account.

| | |
|---|---|
| Method and path | `GET /internal/v1/payments?userId&limit&cursor` |
| Called by | aggregator only |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Authorization` | yes | `Bearer <accessToken>` |

Query parameters:

| Name | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `userId` | uuid | yes | The account whose transactions are listed. The aggregator fills it from the verified token, or from an administrator's request. | `"6b1e2a3c-..."` |
| `limit` | integer | no | 1 to 100. Default 20. | `20` |
| `cursor` | string | no | Opaque cursor. | `"eyJjcmVhdGVkQXQiOiIyMDI2...` |

Response `200` body: `{items, nextCursor}` — `items` holds transaction objects.

Status codes:

| Status | Meaning |
|---|---|
| 200 | A page of transactions is returned. `items` may be empty. |
| 400 | `limit` or `cursor` is malformed. |
| 401 | The forwarded token is missing, malformed, unverifiable, or expired. |

### 6.3 `GET /internal/v1/payments/:id`

Returns one transaction and its event trail.

| | |
|---|---|
| Method and path | `GET /internal/v1/payments/:id` |
| Called by | aggregator only |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Authorization` | yes | `Bearer <accessToken>` |

Response `200` body: `{transaction, events}`.

Status codes:

| Status | Meaning |
|---|---|
| 200 | The transaction and its events are returned. |
| 401 | The forwarded token is missing, malformed, unverifiable, or expired. |
| 403 | The transaction belongs to another account and the caller is a `customer`. |
| 404 | No transaction with that id exists. |

---

## 7. Mock gateway `:3003`, prefix `/v1`

A test double with a Stripe-shaped surface. Only the payment service calls it. The payment service
reaches it through the `PaymentGateway` interface, which has two implementations:
`MockStripeGateway` (demo, talks to `:3003`) and `StripeGateway` (real, selected by
`GATEWAY_MODE=stripe`).

### 7.1 `POST /v1/payment_intents`

Creates a payment intent and charges the test card.

| | |
|---|---|
| Method and path | `POST /v1/payment_intents` |
| Called by | payment service only |

Headers:

| Header | Required | Notes |
|---|---|---|
| `Content-Type` | yes | `application/json` |
| `Idempotency-Key` | yes | The payment service forwards its own key. |

Request body:

| Field | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `amount` | integer | yes | Greater than 0, minor units. | `2599` |
| `currency` | string | yes | Exactly three uppercase letters, ISO-4217. | `"USD"` |
| `cardNumber` | string | yes | A test card number. Only this double ever sees a card number. | `"4242424242424242"` |

Response `200` body:

| Field | Type | Meaning |
|---|---|---|
| `id` | string | The intent id, e.g. `pi_mock_0001`. |
| `status` | string | `succeeded` or `failed`. |
| `amount` | integer | Amount charged, minor units. |
| `currency` | string | ISO-4217 code. |
| `last4` | string | Last four digits of the card. |
| `brand` | string | `visa`, `mastercard`, `amex`. |
| `failureCode` | string | Present only when `status` is `failed`, e.g. `card_declined`. |

Status codes:

| Status | Meaning |
|---|---|
| 200 | The intent was created. Check `status` and `failureCode`. A decline is still a `200` in this double; the outcome is carried in the body. |
| 400 | Invalid amount, currency or card number, or the `Idempotency-Key` was reused with a different body. |

### 7.2 `GET /v1/payment_intents/:id`

Returns a previously created intent in the same shape.

| | |
|---|---|
| Method and path | `GET /v1/payment_intents/:id` |
| Called by | payment service only |

Path parameters:

| Name | Type | Required | Constraints | Example |
|---|---|---|---|---|
| `id` | string | yes | The intent id. | `"pi_mock_0001"` |

Response `200` body: the same fields as the create response — `id`, `status`, `amount`,
`currency`, `last4`, `brand`, and `failureCode` when the intent failed.

Status codes:

| Status | Meaning |
|---|---|
| 200 | The intent is returned. |
| 404 | No such intent. |

Test cards:

| Card number | Outcome |
|---|---|
| `4242424242424242` | Succeeds. |
| `4000000000000002` | Declines. `failureCode` is `card_declined`. |
| `4000000000000069` | Expired card. `failureCode` is `expired_card`. |

---

## 8. Versioning

| Surface | Prefix | Changes |
|---|---|---|
| Public API | `/api/v1` | Broken changes require a new prefix, `/api/v2`. |
| Internal API | `/internal/v1` | Broken changes require a new prefix, `/internal/v2`. |

The two prefixes move together. The aggregator, the identity service and the payment service are
released as one set, so an internal route may be renamed in the same release that changes the
public route that calls it. A client only ever sees `/api/v1`.

Additive changes — a new optional field, a new endpoint, a new error `details` key — do not need a
version bump. A client must ignore unknown fields, and unknown fields never change the meaning of
known ones.

---

## 9. Timeouts and failure mapping

| Hop | Timeout | On failure |
|---|---|---|
| Browser to aggregator | 10s | The browser shows a network error. |
| Aggregator to identity service | 3s | `401 UNAUTHENTICATED`. The auth gate failed, so no charge is attempted. |
| Aggregator to payment service, write path | 5s | `504 UPSTREAM_TIMEOUT`. |
| Aggregator to payment service, read fan-out | 5s | `200` with `partial: true` and the payment service marked as failed. |
| Payment service to gateway | 3s per attempt, up to 2 retries | `502 UPSTREAM_ERROR` after the circuit breaker opens. |

The 5-second aggregator-to-payment deadline is the binding outer bound. The payment service
sizes its gateway budget to fit inside it, so when the gateway is slow the aggregator's deadline
is reached first and the browser sees `504 UPSTREAM_TIMEOUT`. The payment service then records
the attempt as failed. The per-attempt and retry values above describe what the payment service
does on its own when it is called directly or when the deadline is generous.

The difference between the last two rows is the read/write split. A write cannot degrade
gracefully: a charge that did not happen must be reported as a failure, so it is a `504`. A
read-only fan-out can: `/me` and `/dashboard` answer with `partial: true`, the failed service is
named in `services`, and the data that did arrive is still returned.

Retries and the circuit breaker are described in [Security](05-security.md) and
[Idempotency](06-idempotency.md).
