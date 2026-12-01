import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/client';

import { PrismaService } from '../database/prisma.service';

export type UserRow = Prisma.UserGetPayload<Record<string, never>>;

export interface NewUser {
  email: string;
  fullName: string;
  role: string;
  status: string;
  passwordHash: string;
}

/**
 * All the database work for customers.
 *
 * The service above it deals in customers and tokens; this class is the only
 * thing that knows how they are stored.
 */
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<UserRow | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  /** The column is citext, so the comparison is case-insensitive. */
  async findByEmail(email: string): Promise<UserRow | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async create(data: NewUser): Promise<UserRow> {
    return this.prisma.user.create({ data });
  }

  async update(id: string, data: Partial<NewUser>): Promise<UserRow> {
    return this.prisma.user.update({ where: { id }, data });
  }

  /** Removes the customers whose email matches the pattern. */
  async deleteManyWhere(where: Prisma.UserWhereInput): Promise<number> {
    const result = await this.prisma.user.deleteMany({ where });
    return result.count;
  }
}
