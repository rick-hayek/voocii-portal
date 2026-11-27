export type * from '@prisma/client';
export { PrismaClient } from '@prisma/client';

import { Prisma, PrismaClient } from '@prisma/client';

export const PrismaJsonNull = Prisma.JsonNull;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const cachedPrisma = globalForPrisma.prisma;
const hasCurrentDelegates =
  cachedPrisma !== undefined && 'wfSetting' in cachedPrisma && 'wfCampaign' in cachedPrisma;

export const prisma =
  (hasCurrentDelegates ? cachedPrisma : undefined) ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
