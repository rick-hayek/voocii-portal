import { appRouter, createContext } from '@portal/api';
import { revalidatePath, revalidateTag, unstable_cache } from 'next/cache';
import { cache } from 'react';
import { auth } from '@/auth';
import siteConfig from '@/site.config';

const revalidateTagCompat = (tag: string, profile: string | { expire?: number } = { expire: 0 }) =>
  revalidateTag(tag, profile);

/**
 * Direct server-side tRPC caller.
 * Set `useAuth: true` only when calling protected procedures (e.g. in admin pages).
 * For public pages, leave it as `false` to avoid Next-Auth cookie/session verification overhead.
 */
export const getTRPCServer = cache(async (useAuth = false) => {
  const session = useAuth ? await auth() : null;
  const ctx = await createContext({
    session,
    siteConfig,
    unstable_cache,
    revalidateTag: revalidateTagCompat,
    revalidatePath,
  });
  return appRouter.createCaller(ctx);
});
