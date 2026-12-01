/**
 * A Stripe-shaped test double for the card gateway.
 *
 * It is deliberately not a real payment processor. It behaves like one in the
 * ways the payment service depends on: it accepts an idempotency key, it
 * resolves a card token, and it answers with a payment intent whose status
 * says whether the charge went through.
 *
 *   POST /v1/tokens              exchange a card number for an opaque token
 *   POST /v1/payment_intents     charge a card token
 *   GET  /v1/payment_intents/:id return a previous intent
 */
import { createHash } from 'node:crypto';
import { createServer, IncomingMessage, ServerResponse } from 'node:http';

import { profileFor } from './cards';
import { Store } from './store';

const PORT = Number.parseInt(process.env.PORT ?? '3003', 10);
const store = new Store();

/**
 * The browser origins allowed to call the gateway.
 *
 * The tokenisation call is the one request the browser makes that does not
 * go through the aggregator, so the gateway is a separate origin from the
 * web app and needs to allow it itself.
 *
 * Both web-app origins are allowed by default: `:5173` is the Vite dev
 * server and `:4173` is the Vite preview server, which serves the built
 * app.
 */
const CORS_ORIGINS = (
  process.env.CORS_ALLOWED_ORIGINS ?? 'http://localhost:5173,http://localhost:4173'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter((origin) => origin.length > 0);

/** The origin the caller may be from, or null when it is not allowed. */
function allowedOrigin(requestOrigin: string | undefined): string | null {
  if (!requestOrigin) return null;
  if (CORS_ORIGINS.includes('*')) return '*';
  return CORS_ORIGINS.includes(requestOrigin) ? requestOrigin : null;
}

interface PaymentIntentBody {
  amount: number;
  currency: string;
  cardToken: string;
}

interface TokenBody {
  cardNumber: string;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function fingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

/** POST /v1/tokens — exchange a card number for an opaque token. */
function createToken(req: IncomingMessage, res: ServerResponse, raw: string): void {
  let body: TokenBody;
  try {
    body = JSON.parse(raw) as TokenBody;
  } catch {
    send(res, 400, { error: { message: 'The request body is not valid JSON.' } });
    return;
  }

  if (!body.cardNumber || typeof body.cardNumber !== 'string') {
    send(res, 400, { error: { message: 'cardNumber is required.' } });
    return;
  }

  const profile = profileFor(body.cardNumber);
  if (!profile) {
    send(res, 400, {
      error: { message: 'The card number is not one this gateway accepts.' },
    });
    return;
  }

  const token = store.tokenise(body.cardNumber, profile.brand);
  send(res, 200, { id: token.id, brand: token.brand, last4: token.last4 });
}

/** POST /v1/payment_intents — charge a card token. */
function createPaymentIntent(req: IncomingMessage, res: ServerResponse, raw: string): void {
  const idempotencyKey = req.headers['idempotency-key'];

  if (typeof idempotencyKey !== 'string' || idempotencyKey.length === 0) {
    send(res, 400, { error: { message: 'An Idempotency-Key header is required.' } });
    return;
  }

  let body: PaymentIntentBody;
  try {
    body = JSON.parse(raw) as PaymentIntentBody;
  } catch {
    send(res, 400, { error: { message: 'The request body is not valid JSON.' } });
    return;
  }

  if (!Number.isInteger(body.amount) || body.amount <= 0) {
    send(res, 400, { error: { message: 'amount must be a positive integer.' } });
    return;
  }

  if (!/^[A-Z]{3}$/.test(body.currency ?? '')) {
    send(res, 400, { error: { message: 'currency must be a three-letter ISO-4217 code.' } });
    return;
  }

  const token = store.findToken(body.cardToken);
  if (!token) {
    send(res, 400, { error: { message: 'cardToken is not a token this gateway issued.' } });
    return;
  }

  const print = fingerprint({
    amount: body.amount,
    currency: body.currency,
    cardToken: body.cardToken,
  });

  const existing = store.findByIdempotencyKey(idempotencyKey, print);
  if (existing === 'mismatch') {
    send(res, 400, {
      error: {
        message: 'The Idempotency-Key was already used with a different request body.',
      },
    });
    return;
  }
  if (existing) {
    // The same key with the same body: the original answer, not a new charge.
    send(res, 200, existing);
    return;
  }

  const profile = profileFor(token.cardNumber);
  if (!profile) {
    send(res, 400, { error: { message: 'The card number is not one this gateway accepts.' } });
    return;
  }

  const intent = store.createIntent(
    idempotencyKey,
    print,
    body.amount,
    body.currency,
    token,
    profile,
  );

  send(res, 200, intent);
}

/** GET /v1/payment_intents/:id */
function getPaymentIntent(res: ServerResponse, id: string): void {
  const intent = store.findIntent(id);
  if (!intent) {
    send(res, 404, { error: { message: 'No such payment intent.' } });
    return;
  }
  send(res, 200, intent);
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const path = url.pathname;

  // The browser asks before it sends, because the tokenisation call carries
  // a JSON body.
  const origin = allowedOrigin(req.headers.origin);
  if (origin) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'Origin');
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type,idempotency-key',
      'access-control-max-age': '600',
    });
    res.end();
    return;
  }

  void (async () => {
    const raw = req.method === 'POST' ? await readBody(req) : '';

    if (req.method === 'POST' && path === '/v1/tokens') {
      createToken(req, res, raw);
      return;
    }

    if (req.method === 'POST' && path === '/v1/payment_intents') {
      createPaymentIntent(req, res, raw);
      return;
    }

    const intentMatch = /^\/v1\/payment_intents\/([^/]+)$/.exec(path);
    if (req.method === 'GET' && intentMatch) {
      getPaymentIntent(res, intentMatch[1]);
      return;
    }

    if (req.method === 'GET' && path === '/health') {
      send(res, 200, { status: 'ok', service: 'mock-gateway' });
      return;
    }

    send(res, 404, { error: { message: `No route for ${req.method} ${path}.` } });
  })().catch((error) => {
    send(res, 500, { error: { message: 'The gateway failed to handle the request.' } });
    // eslint-disable-next-line no-console
    console.error('[mock-gateway]', error);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  // eslint-disable-next-line no-console
  console.log(`[mock-gateway] listening on http://localhost:${PORT}`);
});
