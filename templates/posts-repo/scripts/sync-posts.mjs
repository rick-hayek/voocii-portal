import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ZERO_SHA = '0000000000000000000000000000000000000000';

const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
};

/**
 * Loads key=value pairs from a local .env file without overriding existing env vars.
 */
export function loadLocalEnv(envFilePath) {
  if (!fs.existsSync(envFilePath)) return;
  const lines = fs.readFileSync(envFilePath, 'utf-8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

/**
 * Parses a YAML scalar value into string, boolean, or inline string array.
 */
function parseYamlScalar(rawValue) {
  const trimmed = rawValue.trim();
  if (!trimmed) return '';

  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null' || trimmed === '~') return null;

  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    const items = [];
    let current = '';
    let quote = null;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (quote) {
        if (ch === quote && inner[i - 1] !== '\\') {
          quote = null;
        } else {
          current += ch;
        }
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ',') {
        const cleaned = current.trim();
        if (cleaned) items.push(cleaned);
        current = '';
      } else {
        current += ch;
      }
    }
    const last = current.trim();
    if (last) items.push(last);
    return items;
  }

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    const inner = trimmed.slice(1, -1);
    return trimmed.startsWith('"')
      ? inner.replace(/\\"/g, '"').replace(/\\n/g, '\n')
      : inner.replace(/''/g, "'");
  }

  // Strip trailing inline comment preceded by whitespace
  const commentIdx = trimmed.search(/\s+#/);
  if (commentIdx !== -1) {
    return trimmed.slice(0, commentIdx).trim();
  }

  return trimmed;
}

/**
 * Parses YAML frontmatter from Markdown text with zero external dependencies.
 */
export function parseFrontmatter(raw) {
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { data: {}, body: normalized };
  }

  const endMarkerIdx = normalized.indexOf('\n---', 4);
  if (endMarkerIdx === -1) {
    return { data: {}, body: normalized };
  }

  const afterEndIdx = endMarkerIdx + 4;
  const nextChar = normalized[afterEndIdx];
  if (nextChar !== undefined && nextChar !== '\n') {
    return { data: {}, body: normalized };
  }

  const yamlBlock = normalized.slice(4, endMarkerIdx);
  const body = normalized.slice(nextChar === '\n' ? afterEndIdx + 1 : afterEndIdx);
  const lines = yamlBlock.split('\n');
  const data = {};

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      i++;
      continue;
    }

    const keyMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!keyMatch) {
      i++;
      continue;
    }

    const [, key, rawVal] = keyMatch;

    // Multi-line block scalar (| or >)
    if (rawVal === '|' || rawVal === '>') {
      const fold = rawVal === '>';
      const blockLines = [];
      let blockIndent = null;
      i++;
      while (i < lines.length) {
        const nextLine = lines[i];
        if (!nextLine.trim()) {
          blockLines.push('');
          i++;
          continue;
        }
        const indentMatch = nextLine.match(/^(\s+)/);
        if (!indentMatch) break;
        if (blockIndent === null) {
          blockIndent = indentMatch[1].length;
        }
        if (indentMatch[1].length < blockIndent) break;
        blockLines.push(nextLine.slice(blockIndent));
        i++;
      }
      data[key] = fold
        ? blockLines.join(' ').replace(/\s+/g, ' ').trim()
        : blockLines.join('\n').trimEnd();
      continue;
    }

    // Empty value followed by YAML list items (- item)
    if (rawVal === '') {
      const listItems = [];
      let j = i + 1;
      while (j < lines.length) {
        const itemLine = lines[j];
        const itemTrimmed = itemLine.trim();
        if (!itemTrimmed || itemTrimmed.startsWith('#')) {
          j++;
          continue;
        }
        const listMatch = itemLine.match(/^\s*-\s+(.+)$/);
        if (!listMatch) break;
        const parsedItem = parseYamlScalar(listMatch[1]);
        if (parsedItem !== null && parsedItem !== '') {
          listItems.push(String(parsedItem));
        }
        j++;
      }
      if (listItems.length > 0) {
        data[key] = listItems;
        i = j;
        continue;
      }
      data[key] = '';
      i++;
      continue;
    }

    data[key] = parseYamlScalar(rawVal);
    i++;
  }

  return { data, body };
}

