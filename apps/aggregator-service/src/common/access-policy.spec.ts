import { UserRole, VerifiedToken } from '@demo/contracts';

import { AccessPolicy } from './access-policy';

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

const caller = (role: UserRole, userId: string = CUSTOMER_ID): VerifiedToken => ({
  userId,
  email: `${role}@example.com`,
  name: `Test ${role}`,
  role,
});

describe('AccessPolicy', () => {
  const policy = new AccessPolicy();

  describe('mayActOnAnyAccount', () => {
    it('is true for an administrator', () => {
      expect(policy.mayActOnAnyAccount('admin')).toBe(true);
    });

    it('is false for a customer and for an agent', () => {
      expect(policy.mayActOnAnyAccount('customer')).toBe(false);
      expect(policy.mayActOnAnyAccount('agent')).toBe(false);
    });
  });

  describe('mayReadAnyAccount', () => {
    it('is true for an agent and for an administrator', () => {
      expect(policy.mayReadAnyAccount('agent')).toBe(true);
      expect(policy.mayReadAnyAccount('admin')).toBe(true);
    });

    it('is false for a customer', () => {
      expect(policy.mayReadAnyAccount('customer')).toBe(false);
    });
  });

  describe('mayReadAccount', () => {
    it('lets every role read their own account', () => {
      for (const role of ['customer', 'agent', 'admin'] as UserRole[]) {
        expect(policy.mayReadAccount(caller(role), CUSTOMER_ID)).toBe(true);
      }
    });

    it('refuses a customer another account', () => {
      expect(policy.mayReadAccount(caller('customer'), OTHER_ID)).toBe(false);
    });

    it('allows an agent another account', () => {
      expect(policy.mayReadAccount(caller('agent'), OTHER_ID)).toBe(true);
    });

    it('allows an administrator another account', () => {
      expect(policy.mayReadAccount(caller('admin'), OTHER_ID)).toBe(true);
    });
  });

  describe('assertMayReadAccount', () => {
    it('says nothing when the account may be read', () => {
      expect(() => policy.assertMayReadAccount(caller('customer'), CUSTOMER_ID)).not.toThrow();
      expect(() => policy.assertMayReadAccount(caller('agent'), OTHER_ID)).not.toThrow();
    });

    it('refuses a customer another account with 403', () => {
      expect(() => policy.assertMayReadAccount(caller('customer'), OTHER_ID)).toThrow(
        /only see your own transactions/,
      );
    });
  });
});
