# ADR-0002: Synchronous HTTP over a message queue
- Status: Accepted
- Date: 2026-11-30
- Deciders: Backend lead and technical account manager

## Context

The payment path has one slow step in it. The payment service writes a
transaction, calls the payment gateway, and the gateway may take up to three
seconds before it answers, and may not answer at all. Everything else in the
demo is fast.

The obvious alternative to a synchronous call is a queue. The payment service
would publish a charge request and return; a worker would consume it, call the
gateway and write the outcome. That decouples the two halves of the system and
absorbs a slow gateway without holding a request open.

The demo exists to be run, explained and reasoned about. A queue brings a
broker, a worker process, a consumer group, retry and dead-letter policies,
and an operational model where the answer to "did my payment work?" is not in
the response to a request. It also changes the shape of the client: the
browser would need polling or a push channel to learn the outcome, and the
demonstration of "I clicked pay and I can see the result" becomes "I clicked
pay and I will find out in a moment".

There is also a specific concern about payments and queues: with a queue, the
exactly-once illusion depends on the idempotency logic and the consumer being
correct together, which is harder to argue for in a design review than a
synchronous call that either returns a charge or returns an error.

The event trail in `payment_db.transaction_events` already exists in this
design, and it is worth being clear that it is not a queue. It is an
append-only record of state changes, written in the same transaction as the
change. Reading it is a query, not a subscription.

## Decision

Use synchronous JSON over HTTP for the demo. No message broker, no worker
processes, no queue.

- The browser calls the aggregator and waits for a response. The aggregator
  calls identity and payment and waits. The payment service calls the gateway
  and waits.
- Each call has an explicit timeout: 10 seconds browser to aggregator, 3
  seconds aggregator to identity, 5 seconds aggregator to payment, 3 seconds
  for a single gateway call.
- The gateway call is retried in process, at most twice, with exponential
  backoff of 250 ms and 750 ms.
- A circuit breaker sits in front of the gateway call. It opens after 3
  consecutive failures and closes again after 30 seconds.
- The append-only event trail is written directly to `payment_db`, in the same
  transaction as the state change it describes.

Two places would earn a queue first, and the design keeps them in mind:

1. **The gateway call.** A gateway call that times out leaves the payment
   service in the awkward position of not knowing whether the card was
   charged. In production this is where a durable queue and reconciliation
   belong: the charge intent is recorded, the work is handed to a worker, and
   the outcome is reconciled with the gateway.
2. **The event trail.** If downstream consumers need to react to transactions -
   statements, notifications, a ledger - the append-only trail should publish
   to a broker rather than being polled.

Neither is needed to demonstrate the design decisions in this repository, and
both would add a component that has to be explained, run and kept running.

## Consequences

### Positive

- The stack is small and starts with one `docker compose up`. There is no
  broker to install, configure or troubleshoot, and no consumer lag to
  explain.
- The request path is easy to follow. One request id is generated at the
  aggregator and appears in every log line and in every error body across the
  three services, so a single call can be traced end to end.
- Failures are synchronous and explainable. A timeout produces
  `504 UPSTREAM_TIMEOUT` in the response the user is looking at. There is no
  intermediate state where the system has accepted work but not reported it.
- The response is the truth about the payment. The browser can render
  `SUCCEEDED` or `FAILED` from the response, and the same call that produced
  it also recorded it.
- The demo can be interrupted and resumed at any point without leaving
  half-finished work in a broker.

### Negative / trade-offs

- The request thread is held while the gateway is slow. A request that waits
  three seconds for the gateway occupies a connection for three seconds, and
  a gateway that hangs occupies them until the timeout fires.
- The service is coupled to the gateway's latency. The user waits, and the
  timeout budget is the sum of every hop.
- Load on the gateway is load on the request path. There is no buffer
  between the two, so a slow gateway degrades the whole API rather than just
  the payment route.
- There is no natural place for work that does not need an immediate answer.
  Anything asynchronous has to be built later, alongside the synchronous path
  rather than instead of it.
- Retries are the caller's job. If the browser times out before the aggregator
  does, the aggregator may still be finishing the charge, and only the
  idempotency key (see [ADR-0004](0004-client-supplied-idempotency-key.md))
  keeps that from becoming a double charge.

## Alternatives considered

| Alternative | Why it was rejected |
|---|---|
| A queue with workers for the payment flow. | It adds a broker, a consumer and a dead-letter policy to a demo whose point is the service boundaries. It also moves the answer out of the HTTP response, which forces polling or push into the web app and makes the "press pay, see the result" moment much harder to demonstrate. |
| Asynchronous callbacks to the browser, for example server-sent events or webhooks to the client. | The browser cannot receive a server-push callback without holding a long-lived connection, which is its own piece of infrastructure. For a demo with one request in flight at a time, polling a synchronous endpoint is simpler and more reliable. |
| A durable job queue for the gateway call only, keeping everything else synchronous. | This is the right production shape for the gateway call and it was kept as a deliberate next step rather than a rejection. It was not built in the demo because it introduces the broker, the worker and the reconciliation logic - roughly the same amount of new machinery as the full queue option - without adding anything the demo can show. |
| gRPC or another binary RPC between the services. | The benefit is latency and typed contracts, and the cost is a second transport, code generation and a proxy story for the demo. HTTP with JSON and a shared contracts package is enough to show the boundaries, and it keeps the request traceable with tools the client can already use. |