/**
 * Derives a post slug from frontmatter or file path (stripping leading YYYYMMDD- / YYYY-MM-DD-).
 */
export function deriveSlug(filePath, frontmatterSlug, postsDir = 'posts') {
  if (typeof frontmatterSlug === 'string' && frontmatterSlug.trim()) {
    return frontmatterSlug.trim();
  }

  const parsed = path.parse(filePath);
  let baseName = parsed.name;
  if (/^(index|readme)$/i.test(baseName)) {
    const parentName = path.basename(parsed.dir);
    if (parentName && parentName !== '.' && parentName !== path.basename(postsDir)) {
      baseName = parentName;
    }
  }

  const withoutDate = baseName.replace(/^(?:\d{8}|\d{4}-\d{2}-\d{2})[-_]/, '');
  const slug = withoutDate
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9\u4e00-\u9fa5-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  return slug || baseName.toLowerCase();
}

/**
 * Parses a Markdown post file into structured metadata + body ready for Portal API.
 */
export function parseMarkdownPost(raw, filePath, postsDir = 'posts') {
  const { data, body } = parseFrontmatter(raw);
  const slug = deriveSlug(filePath, data.slug, postsDir);

  let title = typeof data.title === 'string' ? data.title.trim() : '';
  let content = body.trim();

  // Extract title from first H1 if omitted, and strip duplicate leading H1 matching title
  const leadingH1Match = content.match(/^#\s+(.+?)\s*(?:\n+|$)/);
  if (leadingH1Match) {
    const h1Text = leadingH1Match[1].trim();
    if (!title) {
      title = h1Text;
      if (data.keepHeading !== true) {
        content = content.slice(leadingH1Match[0].length).trim();
      }
    } else if (data.keepHeading !== true && h1Text === title) {
      content = content.slice(leadingH1Match[0].length).trim();
    }
  }

  if (!title) {
    title = slug;
  }

  let status = 'published';
  if (data.draft === true) {
    status = 'draft';
  } else if (data.status === 'draft' || data.status === 'published') {
    status = data.status;
  }

  let tags;
  if (Array.isArray(data.tags)) {
    tags = data.tags.map((t) => String(t).trim()).filter(Boolean);
  } else if (typeof data.tags === 'string') {
    tags = data.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }

  const excerptRaw = data.excerpt ?? data.description ?? data.summary;
  const excerpt =
    typeof excerptRaw === 'string' && excerptRaw.trim() ? excerptRaw.trim() : undefined;

  const coverRaw = data.coverImage ?? data.cover;
  const coverImage = typeof coverRaw === 'string' && coverRaw.trim() ? coverRaw.trim() : undefined;

  const publishedRaw = data.publishedAt ?? data.date;
  const publishedAt =
    typeof publishedRaw === 'string' && publishedRaw.trim() ? publishedRaw.trim() : undefined;

  const category =
    typeof data.category === 'string' && data.category.trim() ? data.category.trim() : undefined;

  return {
    title,
    slug,
    content,
    excerpt,
    coverImage,
    status,
    publishedAt,
    category,
    tags,
  };
}

/**
 * Checks whether a reference is a local file path (not http/https/data/root-relative /uploads/).
 */
export function isLocalRelativeAsset(ref) {
  if (!ref || typeof ref !== 'string') return false;
  const trimmed = ref.trim();
  if (!trimmed) return false;
  if (/^(https?:)?\/\//i.test(trimmed) || trimmed.startsWith('data:') || trimmed.startsWith('#')) {
    return false;
  }
  if (trimmed.startsWith('/uploads/')) {
    return false;
  }
  return true;
}

/**
 * Resolves a local asset reference safely inside repoRoot.
 */
function resolveAssetPath(assetRef, markdownFilePath, repoRoot) {
  const cleanRef = assetRef.split(/[?#]/)[0].trim();
  const baseDir = cleanRef.startsWith('/')
    ? repoRoot
    : path.dirname(path.resolve(repoRoot, markdownFilePath));
  const resolved = path.resolve(baseDir, cleanRef.startsWith('/') ? cleanRef.slice(1) : cleanRef);
  const absRoot = path.resolve(repoRoot);
  if (!resolved.startsWith(absRoot + path.sep) && resolved !== absRoot) {
    throw new Error(`Asset path escapes repository root: ${assetRef}`);
  }
  return resolved;
}

/**
 * Uploads local images referenced in coverImage or Markdown/HTML body and rewrites their URLs.
 */
export async function rewriteAndUploadImages(post, markdownFilePath, options) {
  const { repoRoot, uploadAsset, uploadedCache } = options;

  const ensureUploaded = async (rawRef) => {
    if (!isLocalRelativeAsset(rawRef)) return rawRef;
    const absPath = resolveAssetPath(rawRef, markdownFilePath, repoRoot);
    if (!fs.existsSync(absPath)) {
      throw new Error(`Referenced image not found: "${rawRef}" (resolved to ${absPath})`);
    }
    if (uploadedCache.has(absPath)) {
      return uploadedCache.get(absPath);
    }

    const buffer = fs.readFileSync(absPath);
    const hash12 = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 12);
    const parsed = path.parse(absPath);
    const ext = parsed.ext.toLowerCase();
    const mimeType = MIME_TYPES[ext] || 'application/octet-stream';
    const uploadFilename = `post-${hash12}-${parsed.name}${ext}`;

    if (uploadedCache.has(uploadFilename)) {
      const cachedUrl = uploadedCache.get(uploadFilename);
      uploadedCache.set(absPath, cachedUrl);
      return cachedUrl;
    }

    const url = await uploadAsset({
      filename: uploadFilename,
      mimeType,
      fileData: buffer.toString('base64'),
      sourcePath: absPath,
    });
    uploadedCache.set(absPath, url);
    uploadedCache.set(uploadFilename, url);
    return url;
  };

  let coverImage = post.coverImage;
  if (coverImage) {
    coverImage = await ensureUploaded(coverImage);
  }

  // Mask fenced code blocks and inline code spans so example syntax in tutorials isn't treated as assets
  const codePlaceholders = [];
  const maskTokenPrefix = `PORTAL_CODE_MASK_${crypto.randomBytes(6).toString('hex')}`;
  const maskCode = (segment) => {
    const token = `__${maskTokenPrefix}_${codePlaceholders.length}__`;
    codePlaceholders.push(segment);
    return token;
  };

  let content = post.content
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, maskCode)
    .replace(/(`+)([^\n`]|[^`\n][\s\S]*?[^`\n])\1/g, maskCode);

  // Rewrite Markdown images: ![alt](url) or ![alt](<url> "title")
  const mdImgRegex = /!\[([^\]]*)\]\((<[^>]+>|[^)\s]+)(\s+"[^"]*")?\)/g;
  const mdMatches = [...content.matchAll(mdImgRegex)];
  for (const match of mdMatches) {
    const [fullMatch, alt, rawTarget, titlePart = ''] = match;
    const cleanTarget =
      rawTarget.startsWith('<') && rawTarget.endsWith('>') ? rawTarget.slice(1, -1) : rawTarget;
    if (!isLocalRelativeAsset(cleanTarget)) continue;
    const uploadedUrl = await ensureUploaded(cleanTarget);
    content = content.replace(fullMatch, `![${alt}](${uploadedUrl}${titlePart})`);
  }

  // Rewrite HTML <img src="..."> tags
  const htmlImgRegex = /(<img\b[^>]*?\bsrc=["'])([^"']+)(["'][^>]*>)/gi;
  const htmlMatches = [...content.matchAll(htmlImgRegex)];
  for (const match of htmlMatches) {
    const [fullMatch, prefix, srcVal, suffix] = match;
    if (!isLocalRelativeAsset(srcVal)) continue;
    const uploadedUrl = await ensureUploaded(srcVal);
    content = content.replace(fullMatch, `${prefix}${uploadedUrl}${suffix}`);
  }

  // Restore masked code blocks and inline code spans
  const restoreRegex = new RegExp(`__${maskTokenPrefix}_(\\d+)__`, 'g');
  content = content.replace(restoreRegex, (_m, idx) => codePlaceholders[Number(idx)]);

  return {
    ...post,
    coverImage,
    content,
  };
}

