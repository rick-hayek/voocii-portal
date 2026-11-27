import type { ChatContentPart, ChatMessage } from '../ports/ai-gateway';

export interface PromptTemplateInput {
  name?: string | null;
  formatType?: string | null;
  scenarioType?: string | null;
  systemPrompt?: string | null;
}

export interface PromptCampaignInput {
  productName: string;
  productContext: string;
  customInstructions?: string | null;
  tone?: string | null;
  language?: string | null;
  targetPlatforms: string[];
}

export interface BuildWorkflowPromptInput {
  mode: 'fresh' | 'refine';
  template?: PromptTemplateInput | null;
  campaign: PromptCampaignInput;
  targetPlatform?: string | null;
  imageUrls?: string[];
  currentDraft?: string;
  refinementInstruction?: string;
}

export interface ParsedPlatformOutput {
  summary: string;
  platforms: Record<string, unknown>;
  videoScript?: unknown;
  imagePrompts?: string[];
  rawText: string;
}

const LANGUAGE_LABELS: Record<string, string> = {
  zh: '简体中文',
  en: 'English',
  bilingual: '中英双语并行（先中文后英文，结构清晰对照）',
};

const TONE_LABELS: Record<string, string> = {
  professional: '专业严谨、克制可信',
  geek: '极客简洁、技术直击痛点',
  casual: '轻松自然、有社区种草感',
  storytelling: '故事感、有场景代入和共鸣',
};

const PLATFORM_GUIDANCE: Record<string, string> = {
  x: 'x: 输出 { "posts": string[], "hashtags": string[] }，单条推文严格控制在 280 字符以内，Thread 时按条分段。',
  youtube:
    'youtube: 输出 { "titles": string[], "description": string, "tags": string[], "coverCopy": string }，标题 <= 100 字符，描述包含章节时间戳占位符与 CTA。',
  xiaohongshu:
    'xiaohongshu: 输出 { "title": string, "body": string, "hashtags": string[] }，适合图文卡片阅读，分段清晰并适度使用 Emoji。',
  linkedin:
    'linkedin: 输出 { "headline": string, "body": string, "hashtags": string[] }，面向专业受众的结构化长文。',
  markdown:
    'markdown: 输出 { "title": string, "body": string }，适合发布日志或技术博客归档的完整 Markdown 文稿。',
};

function buildSystemPrompt(input: BuildWorkflowPromptInput): string {
  const activePlatforms =
    input.mode === 'refine' && input.targetPlatform
      ? [input.targetPlatform]
      : input.campaign.targetPlatforms.length > 0
        ? input.campaign.targetPlatforms
        : ['x', 'youtube'];

  const languageLabel = LANGUAGE_LABELS[input.campaign.language ?? 'zh'] ?? '简体中文';
  const toneLabel = input.campaign.tone
    ? (TONE_LABELS[input.campaign.tone] ?? input.campaign.tone)
    : '清晰专业、避免空洞夸大';

  const platformLines = activePlatforms.map(
    (platform) => `- ${PLATFORM_GUIDANCE[platform] ?? `${platform}: 输出适配该平台的正文与标题。`}`,
  );

  const sections: string[] = [
    '你是一个产品宣发内容生成引擎。所有内容必须严格基于用户提供的产品事实与素材，禁止捏造未提及的功能、数据或客户案例。',
    `输出语言：${languageLabel}`,
    `语气风格：${toneLabel}`,
  ];

  if (input.template?.systemPrompt) {
    sections.push(
      `模版规则（${input.template.name ?? `${input.template.formatType ?? ''}/${input.template.scenarioType ?? ''}`}）：\n${input.template.systemPrompt}`,
    );
  }

  if (input.campaign.customInstructions?.trim()) {
    sections.push(`用户附加自定义要求：\n${input.campaign.customInstructions.trim()}`);
  }

  sections.push(
    [
      '请返回合法的 JSON 对象（不要输出多余前后缀说明），格式如下：',
      '{',
      '  "summary": "核心宣发切入点一句话总结",',
      '  "platforms": {',
      ...platformLines.map((line) => `    // ${line}`),
      '  },',
      '  "videoScript": "可选：若模版或平台涉及视频，提供分镜/口播脚本",',
      '  "imagePrompts": ["可选：若需要配图，提供配图建议"]',
      '}',
    ].join('\n'),
  );

  if (input.mode === 'refine' && input.targetPlatform) {
    sections.push(
      `当前为定向局部微调模式：仅重写并优化 platforms["${input.targetPlatform}"] 的内容，保留事实准确性。`,
    );
  }

  return sections.join('\n\n');
}

