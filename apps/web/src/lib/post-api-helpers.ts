export interface CategoryCandidate {
  id: string;
  name: string;
  name_en?: string | null;
  slug: string;
}

export interface TagLookupClient {
  tag: {
    findFirst: (args: {
      where: {
        OR: Array<
          { id: string } | { slug: string } | { name: { equals: string; mode: 'insensitive' } }
        >;
      };
      select?: { id: true };
    }) => Promise<{ id: string } | null>;
    create: (args: {
      data: { name: string; slug: string };
      select?: { id: true };
    }) => Promise<{ id: string }>;
  };
}

/**
 * Generates a URL-safe slug for a tag name while preserving CJK characters.
 */
export function slugifyTag(name: string): string {
  const normalized = name
    .toLowerCase()
    .trim()
    .replace(/\./g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return normalized || encodeURIComponent(name.trim().toLowerCase());
}

/**
 * Normalizes publishedAt input (ISO datetime, YYYY-MM-DD, Date, or null) to ISO string or null.
 */
export function normalizePublishedAt(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error('Invalid publishedAt date');
    }
    return value.toISOString();
  }

  if (typeof value !== 'string') {
    throw new Error('Invalid publishedAt value');
  }

  const trimmed = value.trim();
  if (!trimmed) return null;

  const isoInput = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T00:00:00.000Z` : trimmed;
  const parsed = new Date(isoInput);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid publishedAt date format: "${trimmed}"`);
  }

  return parsed.toISOString();
}

/**
 * Resolves a category identifier (id, slug, name, or name_en) to a Category ID.
 * Returns undefined when omitted, null when empty or unmatched.
 */
export async function resolveCategoryId(
  category: string | null | undefined,
  listCategories: () => Promise<CategoryCandidate[]>,
): Promise<string | null | undefined> {
  if (category === undefined) return undefined;
  if (category === null) return null;

  const trimmed = category.trim();
  if (!trimmed) return null;

  const categories = await listCategories();
  const exact = categories.find(
    (c) => c.id === trimmed || c.slug === trimmed || c.name === trimmed || c.name_en === trimmed,
  );
  if (exact) return exact.id;

  const lower = trimmed.toLowerCase();
  const insensitive = categories.find(
    (c) =>
      c.slug.toLowerCase() === lower ||
      c.name.toLowerCase() === lower ||
      (c.name_en ? c.name_en.toLowerCase() === lower : false),
  );
  return insensitive?.id ?? null;
}

/**
 * Resolves tagIds and/or tag names/slugs into a deduplicated list of Tag IDs.
 * Automatically creates missing tags when `tags` names are provided.
 */
export async function resolveTagIds(
  prismaClient: TagLookupClient,
  options: { tags?: unknown; tagIds?: unknown },
): Promise<string[] | undefined> {
  const { tags, tagIds } = options;
  if (tags === undefined && tagIds === undefined) {
    return undefined;
  }

  const resolved = new Set<string>();

  if (Array.isArray(tagIds)) {
    for (const id of tagIds) {
      if (typeof id === 'string' && id.trim()) {
        resolved.add(id.trim());
      }
    }
  }

  if (Array.isArray(tags)) {
    for (const rawTag of tags) {
      if (typeof rawTag !== 'string') continue;
      const cleanName = rawTag.trim();
      if (!cleanName) continue;

      const slug = slugifyTag(cleanName);
      const findExisting = () =>
        prismaClient.tag.findFirst({
          where: {
            OR: [{ id: cleanName }, { slug }, { name: { equals: cleanName, mode: 'insensitive' } }],
          },
          select: { id: true },
        });

      let tag = await findExisting();
      if (!tag) {
        try {
          tag = await prismaClient.tag.create({
            data: { name: cleanName, slug },
            select: { id: true },
          });
        } catch {
          tag = await findExisting();
        }
      }

      if (tag) {
        resolved.add(tag.id);
      }
    }
  }

  return Array.from(resolved);
}
