import { Injectable } from '@nestjs/common';

import { AuthUser, AuthVerifyResponse, TokenResponse, UserProfile } from '@demo/contracts';

import { toPublicException } from '../upstream/error-mapping';
import { UpstreamClient } from '../upstream/upstream.client';

/**
 * The identity service, as the aggregator sees it.
 *
 * Every call forwards the customer's own Bearer token, unchanged. Each
 * internal service verifies it locally rather than trusting the aggregator.
 */
@Injectable()
export class IdentityClient {
  constructor(private readonly upstream: UpstreamClient) {}

  /** Exchanges email and password for a token pair. */
  async issueToken(email: string, password: string): Promise<TokenResponse> {
    try {
      return await this.upstream.send<TokenResponse>({
        service: 'identity',
        method: 'POST',
        path: '/internal/v1/auth/token',
        body: { email, password },
      });
    } catch (error) {
      throw toPublicException(error);
    }
  }

  /** Exchanges a refresh token for a new pair. The old token is revoked. */
  async refresh(refreshToken: string): Promise<TokenResponse> {
    try {
      return await this.upstream.send<TokenResponse>({
        service: 'identity',
        method: 'POST',
        path: '/internal/v1/auth/refresh',
        body: { refreshToken },
      });
    } catch (error) {
      throw toPublicException(error);
    }
  }

  /** Revokes a refresh token. */
  async logout(refreshToken: string): Promise<void> {
    try {
      await this.upstream.send<void>({
        service: 'identity',
        method: 'POST',
        path: '/internal/v1/auth/logout',
        body: { refreshToken },
      });
    } catch (error) {
      throw toPublicException(error);
    }
  }

  /**
   * Confirms who the caller is. This is the gate in front of the money.
   *
   * It fails closed: if the identity service cannot answer, the aggregator
   * does not know who the caller is, so it stops here and answers `401`. No
   * charge is attempted.
   */
  async verify(bearer: string): Promise<AuthVerifyResponse> {
    try {
      return await this.upstream.send<AuthVerifyResponse>({
        service: 'identity',
        method: 'POST',
        path: '/internal/v1/auth/verify',
        bearer,
      });
    } catch (error) {
      throw toPublicException(error, { failClosed: true });
    }
  }

  /**
   * The caller's own profile.
   *
   * This is also a gate on the read routes: if the profile cannot be
   * fetched, the caller cannot be confirmed, so the request fails rather than
   * answering with half the picture.
   */
  async findUser(id: string, bearer: string): Promise<UserProfile> {
    try {
      return await this.upstream.send<UserProfile>({
        service: 'identity',
        method: 'GET',
        path: `/internal/v1/users/${id}`,
        bearer,
      });
    } catch (error) {
      throw toPublicException(error, { failClosed: true });
    }
  }
}

/** The signed-in user, as the client sees it. */
export function toAuthUser(profile: UserProfile): AuthUser {
  return {
    id: profile.id,
    email: profile.email,
    name: profile.name,
    role: profile.role,
  };
}
