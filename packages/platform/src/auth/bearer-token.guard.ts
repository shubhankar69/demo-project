import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';

import { VerifiedToken } from '@demo/contracts';

import { ApiException } from '../errors/api-exception';
import { AccessTokenVerifier } from './access-token.verifier';

/** The request property the verified token is written to. */
export const REQUEST_TOKEN = Symbol('verifiedToken');

/**
 * Requires a valid `Authorization: Bearer <accessToken>` header and puts the
 * verified claims on the request.
 *
 * The signature and the expiry are checked locally with the shared secret.
 * The service never asks another service who the caller is.
 */
@Injectable()
export class BearerTokenGuard implements CanActivate {
  constructor(private readonly accessTokens: AccessTokenVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers?.authorization;

    if (!header || !header.toLowerCase().startsWith('bearer ')) {
      throw ApiException.unauthenticated('A bearer token is required.');
    }

    const token = header.slice('bearer '.length).trim();
    if (!token) {
      throw ApiException.unauthenticated('A bearer token is required.');
    }

    const verified: VerifiedToken = await this.accessTokens.verify(token);
    request[REQUEST_TOKEN] = verified;
    return true;
  }
}
