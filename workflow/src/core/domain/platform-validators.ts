export interface LengthValidationResult {
  length: number;
  maxLength: number;
  remaining: number;
  valid: boolean;
}

/**
 * Validate X.com post character limit (280 chars).
 */
export function validateXPostLength(text: string, maxLength = 280): LengthValidationResult {
  const length = Array.from(text).length;
  return {
    length,
    maxLength,
    remaining: maxLength - length,
    valid: length > 0 && length <= maxLength,
  };
}

/**
 * Validate YouTube video title character limit (100 chars).
 */
export function validateYouTubeTitle(title: string, maxLength = 100): LengthValidationResult {
  const length = Array.from(title).length;
  return {
    length,
    maxLength,
    remaining: maxLength - length,
    valid: length > 0 && length <= maxLength,
  };
}

/**
 * Convert structured platform output into plain text suitable for clipboard copy.
 */
export function formatPlatformContentForCopy(platform: string, content: unknown): string {
  if (typeof content === 'string') return content;
  if (!content || typeof content !== 'object') return '';

  const record = content as Record<string, unknown>;

  if (platform === 'x') {
    const posts = Array.isArray(record.posts)
      ? record.posts.filter((p): p is string => typeof p === 'string')
      : [];
    const hashtags = Array.isArray(record.hashtags)
      ? record.hashtags.filter((h): h is string => typeof h === 'string')
      : [];
    const body = posts.join('\n\n---\n\n');
    const tagsLine = hashtags.length > 0 ? `\n\n${hashtags.join(' ')}` : '';
    return `${body}${tagsLine}`.trim();
  }

  if (platform === 'youtube') {
    const titles = Array.isArray(record.titles)
      ? record.titles.filter((t): t is string => typeof t === 'string')
      : [];
    const description = typeof record.description === 'string' ? record.description : '';
    const tags = Array.isArray(record.tags)
      ? record.tags.filter((t): t is string => typeof t === 'string')
      : [];
    const parts: string[] = [];
    if (titles.length > 0)
      parts.push(`【备选标题】\n${titles.map((t, i) => `${i + 1}. ${t}`).join('\n')}`);
    if (description) parts.push(`【视频描述】\n${description}`);
    if (tags.length > 0) parts.push(`【Tags】\n${tags.join(', ')}`);
    return parts.join('\n\n').trim();
  }

  const title =
    typeof record.title === 'string'
      ? record.title
      : typeof record.headline === 'string'
        ? record.headline
        : '';
  const body = typeof record.body === 'string' ? record.body : '';
  const hashtags = Array.isArray(record.hashtags)
    ? record.hashtags.filter((h): h is string => typeof h === 'string')
    : [];

  return [title, body, hashtags.join(' ')].filter(Boolean).join('\n\n').trim();
}
