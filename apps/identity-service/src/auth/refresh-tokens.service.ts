import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';

import { ConfigService } from '../config/config.service';
import { RefreshTokenRow, RefreshTokensRepository } from './refresh-tokens.repository';

/**
 * The refresh token lifecycle: issue, find and revoke.
 *
 * It stores the digest of a token, never the token itself, so a leaked
 * database dump yields nothing usable.
 *
 * It does not decide whether a token may still be used — that is a rule, and
 * rules belong to the service above. This class provides the facts.
 */
@Injectable()
export class RefreshTokensService {
  constructor(
    private readonly tokens: RefreshTokensRepository,
    private readonly config: ConfigService,
  ) {}

  /** Issues a refresh token and returns it. Only the digest is stored. */
  async issue(userId: string): Promise<string> {
    const token = randomBytes(48).toString('base64url');
    const ttl = this.config.get('refreshTtlSeconds');

    await this.tokens.create({
      userId,
      tokenHash: this.hash(token),
      expiresAt: new Date(Date.now() + ttl * 1000),
    });

    return token;
  }

  /** Looks a refresh token up by its digest. Returns null when it is unknown. */
  async find(token: string): Promise<RefreshTokenRow | null> {
    return this.tokens.findByTokenHash(this.hash(token));
  }

  /** Revokes a refresh token. It stops working immediately. */
  async revoke(row: RefreshTokenRow): Promise<void> {
    await this.tokens.revoke(row.id);
  }

  /** SHA-256 hex digest of a token. */
  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
