import { prisma } from '@portal/db';
import { TRPCError } from '@trpc/server';
import { NextResponse } from 'next/server';
import { authenticateRequest, getPublicCaller } from '@/lib/api-auth';
import { normalizePublishedAt, resolveCategoryId, resolveTagIds } from '@/lib/post-api-helpers';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '10', 10);
    const categorySlug = searchParams.get('categorySlug') || undefined;
    const tagSlug = searchParams.get('tagSlug') || undefined;
    const requestedStatus = searchParams.get('status') || 'published';

    // If requesting drafts or 'all', check auth
    let status: 'published' | 'draft' = 'published';
    if (requestedStatus === 'draft') {
      const authResult = await authenticateRequest(req);
      if (!authResult) {
        return NextResponse.json({ error: 'Unauthorized to view drafts' }, { status: 401 });
      }
      status = 'draft';
    }

    const caller = await getPublicCaller();
    const result = await caller.post.list({
      page,
      limit,
      categorySlug,
      tagSlug,
      status,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('REST GET /posts error:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authResult = await authenticateRequest(req);
  if (!authResult) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { caller } = authResult;

  try {
    const body = await req.json();
    const {
      title,
      slug,
      content,
      excerpt,
      coverImage,
      status = 'draft',
      publishedAt,
      category,
      categoryId: rawCategoryId,
      tagIds,
      tags,
    } = body;

    if (!title || !slug || !content) {
      return NextResponse.json(
        { error: 'Missing required fields: title, slug, content' },
        { status: 400 },
      );
    }

    let normalizedPublishedAt: string | null | undefined;
    try {
      normalizedPublishedAt = normalizePublishedAt(publishedAt);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid publishedAt';
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const publicCaller = await getPublicCaller();
    const categoryId =
      rawCategoryId !== undefined
        ? rawCategoryId
        : await resolveCategoryId(category, () => publicCaller.category.list());
    const resolvedTagIds = (await resolveTagIds(prisma, { tags, tagIds })) ?? [];

    const post = await caller.admin.postCreate({
      title,
      slug,
      content,
      excerpt: excerpt === '' ? null : excerpt,
      coverImage: coverImage === '' ? null : coverImage,
      status,
      publishedAt: normalizedPublishedAt,
      categoryId,
      tagIds: resolvedTagIds,
    });

    return NextResponse.json({ success: true, data: post }, { status: 201 });
  } catch (error: any) {
    console.error('REST POST /posts error:', error);
    if (error instanceof TRPCError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
