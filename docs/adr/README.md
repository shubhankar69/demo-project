# Architecture decision records

The ADRs in this folder record the decisions that shape this repository: the
ones that were taken, the ones that were rejected, and what each one costs.
They are written so a reader who was not in the discussion can understand not
only what was decided, but why, and what the trade-off was.

## What an ADR is here

An architecture decision record is a short immutable document, one per
decision. It captures the context that made the decision necessary, the
decision itself, the consequences that follow from it, and the alternatives
that were considered and set aside.

In this repository an ADR is:

- **Written once and kept.** A record is not rewritten when the thinking
  changes. A decision that turns out to be wrong is superseded by a new
  record that links back to the old one, and the old one has its status
  changed to `Superseded`.
- **Short.** A decision, a page at most. If a decision needs a document to
  explain it, the explanation belongs in `docs/`, and the ADR points at it.
- **About decisions, not tasks.** An ADR answers "which way did we go and
  why". It does not hold a design, an API listing or a plan.

## Format

Every record in this folder uses the same structure:

```
# ADR-NNNN: Title
- Status: Accepted | Superseded | Proposed
- Date: YYYY-MM-DD
- Deciders: <role or name>

## Context
## Decision
## Consequences
### Positive
### Negative / trade-offs
### Alternatives considered
```

| Section | What goes in it |
|---|---|
| `Context` | The forces at play. The problem that had to be solved, the constraints, and what made the decision non-obvious. |
| `Decision` | What was decided, stated as a rule that could be applied without re-reading the context. |
| `Consequences` | What follows from the decision, split into what it buys and what it costs. |
| `Alternatives considered` | The options that were rejected, and the specific reason each one was rejected. |

## Status values

| Status | Meaning |
|---|---|
| `Accepted` | The decision is in force. The code follows it. |
| `Proposed` | The decision is written up and under discussion. It is not binding yet. |
| `Superseded` | The decision was in force and has been replaced by a later record. The record is kept for the history, and names the record that replaced it. |

## Index

| Number | Title | Status | Date |
|---|---|---|---|
| [ADR-0001](0001-aggregator-pattern.md) | Aggregator pattern | Accepted | 2026-11-30 |
| [ADR-0002](0002-synchronous-http-over-async.md) | Synchronous HTTP over a message queue | Accepted | 2026-11-30 |
| [ADR-0003](0003-stateless-aggregator.md) | Stateless aggregator | Accepted | 2026-11-30 |
| [ADR-0004](0004-client-supplied-idempotency-key.md) | Client-supplied idempotency key | Accepted | 2026-11-30 |
| [ADR-0005](0005-single-jwt-service-auth.md) | Single JWT for service-to-service calls | Accepted | 2026-11-30 |
| [ADR-0006](0006-prisma-orm.md) | Prisma for the database layer | Accepted | 2026-11-30 |
| [ADR-0007](0007-solid-dry-srp.md) | SOLID, DRY and SRP across every microservice | Accepted | 2026-11-30 |
| [ADR-0008](0008-retry-backoff-circuit-breaker.md) | Retry with exponential backoff, and a circuit breaker, on every outbound call | Accepted | 2026-12-01 |

## How to add a record

1. Take the next unused number. Numbers are never reused.
2. Copy the structure above. Keep the field names identical, so the folder
   can be read in one pass.
3. Set the status to `Proposed` and write it up.
4. Discuss it, then set the status to `Accepted` and set the date to the day
   the decision was made.
5. Add a row to the index table above.

## Related documents

| Document | Covers |
|---|---|
| [Overview](../00-overview.md) | Scope, actors, glossary and the tech stack. |
| [Local development](../08-local-development.md) | Running the stack on a laptop. |
| [Project plan](../10-project-plan.md) | Phases, milestones, risks and the production gaps. |
