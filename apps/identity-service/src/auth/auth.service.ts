import { Injectable } from '@nestjs/common';

import { AuthUser, AuthVerifyResponse, TokenResponse } from '@demo/contracts';
import { AccessTokenIssuer, AccessTokenVerifier, ApiException } from '@demo/platform';

import { UserRow } from '../users/users.repository';
import { UsersService } from '../users/users.service';
import { CredentialsService } from './credentials.service';
import { RefreshTokensService } from './refresh-tokens.service';

/**
 * The sign-in use cases.
 *
 * Each one is a short sequence: check the rules, then act. The rules live
 * here; the work lives in the services below.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly credentials: CredentialsService,
    private readonly accessTokenIssuer: AccessTokenIssuer,
    private readonly accessTokenVerifier: AccessTokenVerifier,
    private readonly refreshTokens: RefreshTokensService,
  ) {}

  /**
   * Exchanges email and password for a token pair.
   *
   * A wrong email and a wrong password give the same answer, so the response
   * does not reveal which addresses exist.
   */
  async signIn(email: string, password: string): Promise<TokenResponse> {
    const user = await this.users.findByEmailOrNull(email);

    if (!user) {
      // The comparison still runs, so an unknown address takes the same time.
      await this.credentials.check(password, null);
      throw ApiException.unauthenticated('The email or password is incorrect.');
    }

    if (!(await this.credentials.check(password, user.passwordHash))) {
      throw ApiException.unauthenticated('The email or password is incorrect.');
    }

    this.requireActive(user);

    const { token, expiresIn } = this.accessTokenIssuer.sign({
      id: user.id,
      email: user.email,
      name: user.fullName,
      role: user.role,
    });

    const refreshToken = await this.refreshTokens.issue(user.id);

    return {
      accessToken: token,
      refreshToken,
      expiresIn,
      user: this.toAuthUser(user),
    };
  }

  /**
   * Exchanges a refresh token for a new pair. The old token is revoked and a
   * new one issued, so a refresh token is good for exactly one use.
   */
  async refresh(refreshToken: string): Promise<TokenResponse> {
    const stored = await this.refreshTokens.find(refreshToken);

    if (!stored) {
      throw ApiException.unauthenticated('The refresh token is not valid.');
    }

    if (stored.revokedAt !== null) {
      throw ApiException.unauthenticated('The refresh token has already been used.');
    }

    if (stored.expiresAt.getTime() <= Date.now()) {
      throw ApiException.unauthenticated('The refresh token has expired.');
    }

    const user = await this.users.findByIdOrNull(stored.userId);
    if (!user) {
      throw ApiException.unauthenticated('The refresh token is not valid.');
    }

    this.requireActive(user);

    // Rotate: the old token stops working the moment the new one is issued.
    await this.refreshTokens.revoke(stored);

    const { token, expiresIn } = this.accessTokenIssuer.sign({
      id: user.id,
      email: user.email,
      name: user.fullName,
      role: user.role,
    });

    const nextRefreshToken = await this.refreshTokens.issue(user.id);

    return { accessToken: token, refreshToken: nextRefreshToken, expiresIn };
  }

  /** Revokes a refresh token. */
  async signOut(refreshToken: string): Promise<void> {
    const stored = await this.refreshTokens.find(refreshToken);

    if (!stored) {
      throw ApiException.unauthenticated('The refresh token is not valid.');
    }

    if (stored.revokedAt !== null) {
      throw ApiException.unauthenticated('The refresh token has already been revoked.');
    }

    await this.refreshTokens.revoke(stored);
  }

  /**
   * Resolves the customer behind a verified token. The token is verified
   * locally; the customer is then loaded from the database so that a deleted
   * or suspended account cannot keep working.
   */
  async verify(accessToken: string): Promise<AuthVerifyResponse> {
    const verified = await this.accessTokenVerifier.verify(accessToken);

    const user = await this.users.findByIdOrNull(verified.userId);
    if (!user) {
      throw ApiException.notFound('The customer behind this token no longer exists.');
    }

    this.requireActive(user);

    return {
      userId: user.id,
      email: user.email,
      name: user.fullName,
      role: user.role as AuthVerifyResponse['role'],
    };
  }

  /** A suspended account cannot sign in or keep working. */
  private requireActive(user: UserRow): void {
    if (user.status !== 'active') {
      throw ApiException.forbidden('This account is suspended.');
    }
  }

  private toAuthUser(user: UserRow): AuthUser {
    return {
      id: user.id,
      email: user.email,
      name: user.fullName,
      role: user.role as AuthUser['role'],
    };
  }
}
