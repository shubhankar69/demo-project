import { Injectable } from '@nestjs/common';

import { UserProfile } from '@demo/contracts';
import { ApiException } from '@demo/platform';

import { UserRow, UsersRepository } from './users.repository';

/**
 * Looking customers up and describing them.
 *
 * The repository knows how rows are stored. This service knows what a
 * customer is, and what the API should say about one.
 */
@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  /** Returns the customer, or null when no such customer exists. */
  async findByIdOrNull(id: string): Promise<UserRow | null> {
    return this.users.findById(id);
  }

  /** Returns the customer, or throws a 404. */
  async findById(id: string): Promise<UserProfile> {
    const user = await this.findByIdOrNull(id);
    if (!user) {
      throw ApiException.notFound('No customer with that id exists.');
    }
    return this.toProfile(user);
  }

  /** Returns the customer, or null when the address is not known. */
  async findByEmailOrNull(email: string): Promise<UserRow | null> {
    return this.users.findByEmail(email);
  }

  /** Describes a customer for the API. */
  toProfile(user: UserRow): UserProfile {
    return {
      id: user.id,
      email: user.email,
      name: user.fullName,
      role: user.role as UserProfile['role'],
      status: user.status as UserProfile['status'],
    };
  }
}
