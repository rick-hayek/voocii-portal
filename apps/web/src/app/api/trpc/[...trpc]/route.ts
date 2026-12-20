import { appRouter, createContext } from '@portal/api';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { revalidatePath, revalidateTag, unstable_cache } from 'next/cache';
import { auth } from '@/auth';
import siteConfig from '@/site.config';

const PUBLIC_NO_AUTH_GET_PROCS = new Set([
  'post.list',
  'post.archives',
  'post.bySlug',
  'post.recent',
  'category.list',
  'portfolio.list',
  'portfolio.bySlug',
  'portfolio.techStacks',
  'link.list',
  'link.getSelf',
  'about.getAbout',
  'book.list',
  'guestbook.list',
  'trending.list',
  'trending.weeks',
  'gallery.list',
  'reference.list',
]);

const PUBLIC_NO_AUTH_POST_PROCS = new Set(['analytics.track']);

const revalidateTagCompat = (tag: string, profile: string | { expire?: number } = { expire: 0 }) =>
  revalidateTag(tag, profile);

function getProcedures(req: Request): string[] {
  const { pathname } = new URL(req.url);
  const raw = pathname.startsWith('/api/trpc/') ? pathname.slice('/api/trpc/'.length) : '';
  return raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
}

const handler = async (req: Request) => {
  const procedures = getProcedures(req);
  const isPublicNoAuthGet =
    req.method === 'GET' &&
    procedures.length > 0 &&
    procedures.every((p) => PUBLIC_NO_AUTH_GET_PROCS.has(p));
  const isPublicNoAuthPost =
    req.method === 'POST' &&
    procedures.length > 0 &&
    procedures.every((p) => PUBLIC_NO_AUTH_POST_PROCS.has(p));

  const session = isPublicNoAuthGet || isPublicNoAuthPost ? null : await auth();

  return fetchRequestHandler({
    endpoint: '/api/trpc',
    req,
    router: appRouter,
    createContext: () =>
      createContext({
        req,
        session,
        siteConfig,
        unstable_cache,
        revalidateTag: revalidateTagCompat,
        revalidatePath,
      }),
  });
};

export { handler as GET, handler as POST };
