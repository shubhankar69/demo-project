/**
 * Seeds the demo customers.
 *
 * Run with:  npm run seed --workspace @demo/identity-service
 *
 * The script is idempotent — running it again leaves the same three
 * customers in place rather than failing on the unique email constraint.
 */
import * as dotenv from 'dotenv';

import { PrismaClient } from '../generated/client';

import { UserRole, UserStatus } from '@demo/contracts';
import { CredentialsService } from '../auth/credentials.service';

dotenv.config({ path: process.env.ENV_FILE ?? '.env' });

interface SeedUser {
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  password: string;
}

const USERS: SeedUser[] = [
  {
    email: 'dana@example.com',
    fullName: 'Dana Customer',
    role: 'customer',
    status: 'active',
    password: 'Password123!',
  },
  {
    email: 'sam@example.com',
    fullName: 'Sam Agent',
    role: 'agent',
    status: 'active',
    password: 'Password123!',
  },
  {
    email: 'admin@example.com',
    fullName: 'Admin User',
    role: 'admin',
    status: 'active',
    password: 'Password123!',
  },
  {
    // A suspended account cannot sign in. It is here so the demo can show
    // what the browser does with a `403`.
    email: 'suspended@example.com',
    fullName: 'Suspended Customer',
    role: 'customer',
    status: 'suspended',
    password: 'Password123!',
  },
];

async function seed(): Promise<void> {
  const prisma = new PrismaClient();
  const credentials = new CredentialsService();
  const rounds = Number.parseInt(process.env.BCRYPT_ROUNDS ?? '12', 10);

  try {
    for (const seedUser of USERS) {
      const existing = await prisma.user.findUnique({ where: { email: seedUser.email } });

      if (existing) {
        // eslint-disable-next-line no-console
        console.log(`[seed] ${seedUser.email} already exists, leaving it alone`);
        continue;
      }

      await prisma.user.create({
        data: {
          email: seedUser.email,
          fullName: seedUser.fullName,
          role: seedUser.role,
          status: seedUser.status,
          passwordHash: await credentials.hash(seedUser.password, rounds),
        },
      });

      // eslint-disable-next-line no-console
      console.log(`[seed] created ${seedUser.email} (${seedUser.role})`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('[seed] failed', error);
  process.exit(1);
});
