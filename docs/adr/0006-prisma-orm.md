# ADR-0006: Prisma for the database layer
- Status: Accepted
- Date: 2026-11-30
- Deciders: project owner

## Context

Two services need a database: the identity service owns `identity_db` and the
payment service owns `payment_db`. Both have to write the same kind of code —
read a row, write a row, run a migration — and both have to be readable by
someone who did not write them.

The two candidates were TypeORM and Prisma. Both are mature and both work with
PostgreSQL. The choice was made on three things that matter for this
repository specifically:

1. **The schema is the contract.** The payment service's whole safety story
   rests on one constraint, `UNIQUE (user_id, idempotency_key)`, and the
   identity service's on `UNIQUE (email)` and a case-insensitive `citext`
   column. Those need to be visible in one place, checked into the repository,
   next to the code that depends on them.
2. **Two schemas, one repository.** Each service owns a different database, so
   each needs its own client. A generator that writes its client to a
   per-service folder makes that automatic; a shared client is a trap.
3. **The client is type-safe.** The service code should not be able to read a
   column that does not exist.

## Decision

Both services use **Prisma**. Each keeps its own `schema.prisma` and
generates its own client into its own `src/generated/client` folder, so the
two schemas never overwrite one another. The generated client is checked in
the build output rather than committed.

The layers above it are the same in both services: a **controller** for HTTP, a
**service** for the business rules, and a **repository** for all database
work. The repository is the only layer that knows how rows are stored.

Two things Prisma cannot express are written by hand in the migration SQL:
the `CHECK` constraints on `role`, `status`, `amount_cents` and `event_type`,
and the `gen_random_uuid()` defaults. The service checks the same rules and
the database refuses anything that slips through.

## Consequences

### Positive

- The schema is written once and the client is generated from it, so a column
  cannot drift between the code and the database.
- Each service's client is generated separately, so the two schemas in this
  repository cannot overwrite one another.
- The generated client is fully typed, so the service code cannot read a
  column that does not exist.
- Migrations are plain SQL files under `prisma/migrations`, so a reviewer can
  read exactly what will run against the database.
- The repository layer keeps the service free of query details, so the
  business rules read as rules rather than as queries.

### Negative / trade-offs

- The generated client is a build artefact. It has to be generated before the
  service builds or tests, which adds a step to a fresh checkout.
- Prisma cannot express `CHECK` constraints, so a few lines of every migration
  are hand-written. This is a small, deliberate exception rather than an
  accident.
- The query engine is a native binary, so the service has to be built and run
  on a platform it supports.
- Writing a repository class around Prisma is more code than using the client
  directly. It is worth it here because the service layer is where the
  business rules live, and the repository keeps the two apart.

### Alternatives considered

- **TypeORM.** A decorator-based mapper, with entities as the source of truth
  and migrations generated from them. It works well and is a fair choice, but
  the schema lives in TypeScript rather than in a schema file, and two
  services with two databases mean two entity sets in one repository.
- **Knex with raw SQL.** The least abstraction and the most control. It also
  means hand-writing every query and every type by hand, which is more code
  than this repository wants to carry.
- **Prisma with a shared client.** Rejected: the two schemas would overwrite
  one another's generated client.