/**
 * Checks whether a relative repo path is a Markdown post under postsDir.
 */
export function isPostMarkdownPath(repoRelativePath, postsDir = 'posts') {
  const normalized = repoRelativePath.replace(/\\/g, '/').replace(/^\.\//, '');
  const prefix = `${postsDir.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')}/`;
  return normalized.startsWith(prefix) && /\.mdx?$/i.test(normalized);
}

/**
 * Parses `git diff --name-status -z` NUL-delimited output into structured change records.
 */
export function parseGitDiffNameStatus(nulOutput) {
  if (!nulOutput) return [];
  const tokens = nulOutput.split('\0').filter((t) => t.length > 0);
  const changes = [];
  let i = 0;
  while (i < tokens.length) {
    const status = tokens[i];
    if (/^[RC]\d*$/.test(status)) {
      const oldPath = tokens[i + 1];
      const newPath = tokens[i + 2];
      if (oldPath && newPath) {
        changes.push({ status: status[0], oldPath, path: newPath });
      }
      i += 3;
    } else {
      const filePath = tokens[i + 1];
      if (filePath) {
        changes.push({ status: status[0], path: filePath });
      }
      i += 2;
    }
  }
  return changes;
}

/**
 * Recursively collects all Markdown files under a directory.
 */
export function walkMarkdownFiles(dirPath, repoRoot) {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkMarkdownFiles(full, repoRoot));
    } else if (entry.isFile() && /\.mdx?$/i.test(entry.name)) {
      results.push(path.relative(repoRoot, full).replace(/\\/g, '/'));
    }
  }
  return results.sort();
}

