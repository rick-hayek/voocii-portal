import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createPortalClient,
  deriveSlug,
  parseFrontmatter,
  parseGitDiffNameStatus,
  parseMarkdownPost,
  resolveSyncPlan,
  rewriteAndUploadImages,
} from '../templates/posts-repo/scripts/sync-posts.mjs';

const tempDirs: string[] = [];

function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-posts-sync-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Standalone Posts Repo — Frontmatter & Markdown Parsing', () => {
  it('parses YAML frontmatter scalars, inline arrays, block lists, and block scalars', () => {
    const raw = [
      '---',
      'title: "Portal: 架构指南"',
      'slug: portal-arch-guide',
      'draft: false',
      'publishedAt: 2026-11-29',
      'tags:',
      '  - Next.js',
      '  - "GitHub Actions"',
      'categories_inline: [Tech, "Cloud"]',
      'excerpt: >',
      '  第一行摘要',
      '  第二行摘要',
      '---',
      '',
      '# Portal: 架构指南',
      '',
      '正文内容',
    ].join('\n');

    const { data, body } = parseFrontmatter(raw);
    expect(data.title).toBe('Portal: 架构指南');
    expect(data.slug).toBe('portal-arch-guide');
    expect(data.draft).toBe(false);
    expect(data.publishedAt).toBe('2026-11-29');
    expect(data.tags).toEqual(['Next.js', 'GitHub Actions']);
    expect(data.categories_inline).toEqual(['Tech', 'Cloud']);
    expect(data.excerpt).toBe('第一行摘要 第二行摘要');
    expect(body).toContain('正文内容');
  });

  it('derives slug cleanly from filename or folder bundle and strips date prefix', () => {
    expect(deriveSlug('posts/20261102-Portal-Architecture-Overview.md')).toBe(
      'portal-architecture-overview',
    );
    expect(deriveSlug('posts/2026-11-29-my-first-post.mdx')).toBe('my-first-post');
    expect(deriveSlug('posts/custom-bundle/index.md')).toBe('custom-bundle');
    expect(deriveSlug('posts/any.md', 'explicit-slug')).toBe('explicit-slug');
  });

  it('extracts fallback H1 title and strips duplicate leading H1 from content', () => {
    const md = [
      '---',
      'category: tech',
      'tags: Next.js, TypeScript',
      '---',
      '',
      '# 自动提取的标题',
      '',
      '这里是正文第一段。',
    ].join('\n');

    const post = parseMarkdownPost(md, 'posts/20261129-auto-title.md');
    expect(post.title).toBe('自动提取的标题');
    expect(post.slug).toBe('auto-title');
    expect(post.status).toBe('published');
    expect(post.tags).toEqual(['Next.js', 'TypeScript']);
    expect(post.content).toBe('这里是正文第一段。');
  });

  it('respects draft: true and keepHeading: true', () => {
    const md = [
      '---',
      'title: 草稿文章',
      'draft: true',
      'keepHeading: true',
      '---',
      '',
      '# 草稿文章',
      '',
      '内容',
    ].join('\n');

    const post = parseMarkdownPost(md, 'posts/draft-post.md');
    expect(post.status).toBe('draft');
    expect(post.content).toBe('# 草稿文章\n\n内容');
  });
});

