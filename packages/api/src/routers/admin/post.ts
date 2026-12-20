import { z } from 'zod';
import { ensurePostsIndex, indexPost, removePostFromIndex } from '../../search';
import { adminProcedure, router } from '../../trpc';

export const adminPostRouter = router({
  /** List all posts (admin view — includes drafts) */
  postList: adminProcedure
    .input(
      z
        .object({
          page: z.number().int().min(1).default(1),
          limit: z.number().int().min(1).max(100).default(20),
          status: z.enum(['all', 'draft', 'published']).default('all'),
          search: z.string().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input: rawInput }) => {
      const input = rawInput ?? { page: 1, limit: 20, status: 'all' as const };
      const where: Record<string, unknown> = {};
      if (input.status !== 'all') where.status = input.status;
      if (input.search) {
        where.OR = [
          { title: { contains: input.search, mode: 'insensitive' } },
          { content: { contains: input.search, mode: 'insensitive' } },
        ];
      }

      const [items, total] = await Promise.all([
        ctx.prisma.post.findMany({
          where,
          skip: (input.page - 1) * input.limit,
          take: input.limit,
          orderBy: { updatedAt: 'desc' },
          include: {
            category: { select: { name: true } },
            _count: { select: { comments: true } },
          },
        }),
        ctx.prisma.post.count({ where }),
      ]);

      return { items, total, page: input.page, totalPages: Math.ceil(total / input.limit) };
    }),

  /** Create post */
  postCreate: adminProcedure
    .input(
      z.object({
        title: z.string().min(1).max(200),
        slug: z.string().min(1).max(200),
        content: z.string().min(1),
        excerpt: z.string().max(500).nullable().optional(),
        coverImage: z.string().max(1000).nullable().optional(),
        status: z.enum(['draft', 'published']).default('draft'),
        publishedAt: z.union([z.string().datetime({ offset: true }), z.date()]).nullable().optional(),
        categoryId: z.string().nullable().optional(),
        tagIds: z.array(z.string()).default([]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      let publishedAt: Date | null = null;
      if (input.publishedAt !== undefined) {
        publishedAt = input.publishedAt ? new Date(input.publishedAt) : null;
      } else if (input.status === 'published') {
        publishedAt = new Date();
      }

      const post = await ctx.prisma.post.create({
        data: {
          title: input.title,
          slug: input.slug,
          content: input.content,
          excerpt: input.excerpt ?? undefined,
          coverImage: input.coverImage ?? undefined,
          status: input.status,
          authorId: ctx.user.id,
          categoryId: input.categoryId ?? undefined,
          publishedAt,
          tags: {
            create: input.tagIds.map((tagId) => ({ tagId })),
          },
        },
        include: { category: true },
      });

      if (post.status === 'published') {
        try {
          await ensurePostsIndex();
          await indexPost(post);
        } catch (e) {
          console.error('Failed to index post in MeiliSearch:', e);
        }
      }

      if (ctx.revalidateTag) {
        ctx.revalidateTag('posts');
        ctx.revalidateTag('categories');
        ctx.revalidateTag(`post:${post.slug}`);
      }

      return post;
    }),

  /** Get post by ID */
  postGet: adminProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const post = await ctx.prisma.post.findUnique({
      where: { id: input.id },
      include: {
        category: true,
        tags: { include: { tag: true } },
      },
    });
    return post;
  }),

  /** Update post */
  postUpdate: adminProcedure
    .input(
      z.object({
        id: z.string(),
        title: z.string().min(1).max(200).optional(),
        slug: z.string().min(1).max(200).optional(),
        content: z.string().min(1).optional(),
        excerpt: z.string().max(500).nullable().optional(),
        coverImage: z.string().max(1000).nullable().optional(),
        status: z.enum(['draft', 'published']).optional(),
        publishedAt: z.union([z.string().datetime({ offset: true }), z.date()]).nullable().optional(),
        categoryId: z.string().nullable().optional(),
        tagIds: z.array(z.string()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { id, tagIds, publishedAt: rawPublishedAt, ...rest } = input;
      const data: Record<string, unknown> = { ...rest };
      const existing = await ctx.prisma.post.findUnique({
        where: { id },
        select: { slug: true, publishedAt: true },
      });

      // Handle publish date
      if (rawPublishedAt !== undefined) {
        data.publishedAt = rawPublishedAt ? new Date(rawPublishedAt) : null;
      } else if (rest.status === 'published') {
        if (existing && !existing.publishedAt) {
          data.publishedAt = new Date();
        }
      }

      // Update tags if provided
      if (tagIds !== undefined) {
        await ctx.prisma.postTag.deleteMany({ where: { postId: id } });
        await ctx.prisma.postTag.createMany({
          data: tagIds.map((tagId) => ({ postId: id, tagId })),
        });
      }

      const updatedPost = await ctx.prisma.post.update({
        where: { id },
        data,
        include: { category: true },
      });

      // Sync to MeiliSearch
      try {
        await ensurePostsIndex();
        if (updatedPost.status === 'published') {
          await indexPost(updatedPost);
        } else {
          await removePostFromIndex(updatedPost.id);
        }
      } catch (e) {
        console.error('Failed to sync post in MeiliSearch:', e);
      }

      if (ctx.revalidateTag) {
        ctx.revalidateTag('posts');
        ctx.revalidateTag('categories');
        ctx.revalidateTag(`post:${updatedPost.slug}`);
        if (existing?.slug && existing.slug !== updatedPost.slug) {
          ctx.revalidateTag(`post:${existing.slug}`);
        }
      }

      return updatedPost;
    }),

  /** Delete post */
  postDelete: adminProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const post = await ctx.prisma.post.delete({ where: { id: input.id } });
      try {
        await removePostFromIndex(input.id);
      } catch (e) {
        console.error('Failed to remove post from MeiliSearch:', e);
      }
      if (ctx.revalidateTag) {
        ctx.revalidateTag('posts');
        ctx.revalidateTag('categories');
        ctx.revalidateTag(`post:${post.slug}`);
      }
      return post;
    }),
});
