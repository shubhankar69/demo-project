# ADR-0007: SOLID, DRY and SRP across every microservice
- Status: Accepted
- Date: 2026-11-30
- Deciders: project owner

## Context

Two services were written side by side, and the cost showed immediately. Both
had their own copy of the error type, the error-envelope filter, the request-id
middleware, the bearer-token guard, the environment-reading helpers and the
start-up sequence. Any change to the error envelope had to be made twice, and
it was possible to make it twice differently.

Inside the services the same drift appeared. The identity service's
`AuthService` was signing in customers, rotating refresh tokens, looking
customers up and verifying tokens — four jobs behind one name. The payment
service's `PaymentsService` was making payments, reading history, paging and
formatting rows for the API. Both classes were the size where nobody could
tell what they were responsible for, and both grew a little with every change.

A third service was about to be built, and it would have had to make the same
choices again.

## Decision

Every microservice in this repository follows the same three principles, and
the structure that expresses them is the same in each one.

**SRP — one class, one job.** A class does one thing and has one reason to
change. The payment service's write path and read path are separate classes,
because making a payment and reading a history are different jobs. The
identity service's password checking, refresh-token lifecycle and
sign-in rules are separate classes.

**DRY — written once.** Anything that more than one service would need lives
in `@demo/platform`:

| Shared piece | What it is |
|---|---|
| `ApiException` | The error every service raises, with its status and code. |
| `ApiExceptionFilter` | Turns any error into the response envelope. |
| `RequestIdMiddleware` | Gives every request an id and carries it through. |
| `AccessTokenIssuer` | Signs an access token. Only the identity service uses it. |
| `AccessTokenVerifier` | Verifies one. Every service that takes a Bearer token uses it. |
| `BearerTokenGuard` | The guard that calls the verifier and puts the claims on the request. |
| `readRequired`, `readInt`, `readDuration`, `readOneOf` | How every service reads its configuration. |
| `configureApp` | The validation pipe and the error filter, wired the same way everywhere. |

The packages are split by what they may depend on. `@demo/contracts` is types
only, with no runtime dependencies, so the React app can import it. `@demo/platform`
is the NestJS building blocks, and only the services import it.

**SOLID — open to change.** The parts that change most often sit behind
interfaces. `PaymentGateway` has two implementations — the mock used by the
demo and the real Stripe one — and the service chooses between them with a
configuration value, not a code change. The business rules depend on the
repository, not on Prisma, so the storage layer can move without the rules
moving with it.

## Consequences

### Positive

- The error envelope, the request id and the token rules are defined once. A
  change to the error shape is a change in one file.
- Each class is small enough to name accurately, and its name says what it
  does. `PaymentCreationService` and `PaymentHistoryService` cannot be
  confused; the old `PaymentsService` could be.
- The services are laid out the same way, so someone reading the payment
  service already knows where to look in the identity service.
- The end-to-end tests configure the application through the same
  `configureApp` the service uses, so a test cannot pass on a configuration
  production does not run.
- A third service starts from the same packages rather than from a blank
  directory.

### Negative / trade-offs

- There is more indirection. A request now passes through a controller, a
  service and a repository before it reaches the database, and each layer is
  a file to open.
- Some of the shared classes are small. `PaymentCursor` is forty lines, and it
  exists because encoding a cursor and decoding it are one job that happens to
  be reusable.
- The interfaces cost something to define. `PaymentGateway` exists so the
  service does not know which gateway it is talking to; that is worth it here
  because there really are two.
- `@demo/platform` couples the services together. A change to the error
  envelope changes all of them — which is the point, but it does mean a
  coordinated release.

### Alternatives considered

- **Leave the duplication in place.** Rejected: the error envelope and the
  token rules are the parts most likely to change, and they were the parts
  most likely to change in different ways in two places.
- **A shared service on the network instead of a shared package.** Rejected:
  it adds a network hop and a new failure mode to every request, to avoid
  duplicating a few hundred lines.
- **Copy the shared code into each service instead of importing it.** This is
  what the code did before, and it is duplication with extra steps — the copies
  would drift.
- **A single service instead of three.** Rejected for reasons that have
  nothing to do with this decision: see [ADR-0001](0001-aggregator-pattern.md).
