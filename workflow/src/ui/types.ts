export interface WfTemplateDto {
  id: string;
  slug: string | null;
  userId: string | null;
  name: string;
  description: string | null;
  formatType: string;
  scenarioType: string;
  systemPrompt: string;
  inputSchema: unknown;
  outputSchema: unknown;
  isSystem: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface WfMediaAssetDto {
  id: string;
  userId: string;
  campaignId: string;
  origin: string;
  assetRole: string;
  r2Key: string;
  publicUrl: string;
  fileName: string | null;
  mimeType: string;
  fileSize: number;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  aiPrompt: string | null;
  createdAt: string;
}

export interface WfGenerationRunDto {
  id: string;
  userId: string;
  campaignId: string;
  parentRunId: string | null;
  mode: string;
  targetPlatform: string | null;
  instruction: string | null;
  taskType: string;
  modelId: string;
  status: string;
  rawOutput: {
    summary?: string;
    platforms?: Record<string, unknown>;
    videoScript?: unknown;
    imagePrompts?: string[];
    rawText?: string;
  } | null;
  promptTokens: number;
  completionTokens: number;
  errorMessage: string | null;
  createdAt: string;
}

export interface WfPublishTargetDto {
  id: string;
  userId: string;
  campaignId: string;
  generationRunId: string;
  platform: string;
  adaptedContent: Record<string, unknown>;
  deliveryMode: string;
  status: string;
  externalPostUrl: string | null;
  publishedAt: string | null;
  updatedAt: string;
}

export interface WfCampaignDto {
  id: string;
  userId: string;
  title: string;
  templateId: string | null;
  productName: string;
  productContext: string;
  customInstructions: string | null;
  tone: string | null;
  language: string;
  targetPlatforms: string[];
  sourceProjectId: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  template?: Pick<WfTemplateDto, 'id' | 'slug' | 'name' | 'formatType' | 'scenarioType'> | null;
  _count?: {
    assets: number;
    generationRuns: number;
    publishTargets: number;
  };
}

export interface WfCampaignDetailDto extends WfCampaignDto {
  template: WfTemplateDto | null;
  assets: WfMediaAssetDto[];
  generationRuns: WfGenerationRunDto[];
  publishTargets: WfPublishTargetDto[];
}

export const PLATFORM_OPTIONS = [
  { id: 'x', label: 'X.com' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'xiaohongshu', label: '小红书' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'markdown', label: 'Markdown' },
] as const;

export const FORMAT_LABELS: Record<string, string> = {
  text: '纯文字',
  text_image: '图文',
  text_video: '视频配文',
};

export const SCENARIO_LABELS: Record<string, string> = {
  launch: '产品首发',
  release_update: '版本更新',
  feature: '功能亮点',
  custom: '自定义',
};

export const TONE_OPTIONS = [
  { id: 'professional', label: '专业严谨' },
  { id: 'geek', label: '极客简洁' },
  { id: 'casual', label: '轻松种草' },
  { id: 'storytelling', label: '故事感' },
] as const;

export const LANGUAGE_OPTIONS = [
  { id: 'zh', label: '简体中文' },
  { id: 'en', label: 'English' },
  { id: 'bilingual', label: '中英双语' },
] as const;