describe('Standalone Posts Repo — Image Upload & URL Rewrite', () => {
  it('uploads local coverImage and Markdown/HTML images once with content hash and rewrites URLs', async () => {
    const repoRoot = makeTempDir();
    fs.mkdirSync(path.join(repoRoot, 'posts/demo'), { recursive: true });
    fs.mkdirSync(path.join(repoRoot, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, 'posts/demo/cover.png'), Buffer.from('fake-png-1'));
    fs.writeFileSync(path.join(repoRoot, 'assets/arch.svg'), Buffer.from('<svg></svg>'));

    const uploads: Array<{ filename: string; mimeType: string }> = [];
    const prepared = await rewriteAndUploadImages(
      {
        title: 'Demo',
        slug: 'demo',
        coverImage: './cover.png',
        content: [
          '![cover](./cover.png)',
          '![arch](../../assets/arch.svg "Architecture")',
          '<img src="../../assets/arch.svg" alt="arch2" />',
          '![remote](https://example.com/external.png)',
        ].join('\n'),
      },
      'posts/demo/index.md',
      {
        repoRoot,
        uploadedCache: new Map(),
        uploadAsset: async ({ filename, mimeType }) => {
          uploads.push({ filename, mimeType });
          return `https://cdn.example.com/${filename}`;
        },
      },
    );

    expect(uploads).toHaveLength(2);
    expect(uploads[0].filename).toMatch(/^post-[0-9a-f]{12}-cover\.png$/);
    expect(uploads[0].mimeType).toBe('image/png');
    expect(uploads[1].filename).toMatch(/^post-[0-9a-f]{12}-arch\.svg$/);
    expect(uploads[1].mimeType).toBe('image/svg+xml');
    expect(prepared.coverImage).toMatch(/^https:\/\/cdn\.example\.com\/post-/);
    expect(prepared.content).toContain('![remote](https://example.com/external.png)');
    expect(prepared.content).not.toContain('./cover.png');
    expect(prepared.content).not.toContain('../../assets/arch.svg');
  });

  it('produces identical content-hash filename across different post slugs and reuses shared cache', async () => {
    const repoRoot = makeTempDir();
    fs.mkdirSync(path.join(repoRoot, 'posts'), { recursive: true });
    fs.mkdirSync(path.join(repoRoot, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, 'assets/shared.png'), Buffer.from('same-image-bytes'));

    // Separate runs (empty cache per push) still generate identical filename for different slugs
    const run1Filenames: string[] = [];
    await rewriteAndUploadImages(
      { title: 'Post A', slug: 'post-a', content: '![s](../assets/shared.png)' },
      'posts/a.md',
      {
        repoRoot,
        uploadedCache: new Map(),
        uploadAsset: async ({ filename }) => {
          run1Filenames.push(filename);
          return `https://cdn.example.com/${filename}`;
        },
      },
    );

    const run2Filenames: string[] = [];
    await rewriteAndUploadImages(
      { title: 'Post B', slug: 'post-b', content: '![s](../assets/shared.png)' },
      'posts/b.md',
      {
        repoRoot,
        uploadedCache: new Map(),
        uploadAsset: async ({ filename }) => {
          run2Filenames.push(filename);
          return `https://cdn.example.com/${filename}`;
        },
      },
    );

    expect(run1Filenames).toHaveLength(1);
    expect(run2Filenames).toEqual(run1Filenames);
    expect(run1Filenames[0]).toMatch(/^post-[0-9a-f]{12}-shared\.png$/);
  });

  it('ignores example image syntax inside inline code and fenced code blocks', async () => {
    const repoRoot = makeTempDir();
    fs.mkdirSync(path.join(repoRoot, 'posts'), { recursive: true });

    const uploadAsset = vi.fn();
    const content = [
      'Inline example `![demo](./nonexistent.png)` and `<img src="./missing.jpg" />`.',
      '',
      '```markdown',
      '![block-demo](./also-nonexistent.png)',
      '<img src="./block-missing.png" />',
      '```',
    ].join('\n');

    const prepared = await rewriteAndUploadImages(
      {
        title: 'Tutorial',
        slug: 'tutorial',
        content,
      },
      'posts/tutorial.md',
      {
        repoRoot,
        uploadedCache: new Map(),
        uploadAsset,
      },
    );

    expect(uploadAsset).not.toHaveBeenCalled();
    expect(prepared.content).toBe(content);
  });
});

