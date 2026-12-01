# @demo/platform

The NestJS building blocks every service shares.

Anything that would otherwise be written twice lives here, once: the error
type, the error envelope filter, the request id, the access-token rules, the
bearer-token guard, the way configuration is read, and the way an application
is configured at start-up.

The reasoning is in [ADR-0007](../../docs/adr/0007-solid-dry-srp.md).

## What is in it

| Piece | What it does |
|---|---|
| `ApiException` | The error every service raises. Carries the HTTP status, the machine-readable code and the message, so the envelope cannot drift between services. |
| `ApiExceptionFilter` | Turns any thrown error into the documented error envelope: `{ "error": { "code", "message", "details" }, "requestId" }`. |
| `RequestIdMiddleware` | Gives every request an id, or keeps the one the caller supplied, so a call can be traced across the services. |
| `AccessTokenIssuer` | Signs an access token. Only the identity service uses it. |
| `AccessTokenVerifier` | Verifies one — signature, expiry and pinned algorithm. Every service that takes a Bearer token uses it. |
| `BearerTokenGuard` | The Nest guard that calls the verifier and puts the verified claims on the request. |
| `readRequired`, `readInt`, `readOneOf`, `readDuration` | How every service reads its configuration. A missing value stops the service starting; a duration can be written `15m` or `7d`. |
| `configureApp` | Registers the validation pipe and the error filter. One place, so every service validates and reports errors the same way. |

## The rule about dependencies

This package depends on `@demo/contracts` for the shared types. It does not
depend on any service, and no service depends on another service. A service
that needs something from here imports it from here.

`@demo/contracts` is separate on purpose: it is types only, with no runtime
dependencies, so the React web app can import it without pulling in NestJS.

## Adding to it

Something belongs here when more than one service would otherwise need it, and
when it is the same thing in each of them. Something that is only about one
service's business rules does not belong here — it belongs in that service,
next to the rules it serves.
