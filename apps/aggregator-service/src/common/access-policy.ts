import { Injectable } from '@nestjs/common';

import { UserRole, VerifiedToken } from '@demo/contracts';
import { ApiException } from '@demo/platform';

/**
 * The RBAC matrix, in one place.
 *
 * | Route | customer | agent | admin |
 * |---|---|---|---|
 * | `POST /payments` | own account | own account | any account |
 * | `GET /payments` | own | any | any |
 * | `GET /me`, `/dashboard` | own | own | any |
 *
 * Every row is really a question about which *account* the caller may act
 * on rather than about the route alone, so the matrix lives in one policy
 * class instead of being split between a route decorator and a check inside
 * a handler. The route decorator would have been the same on every route.
 */
@Injectable()
export class AccessPolicy {
  /** An administrator may act on any account. */
  mayActOnAnyAccount(role: UserRole): boolean {
    return role === 'admin';
  }

  /** An agent or an administrator may read any account's transactions. */
  mayReadAnyAccount(role: UserRole): boolean {
    return role === 'agent' || role === 'admin';
  }

  /**
   * Whether the caller may read this account's transactions.
   *
   * A customer is confined to their own account. The check is made here and
   * again in the payment service, which is the one that writes the rows.
   */
  mayReadAccount(caller: VerifiedToken, targetUserId: string): boolean {
    if (caller.userId === targetUserId) return true;
    return this.mayReadAnyAccount(caller.role);
  }

  /** Refuses a read of another account's transactions. */
  assertMayReadAccount(caller: VerifiedToken, targetUserId: string): void {
    if (this.mayReadAccount(caller, targetUserId)) return;

    throw ApiException.forbidden('You may only see your own transactions.');
  }
}
