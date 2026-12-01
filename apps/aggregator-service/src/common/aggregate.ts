import { ServiceOutcome } from '@demo/contracts';

/**
 * What a handler returns before the envelope is put around it.
 *
 * The aggregator is the only service that wraps its responses, so the handler
 * says what the payload is, whether the answer is partial, and how each
 * internal service fared. The envelope interceptor adds the request id and
 * the duration.
 */
export class Aggregate<T> {
  constructor(
    readonly data: T,
    readonly partial: boolean = false,
    readonly services: Record<string, ServiceOutcome> = {},
  ) {}
}

/** The outcome recorded for an internal service that answered. */
export function serviceOk(): ServiceOutcome {
  return { ok: true };
}
