export type * from '@prisma/client';
export { PrismaClient } from '@prisma/client';

import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';

export const PrismaJsonNull = Prisma.JsonNull;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const isCloudflare = process.env.DEPLOY_TARGET === 'cloudflare';

function createPrismaClient(): PrismaClient {
  const log: Prisma.LogLevel[] =
    process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'];

  if (isCloudflare) {
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL,
    });
    return new PrismaClient({ adapter, log });
  }

  return new PrismaClient({ log });
}

const cachedPrisma = globalForPrisma.prisma;
const hasCurrentDelegates =
  cachedPrisma !== undefined && 'wfSetting' in cachedPrisma && 'wfCampaign' in cachedPrisma;

export const prisma = (hasCurrentDelegates ? cachedPrisma : undefined) ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
