import type { Request } from 'express';

import { VerifiedToken } from '@demo/contracts';
import { ApiException, REQUEST_TOKEN } from '@demo/platform';

/**
 * The caller, as the guard left them on the request.
 *
 * The guard verified the signature and the expiry locally and read the role
 * out of the claims. Nothing here asks another service who the caller is.
 */
export function callerOf(request: Request): VerifiedToken {
  return request[REQUEST_TOKEN] as VerifiedToken;
}

/**
 * The customer's own Bearer token, forwarded to the internal services
 * unchanged.
 *
 * The same token travels on every hop. Each internal service verifies it
 * itself, so a compromised aggregator cannot assert an identity it does not
 * hold a token for.
 */
export function bearerOf(request: Request): string {
  const header = request.headers?.authorization;

  if (!header || !header.toLowerCase().startsWith('bearer ')) {
    throw ApiException.unauthenticated('A bearer token is required.');
  }

  const token = header.slice('bearer '.length).trim();
  if (token.length === 0) {
    throw ApiException.unauthenticated('A bearer token is required.');
  }

  return token;
}