function buildProductContextContent(
  campaign: PromptCampaignInput,
  imageUrls?: string[],
): string | ChatContentPart[] {
  const text = [
    `产品名称：${campaign.productName}`,
    `目标平台：${campaign.targetPlatforms.join(', ') || 'x, youtube'}`,
    '',
    '产品介绍 / 上下文资料：',
    campaign.productContext.trim(),
  ].join('\n');

  const validImages = (imageUrls ?? []).map((url) => url.trim()).filter(Boolean);
  if (validImages.length === 0) {
    return text;
  }

  return [
    { type: 'text', text },
    ...validImages.map((url) => ({
      type: 'image_url' as const,
      image_url: { url },
    })),
  ];
}

/**
 * Construct dual-mode prompt messages:
 * - `fresh`: 2-message stateless generation `[system, user(context)]`
 * - `refine`: constant 4-message snapshot refinement `[system, user(context), assistant(draft), user(instruction)]`
 */
export function buildWorkflowPromptMessages(input: BuildWorkflowPromptInput): ChatMessage[] {
  const systemMessage: ChatMessage = {
    role: 'system',
    content: buildSystemPrompt(input),
  };

  const contextMessage: ChatMessage = {
    role: 'user',
    content: buildProductContextContent(input.campaign, input.imageUrls),
  };

  if (input.mode === 'fresh') {
    return [systemMessage, contextMessage];
  }

  const currentDraft = input.currentDraft?.trim();
  const instruction = input.refinementInstruction?.trim();
  if (!currentDraft) {
    throw new Error('currentDraft is required when mode is "refine"');
  }
  if (!instruction) {
    throw new Error('refinementInstruction is required when mode is "refine"');
  }

  const scopePrefix = input.targetPlatform
    ? `【局部微调目标平台：${input.targetPlatform}】\n`
    : '【全量微调】\n';

  return [
    systemMessage,
    contextMessage,
    {
      role: 'assistant',
      content: currentDraft,
    },
    {
      role: 'user',
      content: `${scopePrefix}请基于上一版草稿快照按以下要求修改：\n${instruction}`,
    },
  ];
}

/**
 * Parse structured JSON output from the LLM stream, with graceful plain-text fallback.
 */
export function parseGenerationOutput(
  rawText: string,
  targetPlatforms: string[],
): ParsedPlatformOutput {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1]?.trim() ?? trimmed;

  const tryParse = (text: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };

  let parsed = tryParse(candidate);
  if (!parsed) {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      parsed = tryParse(candidate.slice(firstBrace, lastBrace + 1));
    }
  }

  if (parsed) {
    const platformsObj =
      parsed.platforms && typeof parsed.platforms === 'object' && !Array.isArray(parsed.platforms)
        ? (parsed.platforms as Record<string, unknown>)
        : {};

    return {
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      platforms: platformsObj,
      videoScript: parsed.videoScript,
      imagePrompts: Array.isArray(parsed.imagePrompts)
        ? parsed.imagePrompts.filter((item): item is string => typeof item === 'string')
        : undefined,
      rawText,
    };
  }

  const fallbackPlatform = targetPlatforms[0] ?? 'markdown';
  return {
    summary: '',
    platforms: trimmed ? { [fallbackPlatform]: { body: trimmed } } : {},
    rawText,
  };
}
