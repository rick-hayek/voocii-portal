export type AIGatewayRole = 'admin' | 'vip' | 'user';

export type AIGatewayErrorCode =
  | 'INSUFFICIENT_QUOTA'
  | 'MODEL_NOT_ALLOWED'
  | 'UNAUTHORIZED'
  | 'GATEWAY_ERROR'
  | 'CONFIG_ERROR';

export class AIGatewayError extends Error {
  readonly status: number;
  readonly code: AIGatewayErrorCode;
  readonly upstreamCode?: string;

  constructor(message: string, status: number, code: AIGatewayErrorCode, upstreamCode?: string) {
    super(message);
    this.name = 'AIGatewayError';
    this.status = status;
    this.code = code;
    this.upstreamCode = upstreamCode;
  }
}

export interface QuotaStatus {
  available: boolean;
  remainingTokens?: number;
  usedTokens?: number;
  totalTokens?: number;
  message?: string;
}

export type AIGatewayModelType = 'llm' | 'multimodal' | 'image' | 'audio' | 'video';

export const VALID_MODEL_TYPES: readonly AIGatewayModelType[] = [
  'llm',
  'multimodal',
  'image',
  'audio',
  'video',
] as const;

export type WorkflowModelSlot = 'text' | 'image' | 'video';

export interface AIGatewayModelInfo {
  id: string;
  provider: string;
  ownedBy?: string;
  modelType?: AIGatewayModelType | string;
  capabilities: string[];
  minRole?: string;
  description?: string;
  isActive: boolean;
  sortOrder: number;
}

/**
 * Filter AI Gateway models by workflow configuration slot based on `model_type`:
 * - text: `llm` or `multimodal` (falls back to untyped models for backward compatibility)
 * - image: `image`
 * - video: `video`
 */
export function filterModelsForWorkflowSlot(
  models: readonly AIGatewayModelInfo[],
  slot: WorkflowModelSlot,
): AIGatewayModelInfo[] {
  return models.filter((model) => {
    const type = model.modelType?.trim().toLowerCase();
    if (slot === 'text') {
      return !type || type === 'llm' || type === 'multimodal';
    }
    if (slot === 'image') {
      return type === 'image';
    }
    return type === 'video';
  });
}

export interface QuotaPort {
  /** Query current user remaining quota from AI Gateway GET /v1/user/quota */
  checkQuota(user: { id: string; role: string }, signal?: AbortSignal): Promise<QuotaStatus>;
}

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

export interface AIGatewayStreamChunk {
  delta: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
  };
}

export interface AIGatewayPort {
  /** Query all available models from AI Gateway GET /v1/admin/models (admin only) */
  listAdminModels?(
    user: { id: string; role: string },
    signal?: AbortSignal,
  ): Promise<AIGatewayModelInfo[]>;

  /** Stream text/multimodal generation via POST /v1/chat/completions */
  streamTextGeneration(input: {
    user: { id: string; role: string };
    model?: string;
    messages: ChatMessage[];
    signal?: AbortSignal;
    temperature?: number;
  }): AsyncIterable<AIGatewayStreamChunk>;

  /** P1: AI image generation */
  generateImage?(input: {
    userId: string;
    model?: string;
    prompt: string;
    aspectRatio?: '16:9' | '1:1' | '9:16';
    referenceImageUrl?: string;
  }): Promise<{ imageBuffer: Buffer; mimeType: string }>;

  /** P1: Async AI video generation */
  submitVideoGeneration?(input: {
    userId: string;
    model?: string;
    prompt: string;
    referenceImageUrl?: string;
    durationSec?: number;
  }): Promise<{ externalTaskId: string }>;

  pollVideoGeneration?(externalTaskId: string): Promise<{
    status: 'pending' | 'processing' | 'succeeded' | 'failed';
    videoUrl?: string;
    error?: string;
  }>;
}