/**
 * Resolves the list of upsert/delete operations based on CLI flags and git diff.
 */
export function resolveSyncPlan({
  repoRoot,
  postsDir = 'posts',
  syncAll = false,
  targetFile,
  beforeSha,
  afterSha = 'HEAD',
  getGitDiffNul,
  getGitFileAtRev,
}) {
  const upserts = new Set();
  const deletes = new Map(); // slug -> sourcePath

  if (targetFile) {
    const normalized = path
      .relative(repoRoot, path.resolve(repoRoot, targetFile))
      .replace(/\\/g, '/');
    if (!fs.existsSync(path.join(repoRoot, normalized))) {
      throw new Error(`Target file does not exist: ${targetFile}`);
    }
    upserts.add(normalized);
    return { upserts: Array.from(upserts), deletes: [] };
  }

  const shouldFullScan = syncAll || !beforeSha || beforeSha === ZERO_SHA;
  if (shouldFullScan) {
    for (const file of walkMarkdownFiles(path.join(repoRoot, postsDir), repoRoot)) {
      upserts.add(file);
    }
    return { upserts: Array.from(upserts), deletes: [] };
  }

  const diffOutput = getGitDiffNul(beforeSha, afterSha);
  const changes = parseGitDiffNameStatus(diffOutput);
  const changedAssets = [];

  for (const change of changes) {
    if (change.status === 'R') {
      if (isPostMarkdownPath(change.path, postsDir)) {
        upserts.add(change.path);
      }
      if (isPostMarkdownPath(change.oldPath, postsDir)) {
        const oldContent = getGitFileAtRev(beforeSha, change.oldPath);
        const oldPost = oldContent
          ? parseMarkdownPost(oldContent, change.oldPath, postsDir)
          : { slug: deriveSlug(change.oldPath, undefined, postsDir) };
        const newFull = path.join(repoRoot, change.path);
        const newSlug = fs.existsSync(newFull)
          ? parseMarkdownPost(fs.readFileSync(newFull, 'utf-8'), change.path, postsDir).slug
          : deriveSlug(change.path, undefined, postsDir);
        if (oldPost.slug !== newSlug) {
          deletes.set(oldPost.slug, change.oldPath);
        }
      }
      continue;
    }

    if (change.status === 'D') {
      if (isPostMarkdownPath(change.path, postsDir)) {
        const oldContent = getGitFileAtRev(beforeSha, change.path);
        const oldSlug = oldContent
          ? parseMarkdownPost(oldContent, change.path, postsDir).slug
          : deriveSlug(change.path, undefined, postsDir);
        deletes.set(oldSlug, change.path);
      }
      continue;
    }

    if (isPostMarkdownPath(change.path, postsDir)) {
      upserts.add(change.path);
    } else if (/\.(png|jpe?g|gif|webp|svg|avif)$/i.test(change.path)) {
      changedAssets.push(change.path);
    }
  }

  // If any asset file changed without touching its markdown post, re-sync referencing posts
  if (changedAssets.length > 0) {
    const allPosts = walkMarkdownFiles(path.join(repoRoot, postsDir), repoRoot);
    for (const postPath of allPosts) {
      if (upserts.has(postPath)) continue;
      const raw = fs.readFileSync(path.join(repoRoot, postPath), 'utf-8');
      for (const assetRel of changedAssets) {
        const assetName = path.basename(assetRel);
        if (raw.includes(assetName)) {
          upserts.add(postPath);
          break;
        }
      }
    }
  }

  // Ensure a deleted slug is not simultaneously being recreated by another file
  for (const postPath of upserts) {
    const full = path.join(repoRoot, postPath);
    if (fs.existsSync(full)) {
      const parsed = parseMarkdownPost(fs.readFileSync(full, 'utf-8'), postPath, postsDir);
      deletes.delete(parsed.slug);
    }
  }

  return {
    upserts: Array.from(upserts),
    deletes: Array.from(deletes.entries()).map(([slug, filePath]) => ({ slug, filePath })),
  };
}

