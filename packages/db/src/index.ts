export type * from '@prisma/client';
export { PrismaClient } from '@prisma/client';

import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';

export const PrismaJsonNull = Prisma.JsonNull;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

interface CloudflareContextLike {
  env?: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
    DATABASE_URL?: string;
  };
}

function getCloudflareConnectionString(): string | undefined {
  const cfCtx = (globalThis as Record<symbol, CloudflareContextLike | undefined>)[
    Symbol.for('__cloudflare-context__')
  ];
  return cfCtx?.env?.HYPERDRIVE?.connectionString ?? cfCtx?.env?.DATABASE_URL ?? process.env.DATABASE_URL;
}

function normalizePgConnectionString(rawUrl?: string): string | undefined {
  if (!rawUrl) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    // Avoid strict CA rejection in pg-connection-string when sslmode=require is used without sslrootcert
    if (
      parsed.searchParams.get('sslmode') === 'require' &&
      !parsed.searchParams.has('uselibpqcompat') &&
      !parsed.searchParams.has('sslrootcert')
    ) {
      parsed.searchParams.set('uselibpqcompat', 'true');
      return parsed.toString();
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

function getPrismaLog(): Prisma.LogLevel[] {
  return process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'];
}

function createCloudflarePrismaClient(isBuildPhase: boolean): PrismaClient {
  const connectionString = normalizePgConnectionString(getCloudflareConnectionString());
  const adapter = new PrismaPg(
    isBuildPhase
      ? {
          // During Node.js `next build` SSG, reuse pooled connections across dozens of prerendered pages.
          connectionString,
          max: 5,
          idleTimeoutMillis: 10000,
          connectionTimeoutMillis: 30000,
        }
      : {
          // In Cloudflare Workers runtime, never hold idle pg sockets across frozen isolate requests.
          connectionString,
          max: 5,
          maxUses: 1,
          idleTimeoutMillis: 1,
          connectionTimeoutMillis: 10000,
        },
  );
  return new PrismaClient({ adapter, log: getPrismaLog() });
}

function createNodePrismaClient(): PrismaClient {
  const cachedPrisma = globalForPrisma.prisma;
  const hasCurrentDelegates =
    cachedPrisma !== undefined && 'wfSetting' in cachedPrisma && 'wfCampaign' in cachedPrisma;

  const client =
    (hasCurrentDelegates ? cachedPrisma : undefined) ??
    new PrismaClient({ log: getPrismaLog() });

  if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = client;
  }
  return client;
}

const isCloudflare = process.env.DEPLOY_TARGET === 'cloudflare';

// Cache one PrismaClient per Cloudflare request context so a single request's parallel queries
// and transactions share one instance without ever leaking pg sockets across frozen isolates.
const cfClients = new WeakMap<object, PrismaClient>();
let buildFallbackClient: PrismaClient | undefined;

function getActiveClient(): PrismaClient {
  if (!isCloudflare) {
    return createNodePrismaClient();
  }

  const cfCtx = (globalThis as Record<symbol, CloudflareContextLike | undefined>)[
    Symbol.for('__cloudflare-context__')
  ];
  if (cfCtx && typeof cfCtx === 'object') {
    const existing = cfClients.get(cfCtx);
    if (existing) return existing;
    const created = createCloudflarePrismaClient(false);
    cfClients.set(cfCtx, created);
    return created;
  }

  // Fallback during `next build` SSG (no request context)
  if (!buildFallbackClient) {
    buildFallbackClient = createCloudflarePrismaClient(true);
  }
  return buildFallbackClient;
}

export const prisma: PrismaClient = isCloudflare
  ? new Proxy({} as PrismaClient, {
      get(_target, prop) {
        const client = getActiveClient();
        const value = Reflect.get(client, prop, client);
        return typeof value === 'function' ? value.bind(client) : value;
      },
      has(_target, prop) {
        return prop in getActiveClient();
      },
    })
  : createNodePrismaClient();
