import { INestApplication } from '@nestjs/common';

import { UserRole, UserStatus } from '@demo/contracts';

import { CredentialsService } from '../../src/auth/credentials.service';
import { PrismaService } from '../../src/database/prisma.service';

export interface CreateUser {
  email: string;
  fullName: string;
  role: UserRole;
  password: string;
  status?: UserStatus;
}

/**
 * Creates and removes the users an end-to-end test needs, so the tests do not
 * depend on the seed script having been run and leave nothing behind.
 */
export class UserRepository {
  private readonly prisma: PrismaService;
  private readonly credentials: CredentialsService;

  constructor(app: INestApplication) {
    this.prisma = app.get(PrismaService);
    this.credentials = new CredentialsService();
  }

  async create(input: CreateUser) {
    return this.prisma.user.create({
      data: {
        email: input.email,
        fullName: input.fullName,
        role: input.role,
        status: input.status ?? 'active',
        // A low cost keeps the test quick; the service itself uses the
        // configured cost factor.
        passwordHash: await this.credentials.hash(input.password, 4),
      },
    });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.user.delete({ where: { id } });
  }

  /** Removes every user whose email starts with the end-to-end prefix. */
  async deleteAll(): Promise<void> {
    await this.prisma.user.deleteMany({ where: { email: { startsWith: 'e2e-' } } });
  }
}
