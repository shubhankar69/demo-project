import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/client';

import { PrismaService } from '../database/prisma.service';

export type RefreshTokenRow = Prisma.RefreshTokenGetPayload<Record<string, never>>;

export interface NewRefreshToken {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

/**
 * All the database work for refresh tokens.
 *
 * Only the digest of a token is ever stored — the token itself is returned to
 * the client and never written down.
 */
@Injectable()
export class RefreshTokensRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: NewRefreshToken): Promise<RefreshTokenRow> {
    return this.prisma.refreshToken.create({
      data: { ...data, revokedAt: null },
    });
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshTokenRow | null> {
    return this.prisma.refreshToken.findUnique({ where: { tokenHash } });
  }

  /** Stamps a token as revoked. A revoked token stops working immediately. */
  async revoke(id: string, revokedAt: Date = new Date()): Promise<void> {
    await this.prisma.refreshToken.update({ where: { id }, data: { revokedAt } });
  }

  async deleteManyForUser(userId: string): Promise<number> {
    const result = await this.prisma.refreshToken.deleteMany({ where: { userId } });
    return result.count;
  }
}