/**
 * Creates a REST API client bound to PORTAL_URL and ADMIN_API_KEY.
 */
export function createPortalClient({ portalUrl, apiKey, dryRun = false }) {
  const baseUrl = portalUrl.replace(/\/+$/, '');
  const headers = {
    'Content-Type': 'application/json',
    'x-api-key': apiKey,
  };

  async function requestJson(urlPath, init = {}) {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      ...init,
      headers: {
        ...headers,
        ...init.headers,
      },
    });
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    return { status: res.status, ok: res.ok, data: json };
  }

  return {
    async uploadAsset({ filename, mimeType, fileData, sourcePath }) {
      if (dryRun) {
        console.log(`[dry-run] Would upload image ${sourcePath} -> ${filename}`);
        return `[dry-run:${filename}]`;
      }
      const res = await requestJson('/api/v1/upload', {
        method: 'POST',
        body: JSON.stringify({
          filename,
          mimeType,
          fileData,
          deduplicate: true,
        }),
      });
      if (!res.ok || !res.data?.data?.url) {
        throw new Error(`Image upload failed (${res.status}): ${JSON.stringify(res.data)}`);
      }
      return res.data.data.url;
    },

    async upsertPost(payload) {
      const encodedSlug = encodeURIComponent(payload.slug);
      if (dryRun) {
        console.log(
          `[dry-run] Would upsert post "${payload.slug}" (status=${payload.status}, title="${payload.title}")`,
        );
        return { action: 'dry-run', slug: payload.slug };
      }

      const existing = await requestJson(`/api/v1/posts/${encodedSlug}`, { method: 'GET' });
      if (existing.status === 404) {
        const created = await requestJson('/api/v1/posts', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (!created.ok) {
          throw new Error(
            `Create post "${payload.slug}" failed (${created.status}): ${JSON.stringify(created.data)}`,
          );
        }
        return { action: 'created', slug: payload.slug, data: created.data };
      }

      if (!existing.ok) {
        throw new Error(
          `Lookup post "${payload.slug}" failed (${existing.status}): ${JSON.stringify(existing.data)}`,
        );
      }

      const updated = await requestJson(`/api/v1/posts/${encodedSlug}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: payload.title,
          slug: payload.slug,
          content: payload.content,
          excerpt: payload.excerpt ?? null,
          coverImage: payload.coverImage ?? null,
          status: payload.status,
          ...(payload.publishedAt ? { publishedAt: payload.publishedAt } : {}),
          category: payload.category ?? null,
          tags: payload.tags ?? [],
        }),
      });
      if (!updated.ok) {
        throw new Error(
          `Update post "${payload.slug}" failed (${updated.status}): ${JSON.stringify(updated.data)}`,
        );
      }
      return { action: 'updated', slug: payload.slug, data: updated.data };
    },

    async handleDeletedPost(slug, deleteMode = 'draft') {
      if (deleteMode === 'ignore') {
        console.log(`[skip] Post "${slug}" deleted in Git, DELETE_MODE=ignore`);
        return { action: 'ignored', slug };
      }
      if (dryRun) {
        console.log(`[dry-run] Would ${deleteMode} deleted post "${slug}"`);
        return { action: 'dry-run', slug };
      }

      const encodedSlug = encodeURIComponent(slug);
      const existing = await requestJson(`/api/v1/posts/${encodedSlug}`, { method: 'GET' });
      if (existing.status === 404) {
        console.log(`[skip] Post "${slug}" does not exist remotely`);
        return { action: 'not-found', slug };
      }
      if (!existing.ok) {
        throw new Error(
          `Lookup deleted post "${slug}" failed (${existing.status}): ${JSON.stringify(existing.data)}`,
        );
      }

      if (deleteMode === 'delete') {
        const res = await requestJson(`/api/v1/posts/${encodedSlug}`, { method: 'DELETE' });
        if (!res.ok) {
          throw new Error(
            `Delete post "${slug}" failed (${res.status}): ${JSON.stringify(res.data)}`,
          );
        }
        return { action: 'deleted', slug };
      }

      const res = await requestJson(`/api/v1/posts/${encodedSlug}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'draft' }),
      });
      if (!res.ok) {
        throw new Error(
          `Unpublish post "${slug}" failed (${res.status}): ${JSON.stringify(res.data)}`,
        );
      }
      return { action: 'unpublished', slug };
    },
  };
}

