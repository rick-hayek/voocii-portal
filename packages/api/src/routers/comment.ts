import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { dispatchCommentNotifications } from '../services/email';
import { publicProcedure, router } from '../trpc';
import { fetchCommentTree } from '../utils/comment-tree';

export const commentRouter = router({
  /** Get comments for a post (top-level with nested replies of arbitrary depth) */
  byPost: publicProcedure.input(z.object({ postId: z.string() })).query(async ({ ctx, input }) => {
    return fetchCommentTree(ctx.prisma, input.postId, ctx.siteConfig);
  }),

  /** Submit a new comment — open to both guests and authenticated users */
  create: publicProcedure
    .input(
      z.object({
        postId: z.string(),
        content: z.string().trim().min(1, 'Content is required').max(2000, 'Content too long'),
        parentId: z.string().optional(),
        authorName: z.string().trim().min(1, 'Name too short').max(50, 'Name too long').optional(),
        authorEmail: z.string().trim().optional(),
        authorUrl: z.string().trim().optional(),
        locale: z.string().optional(),
        website_hp: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Honeypot check: if filled out by a bot, fake success without saving to DB or sending email
      if (input.website_hp && input.website_hp.trim().length > 0) {
        return {
          id: `hp-${Date.now()}`,
          postId: input.postId,
          authorName: input.authorName || 'Anonymous',
          authorEmail: input.authorEmail || '',
          authorUrl: input.authorUrl || null,
          content: input.content,
          parentId: input.parentId || null,
          locale: input.locale || 'zh',
          status: 'spam',
          createdAt: new Date(),
          updatedAt: new Date(),
        };
      }

      let finalName = input.authorName?.trim() || '';
      let finalEmail = input.authorEmail?.trim() || '';
      let finalUrl = input.authorUrl?.trim() || null;

      const currentUser = ctx.session?.user;

      // If user is authenticated, fill defaults if empty
      if (currentUser) {
        if (!finalName) {
          finalName = currentUser.name || currentUser.email || 'Anonymous';
        }
        if (!finalEmail && currentUser.email) {
          finalEmail = currentUser.email;
        }
      }

      // Validation: Name is required
      if (!finalName) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Author name is required',
        });
      }

      // Validation: Email is required and must be valid
      if (!finalEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(finalEmail)) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'A valid author email is required',
        });
      }

      // Validation: URL (if provided) must start with https://
      if (finalUrl) {
        if (!/^https:\/\//i.test(finalUrl)) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Website URL must start with https://',
          });
        }
      }

      const requireModeration = ctx.siteConfig?.comments?.requireModeration ?? true;
      const status = currentUser || !requireModeration ? 'approved' : 'pending';

      const comment = await ctx.prisma.comment.create({
        data: {
          postId: input.postId,
          authorName: finalName,
          authorEmail: finalEmail,
          authorUrl: finalUrl,
          content: input.content,
          parentId: input.parentId || null,
          locale: input.locale || 'zh',
          status,
        },
        include: {
          post: { select: { slug: true } },
        },
      });

      if (status === 'approved') {
        dispatchCommentNotifications({
          prisma: ctx.prisma,
          comment,
          siteConfig: ctx.siteConfig,
        }).catch((err) => console.error('[comment.create] Failed to dispatch notifications:', err));

        if (ctx.revalidateTag && comment.post?.slug) {
          ctx.revalidateTag(`post:${comment.post.slug}`);
        }
      }

      const { post: _post, ...commentResult } = comment;
      return commentResult;
    }),
});
