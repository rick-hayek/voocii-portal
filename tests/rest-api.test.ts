import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TagLookupClient } from '../apps/web/src/lib/post-api-helpers';
import {
  normalizePublishedAt,
  resolveCategoryId,
  resolveTagIds,
  slugifyTag,
} from '../apps/web/src/lib/post-api-helpers';

const WEB_SRC = path.resolve(__dirname, '../apps/web/src');

describe('REST API — File Structure', () => {
  it('api-auth helper exists', () => {
    expect(fs.existsSync(path.join(WEB_SRC, 'lib/api-auth.ts'))).toBe(true);
  });

  it('posts API endpoints exist', () => {
    expect(fs.existsSync(path.join(WEB_SRC, 'app/api/v1/posts/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(WEB_SRC, 'app/api/v1/posts/[id]/route.ts'))).toBe(true);
  });

  it('categories API endpoints exist', () => {
    expect(fs.existsSync(path.join(WEB_SRC, 'app/api/v1/categories/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(WEB_SRC, 'app/api/v1/categories/[id]/route.ts'))).toBe(true);
  });
});

describe('REST API — Posts Endpoint Exports', () => {
  it('posts/route.ts exports GET and POST', () => {
    const content = fs.readFileSync(path.join(WEB_SRC, 'app/api/v1/posts/route.ts'), 'utf-8');
    expect(content).toContain('export async function GET');
    expect(content).toContain('export async function POST');
  });

  it('posts/[id]/route.ts exports GET, PUT, and DELETE', () => {
    const content = fs.readFileSync(path.join(WEB_SRC, 'app/api/v1/posts/[id]/route.ts'), 'utf-8');
    expect(content).toContain('export async function GET');
    expect(content).toContain('export async function PUT');
    expect(content).toContain('export async function DELETE');
  });
});

describe('REST API — Categories Endpoint Exports', () => {
  it('categories/route.ts exports GET and POST', () => {
    const content = fs.readFileSync(path.join(WEB_SRC, 'app/api/v1/categories/route.ts'), 'utf-8');
    expect(content).toContain('export async function GET');
    expect(content).toContain('export async function POST');
  });

  it('categories/[id]/route.ts exports PUT and DELETE', () => {
    const content = fs.readFileSync(
      path.join(WEB_SRC, 'app/api/v1/categories/[id]/route.ts'),
      'utf-8',
    );
    expect(content).toContain('export async function PUT');
    expect(content).toContain('export async function DELETE');
  });
});

describe('REST API — Post API Helpers', () => {
  it('slugifyTag normalizes ASCII, punctuation, and preserves CJK characters', () => {
    expect(slugifyTag('Next.js')).toBe('nextjs');
    expect(slugifyTag('AI Agent')).toBe('ai-agent');
    expect(slugifyTag('架构设计')).toBe('架构设计');
  });

  it('normalizePublishedAt handles YYYY-MM-DD, ISO strings, null, and invalid dates', () => {
    expect(normalizePublishedAt(undefined)).toBeUndefined();
    expect(normalizePublishedAt(null)).toBeNull();
    expect(normalizePublishedAt('')).toBeNull();
    expect(normalizePublishedAt('2026-11-29')).toBe('2026-11-29T00:00:00.000Z');
    expect(normalizePublishedAt('2026-11-29T10:00:00+08:00')).toBe('2026-11-29T02:00:00.000Z');
    expect(() => normalizePublishedAt('not-a-date')).toThrow(/Invalid publishedAt/);
  });

  it('resolveCategoryId matches id, slug, name, and name_en case-insensitively', async () => {
    const listCategories = async () => [
      { id: 'cat_1', name: '技术', name_en: 'Tech', slug: 'tech' },
      { id: 'cat_2', name: '随笔', name_en: 'Essays', slug: 'essays' },
    ];

    expect(await resolveCategoryId(undefined, listCategories)).toBeUndefined();
    expect(await resolveCategoryId(null, listCategories)).toBeNull();
    expect(await resolveCategoryId('', listCategories)).toBeNull();
    expect(await resolveCategoryId('cat_1', listCategories)).toBe('cat_1');
    expect(await resolveCategoryId('TECH', listCategories)).toBe('cat_1');
    expect(await resolveCategoryId('随笔', listCategories)).toBe('cat_2');
    expect(await resolveCategoryId('essays', listCategories)).toBe('cat_2');
    expect(await resolveCategoryId('unknown', listCategories)).toBeNull();
  });

  it('resolveTagIds finds existing tags, creates missing ones, and merges tagIds', async () => {
    const store = new Map<string, { id: string; name: string; slug: string }>([
      ['nextjs', { id: 'tag_next', name: 'Next.js', slug: 'nextjs' }],
    ]);

    const mockPrisma: TagLookupClient = {
      tag: {
        findFirst: async ({ where }) => {
          for (const cond of where.OR) {
            if ('slug' in cond && store.has(cond.slug)) {
              return { id: store.get(cond.slug)!.id };
            }
            if ('name' in cond && cond.name?.equals) {
              for (const t of store.values()) {
                if (t.name.toLowerCase() === cond.name.equals.toLowerCase()) {
                  return { id: t.id };
                }
              }
            }
            if ('id' in cond) {
              for (const t of store.values()) {
                if (t.id === cond.id) return { id: t.id };
              }
            }
          }
          return null;
        },
        create: async ({ data }) => {
          const created = { id: `tag_${store.size + 1}`, ...data };
          store.set(data.slug, created);
          return { id: created.id };
        },
      },
    };

    expect(await resolveTagIds(mockPrisma, {})).toBeUndefined();

    const resolved = await resolveTagIds(mockPrisma, {
      tags: ['Next.js', 'GitHub Actions'],
      tagIds: ['tag_next', 'tag_custom'],
    });
    expect(resolved).toEqual(['tag_next', 'tag_custom', 'tag_2']);
    expect(store.get('github-actions')?.name).toBe('GitHub Actions');
  });
});