function parseCliArgs(argv) {
  const args = {
    all: false,
    dryRun: false,
    file: undefined,
    before: process.env.GIT_BEFORE_SHA,
    after: process.env.GIT_AFTER_SHA || 'HEAD',
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--all') args.all = true;
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--file' && argv[i + 1]) args.file = argv[++i];
    else if (arg === '--before' && argv[i + 1]) args.before = argv[++i];
    else if (arg === '--after' && argv[i + 1]) args.after = argv[++i];
  }
  return args;
}

async function main() {
  const repoRoot = process.cwd();
  loadLocalEnv(path.join(repoRoot, '.env'));

  const cli = parseCliArgs(process.argv.slice(2));
  const postsDir = process.env.POSTS_DIR || 'posts';
  const deleteMode = process.env.DELETE_MODE || 'draft';
  const portalUrl = process.env.PORTAL_URL || '';
  const apiKey = process.env.ADMIN_API_KEY || '';

  if (!cli.dryRun && (!portalUrl || !apiKey)) {
    throw new Error('Missing required environment variables: PORTAL_URL and ADMIN_API_KEY');
  }

  const plan = resolveSyncPlan({
    repoRoot,
    postsDir,
    syncAll: cli.all,
    targetFile: cli.file,
    beforeSha: cli.before,
    afterSha: cli.after,
    getGitDiffNul: (before, after) =>
      execFileSync('git', ['diff', '--name-status', '-z', before, after], {
        cwd: repoRoot,
        encoding: 'utf-8',
      }),
    getGitFileAtRev: (rev, filePath) => {
      try {
        return execFileSync('git', ['show', `${rev}:${filePath}`], {
          cwd: repoRoot,
          encoding: 'utf-8',
        });
      } catch {
        return null;
      }
    },
  });

  if (plan.upserts.length === 0 && plan.deletes.length === 0) {
    console.log('No blog post changes detected. Nothing to sync.');
    return;
  }

  console.log(
    `Sync plan: ${plan.upserts.length} upsert(s), ${plan.deletes.length} removal(s) (deleteMode=${deleteMode}, dryRun=${cli.dryRun})`,
  );

  const client = createPortalClient({ portalUrl, apiKey, dryRun: cli.dryRun });
  const uploadedCache = new Map();

  for (const relPath of plan.upserts) {
    const absPath = path.join(repoRoot, relPath);
    const raw = fs.readFileSync(absPath, 'utf-8');
    const parsed = parseMarkdownPost(raw, relPath, postsDir);

    if (!parsed.content) {
      throw new Error(`Post "${relPath}" has empty Markdown body`);
    }

    const prepared = await rewriteAndUploadImages(parsed, relPath, {
      repoRoot,
      uploadAsset: client.uploadAsset,
      uploadedCache,
    });

    const result = await client.upsertPost(prepared);
    console.log(`[${result.action}] ${relPath} -> slug="${prepared.slug}"`);
  }

  for (const item of plan.deletes) {
    const result = await client.handleDeletedPost(item.slug, deleteMode);
    console.log(`[${result.action}] removed ${item.filePath} -> slug="${item.slug}"`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error('Sync failed:', err.message);
    process.exit(1);
  });
}
