import { toJsxRuntime } from 'hast-util-to-jsx-runtime';
import type React from 'react';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import rehypeRaw from 'rehype-raw';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { CodeBlock } from '@/components/blog/CodeBlock';
import { sanitizeMdxContent } from '@/lib/mdx-sanitizer';
import rehypeSanitizeHtmlAttrs from '@/lib/rehype-sanitize-html-attrs';

type PluggableList = any[];

interface SafeMDXRemoteProps {
  source: string;
  components?: Record<string, React.ComponentType<any>>;
  options?: {
    mdxOptions?: {
      remarkPlugins?: PluggableList;
      rehypePlugins?: PluggableList;
      [key: string]: any;
    };
    [key: string]: any;
  };
  knownComponents?: string[];
}

function normalizeCustomComponentTags(markdown: string, componentNames: string[]): string {
  if (componentNames.length === 0 || !markdown.includes('<')) return markdown;

  let result = markdown;
  for (const name of componentNames) {
    // rehype-raw follows HTML5 parsing rules where custom self-closing tags like <AdSense />
    // are not void elements and would swallow following siblings. Expand them explicitly.
    // Standalone lines are wrapped in <div> so block-level components (like AdSense) don't nest inside <p>.
    const lower = name.toLowerCase();
    const standaloneSelfClosing = new RegExp(`^([ \\t]*)<${name}(\\s[^>]*)?\\s*/>[ \\t]*$`, 'gm');
    result = result.replace(standaloneSelfClosing, `$1<div><${lower}$2></${lower}></div>`);
    const selfClosingRegex = new RegExp(`<${name}(\\s[^>]*)?\\s*/>`, 'g');
    result = result.replace(selfClosingRegex, `<${lower}$1></${lower}>`);
  }
  return result;
}

/**
 * Runtime-safe Markdown/HTML renderer without `eval()` or `new Function()`.
 * Replaces `next-mdx-remote/rsc` (which calls `Reflect.construct(Function, ...)`)
 * so rendering works identically on Cloudflare Workers (`workerd`), Vercel, and Node.js.
 */
export async function SafeMDXRemote({
  source,
  components = {},
  options = {},
  knownComponents = [],
}: SafeMDXRemoteProps) {
  const componentKeys = components && typeof components === 'object' ? Object.keys(components) : [];
  const activeComponents = [
    ...componentKeys,
    ...knownComponents,
    'AdSense',
    'CustomBlockquote',
    'MathRenderer',
    'MermaidRenderer',
  ];

  const sourceStr = typeof source === 'string' ? source : String(source ?? '');

  // Tier 1: Intelligent sanitization before parsing
  const sanitizedSource = normalizeCustomComponentTags(
    sanitizeMdxContent(sourceStr, activeComponents),
    componentKeys,
  );

  const defaultComponents: Record<string, React.ComponentType<any>> = {
    pre: CodeBlock,
    a: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => {
      const isExternal = href?.startsWith('http://') || href?.startsWith('https://');
      if (isExternal) {
        return (
          <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
            {children}
          </a>
        );
      }
      return (
        <a href={href} {...props}>
          {children}
        </a>
      );
    },
  };

  // Map both original component names and lowercase equivalents (rehype-raw lowercases tag names)
  const mergedComponents: Record<string, React.ComponentType<any>> = {
    ...defaultComponents,
  };
  for (const [key, comp] of Object.entries(components)) {
    mergedComponents[key] = comp;
    mergedComponents[key.toLowerCase()] = comp;
  }

  const userRemarkPlugins = options?.mdxOptions?.remarkPlugins || [];
  const userRehypePlugins = options?.mdxOptions?.rehypePlugins || [];

  try {
    const processor = unified().use(remarkParse);
    for (const plugin of userRemarkPlugins) {
      if (Array.isArray(plugin)) {
        processor.use(plugin[0], plugin[1]);
      } else {
        processor.use(plugin);
      }
    }

    processor.use(remarkRehype, { allowDangerousHtml: true });
    processor.use(rehypeRaw);
    processor.use(rehypeSanitizeHtmlAttrs);

    for (const plugin of userRehypePlugins) {
      if (Array.isArray(plugin)) {
        processor.use(plugin[0], plugin[1]);
      } else {
        processor.use(plugin);
      }
    }

    const mdast = processor.parse(sanitizedSource);
    const hast = await processor.run(mdast);

    return toJsxRuntime(hast as any, {
      Fragment,
      jsx,
      jsxs,
      components: mergedComponents,
      ignoreInvalidStyle: true,
    });
  } catch (err) {
    console.error('[SafeMDXRemote] Markdown rendering error:', err);

    // Fallback: Safe text rendering guarantee (0% chance of 500 error)
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-4 text-[var(--portal-color-text)] dark:border-amber-900/50 dark:bg-amber-950/20">
        <p className="mb-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
          内容容错预览 (MDX 语法降级模式)
        </p>
        <pre className="whitespace-pre-wrap font-mono text-sm leading-relaxed text-[var(--portal-color-text)]">
          {sourceStr}
        </pre>
      </div>
    );
  }
}
