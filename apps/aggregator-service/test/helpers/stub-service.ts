import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';

/** One request the stub received. */
export interface StubCall {
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string | undefined>;
  body: unknown;
}

/** The answer a stub gives for one route. */
export interface StubRoute {
  status?: number;
  body?: unknown;
  /** How long the stub waits before answering. */
  delayMs?: number;
}

/**
 * The answer for a route.
 *
 * A list of answers is given in order, and the last one repeats once the
 * list is used up. That is how a flaky service is stood in for.
 */
export type StubRouteAnswer = StubRoute | StubRoute[];

/**
 * A stand-in for one internal service.
 *
 * The aggregator's subject is the wire contract between it and the internal
 * services: what it sends, what it forwards, how it merges what comes back
 * and what it does when a service is down or slow. Those are observed at the
 * HTTP boundary, so a real server on a real socket is what the test needs —
 * not a mocked repository, which would only prove that the mock behaves as
 * written.
 */
export class StubService {
  readonly calls: StubCall[] = [];

  private readonly routes = new Map<string, StubRouteAnswer>();
  private readonly used = new Map<string, number>();
  private readonly server: Server;
  private url?: string;

  /**
   * @param log an array shared with another stub, so the order of the calls
   * across the two services can be asserted on.
   */
  constructor(private readonly log?: string[]) {
    this.server = createServer((request, response) => {
      void this.handle(request, response);
    });
  }

  /** Sets the answer for `METHOD /path`. */
  on(route: string, route2: StubRouteAnswer): this {
    this.routes.set(route, route2);
    this.used.set(route, 0);
    return this;
  }

  /** Starts the stub and returns its base url. Starting it twice is harmless. */
  async start(): Promise<string> {
    if (this.url) return this.url;

    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));

    const address = this.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    this.url = `http://127.0.0.1:${port}`;
    return this.url;
  }

  /** Stops the stub. */
  async stop(): Promise<void> {
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  /** Forgets the calls received so far. */
  reset(): void {
    this.calls.length = 0;
    if (this.log) this.log.length = 0;
  }

  /** The calls made to one route. */
  callsTo(route: string): StubCall[] {
    const [method, path] = route.split(' ');
    return this.calls.filter((call) => call.method === method && call.path === path);
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const raw = await this.readBody(request);
    const url = new URL(request.url ?? '/', 'http://stub');

    const call: StubCall = {
      method: request.method ?? 'GET',
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
      headers: request.headers as Record<string, string | undefined>,
      body: raw ? (JSON.parse(raw) as unknown) : undefined,
    };
    this.calls.push(call);
    this.log?.push(`${call.method} ${call.path}`);

    const key = `${call.method} ${call.path}`;
    const configured = this.routes.get(key);

    if (!configured) {
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'No such route.' } }));
      return;
    }

    // A list of answers is given in order, and the last one repeats.
    const answers = Array.isArray(configured) ? configured : [configured];
    const index = this.used.get(key) ?? 0;
    this.used.set(key, index + 1);
    const route = answers[Math.min(index, answers.length - 1)];

    if (route.delayMs) {
      await new Promise((resolve) => setTimeout(resolve, route.delayMs));
    }

    const status = route.status ?? 200;
    const payload = route.body === undefined ? '' : JSON.stringify(route.body);

    response.writeHead(status, {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(payload),
    });
    response.end(payload);
  }

  private async readBody(request: IncomingMessage): Promise<string> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(chunk as Buffer);
    }
    return Buffer.concat(chunks).toString('utf8');
  }
}
