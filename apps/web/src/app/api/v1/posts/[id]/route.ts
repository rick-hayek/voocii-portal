import { prisma } from '@portal/db';
import { TRPCError } from '@trpc/server';
import { NextResponse } from 'next/server';
import { authenticateRequest, getPublicCaller } from '@/lib/api-auth';
import { normalizePublishedAt, resolveCategoryId, resolveTagIds } from '@/lib/post-api-helpers';

interface RouteParams {
  params: Promise<{
    id: string;
  }>;
}

// Helper to find post by ID or slug
async function findPostByIdOrSlug(idOrSlug: string) {
  return prisma.post.findFirst({
    where: {
      OR: [{ id: idOrSlug }, { slug: idOrSlug }],
    },
    include: {
      author: { select: { id: true, name: true, image: true } },
      category: { select: { id: true, name: true, name_en: true, slug: true } },
      tags: { include: { tag: { select: { id: true, name: true, slug: true } } } },
    },
  });
}

export async function GET(req: Request, { params }: RouteParams) {
  const { id } = await params;
  try {
    const post = await findPostByIdOrSlug(id);

    if (!post) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    // If post is draft, require authentication
    if (post.status === 'draft') {
      const authResult = await authenticateRequest(req);
      if (!authResult) {
        return NextResponse.json({ error: 'Post not found' }, { status: 404 });
      }
    }

    return NextResponse.json(post);
  } catch (error: any) {
    console.error(`REST GET /posts/${id} error:`, error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: RouteParams) {
  const { id } = await params;
  const authResult = await authenticateRequest(req);
  if (!authResult) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { caller } = authResult;

  try {
    const post = await findPostByIdOrSlug(id);
    if (!post) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const body = await req.json();
    const {
      title,
      slug,
      content,
      excerpt,
      coverImage,
      status,
      publishedAt,
      category,
      categoryId: rawCategoryId,
      tagIds,
      tags,
    } = body;

    let normalizedPublishedAt: string | null | undefined;
    try {
      normalizedPublishedAt = normalizePublishedAt(publishedAt);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid publishedAt';
      return NextResponse.json({ error: message }, { status: 400 });
    }

    let resolvedCategoryId: string | null | undefined;
    if (rawCategoryId !== undefined) {
      resolvedCategoryId = rawCategoryId === null || rawCategoryId === '' ? null : rawCategoryId;
    } else if (category !== undefined) {
      const publicCaller = await getPublicCaller();
      resolvedCategoryId = await resolveCategoryId(category, () => publicCaller.category.list());
    }

    const resolvedTagIds = await resolveTagIds(prisma, { tags, tagIds });

    const updatedPost = await caller.admin.postUpdate({
      id: post.id,
      title: title || undefined,
      slug: slug || undefined,
      content: content || undefined,
      excerpt: excerpt === '' ? null : excerpt,
      coverImage: coverImage === '' ? null : coverImage,
      status: status || undefined,
      publishedAt: normalizedPublishedAt,
      categoryId: resolvedCategoryId,
      tagIds: resolvedTagIds,
    });

    return NextResponse.json({ success: true, data: updatedPost });
  } catch (error: any) {
    console.error(`REST PUT /posts/${id} error:`, error);
    if (error instanceof TRPCError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: RouteParams) {
  const { id } = await params;
  const authResult = await authenticateRequest(req);
  if (!authResult) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { caller } = authResult;

  try {
    const post = await findPostByIdOrSlug(id);
    if (!post) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const deletedPost = await caller.admin.postDelete({
      id: post.id,
    });

    return NextResponse.json({ success: true, data: deletedPost });
  } catch (error: any) {
    console.error(`REST DELETE /posts/${id} error:`, error);
    if (error instanceof TRPCError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