describe('Standalone Posts Repo — Git Diff & Sync Plan', () => {
  it('parses NUL-delimited git diff --name-status output including renames and deletes', () => {
    const nul = [
      'A',
      'posts/new-post.md',
      'M',
      'posts/edited.md',
      'R100',
      'posts/old-name.md',
      'posts/new-name.md',
      'D',
      'posts/removed.md',
      '',
    ].join('\0');

    expect(parseGitDiffNameStatus(nul)).toEqual([
      { status: 'A', path: 'posts/new-post.md' },
      { status: 'M', path: 'posts/edited.md' },
      { status: 'R', oldPath: 'posts/old-name.md', path: 'posts/new-name.md' },
      { status: 'D', path: 'posts/removed.md' },
    ]);
  });

  it('builds incremental plan handling modified posts, deleted slugs from git history, and changed assets', () => {
    const repoRoot = makeTempDir();
    fs.mkdirSync(path.join(repoRoot, 'posts'), { recursive: true });
    fs.mkdirSync(path.join(repoRoot, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, 'posts/edited.md'), '---\ntitle: Edited\n---\nBody');
    fs.writeFileSync(
      path.join(repoRoot, 'posts/asset-user.md'),
      '---\ntitle: Asset User\n---\n![img](../assets/diagram.png)',
    );

    const diffNul = [
      'M',
      'posts/edited.md',
      'M',
      'assets/diagram.png',
      'D',
      'posts/removed.md',
      '',
    ].join('\0');

    const plan = resolveSyncPlan({
      repoRoot,
      beforeSha: 'abc123',
      afterSha: 'def456',
      getGitDiffNul: () => diffNul,
      getGitFileAtRev: (_rev, filePath) => {
        if (filePath === 'posts/removed.md') {
          return '---\ntitle: Old\nslug: custom-removed-slug\n---\nOld body';
        }
        return null;
      },
    });

    expect(plan.upserts).toEqual(['posts/edited.md', 'posts/asset-user.md']);
    expect(plan.deletes).toEqual([{ slug: 'custom-removed-slug', filePath: 'posts/removed.md' }]);
  });

  it('performs full scan on initial push (zero SHA)', () => {
    const repoRoot = makeTempDir();
    fs.mkdirSync(path.join(repoRoot, 'posts/2026'), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, 'posts/a.md'), '# A\ncontent');
    fs.writeFileSync(path.join(repoRoot, 'posts/2026/b.mdx'), '# B\ncontent');

    const plan = resolveSyncPlan({
      repoRoot,
      beforeSha: '0000000000000000000000000000000000000000',
      getGitDiffNul: () => {
        throw new Error('Should not run git diff on initial push');
      },
      getGitFileAtRev: () => null,
    });

    expect(plan.upserts).toEqual(['posts/2026/b.mdx', 'posts/a.md']);
    expect(plan.deletes).toEqual([]);
  });
});

describe('Standalone Posts Repo — Portal REST Client', () => {
  it('creates when GET returns 404, updates when GET returns 200, and unpublishes on deleteMode=draft', async () => {
    const calls: Array<{ url: string; method: string; body?: unknown }> = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const method = init?.method || 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method, body });

      if (method === 'GET' && url.endsWith('/api/v1/posts/new-slug')) {
        return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
      }
      if (method === 'GET' && url.endsWith('/api/v1/posts/existing-slug')) {
        return new Response(JSON.stringify({ id: 'post_1', slug: 'existing-slug' }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ success: true, data: { id: 'post_1' } }), {
        status: 200,
      });
    });

    const client = createPortalClient({
      portalUrl: 'https://portal.example.com/',
      apiKey: 'secret-key',
    });

    const createRes = await client.upsertPost({
      title: 'New Post',
      slug: 'new-slug',
      content: 'Body',
      status: 'published',
    });
    expect(createRes.action).toBe('created');

    const updateRes = await client.upsertPost({
      title: 'Existing Post',
      slug: 'existing-slug',
      content: 'Updated',
      status: 'published',
    });
    expect(updateRes.action).toBe('updated');

    const deleteRes = await client.handleDeletedPost('existing-slug', 'draft');
    expect(deleteRes.action).toBe('unpublished');

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET https://portal.example.com/api/v1/posts/new-slug',
      'POST https://portal.example.com/api/v1/posts',
      'GET https://portal.example.com/api/v1/posts/existing-slug',
      'PUT https://portal.example.com/api/v1/posts/existing-slug',
      'GET https://portal.example.com/api/v1/posts/existing-slug',
      'PUT https://portal.example.com/api/v1/posts/existing-slug',
    ]);
  });
});
