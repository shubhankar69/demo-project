import { Injectable } from '@nestjs/common';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';

import { AccessTokenClaims, VerifiedToken } from '@demo/contracts';

import { ApiException } from '../errors/api-exception';

/**
 * Verifies access tokens.
 *
 * Every service that receives a Bearer token performs the same two checks
 * itself, using the shared secret: the signature is recomputed and compared,
 * and the expiry is checked. The algorithm is pinned, so a token cannot be
 * downgraded to `none` or swapped for an asymmetric algorithm.
 *
 * The check is local and costs microseconds. A network call to ask another
 * service who the caller is would add latency and a new failure mode to
 * every request.
 */
@Injectable()
export class AccessTokenVerifier {
  constructor(private readonly jwtService: JwtService) {}

  /** Verifies a token and returns the identity behind it. */
  async verify(token: string): Promise<VerifiedToken> {
    let claims: AccessTokenClaims;

    try {
      claims = await this.jwtService.verifyAsync<AccessTokenClaims>(token, {
        algorithms: ['HS256'],
      });
    } catch (error) {
      if (error instanceof TokenExpiredError) {
        throw ApiException.tokenExpired('The token has expired.');
      }
      throw ApiException.unauthenticated('The token is not valid.');
    }

    if (!claims?.sub) {
      throw ApiException.unauthenticated('The token is not valid.');
    }

    return {
      userId: claims.sub,
      email: claims.email,
      name: claims.name,
      role: claims.role,
    };
  }
}
