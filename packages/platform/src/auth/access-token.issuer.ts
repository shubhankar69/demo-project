import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';

import { AccessTokenClaims } from '@demo/contracts';

/** The access token lifetime, in seconds, provided by the service. */
export const ACCESS_TOKEN_TTL_SECONDS = 'ACCESS_TOKEN_TTL_SECONDS';

/** The subject an access token is issued for. */
export interface AccessTokenSubject {
  id: string;
  email: string;
  name: string;
  role: string;
}

/**
 * Issues access tokens.
 *
 * Only the identity service issues tokens. The other services verify the ones
 * they are given, which is a different job and lives in
 * `AccessTokenVerifier`.
 *
 * The algorithm is pinned, so a token cannot be downgraded to `none` or
 * swapped for an asymmetric algorithm.
 */
@Injectable()
export class AccessTokenIssuer {
  constructor(
    private readonly jwtService: JwtService,
    @Inject(ACCESS_TOKEN_TTL_SECONDS) private readonly ttlSeconds: number,
  ) {}

  /** Issues a token for a subject. */
  sign(subject: AccessTokenSubject): { token: string; expiresIn: number } {
    const issuedAt = Math.floor(Date.now() / 1000);

    const claims: AccessTokenClaims = {
      sub: subject.id,
      email: subject.email,
      name: subject.name,
      role: subject.role as AccessTokenClaims['role'],
      iat: issuedAt,
      exp: issuedAt + this.ttlSeconds,
      jti: randomUUID(),
    };

    const token = this.jwtService.sign(claims, { algorithm: 'HS256' });
    return { token, expiresIn: this.ttlSeconds };
  }
}
