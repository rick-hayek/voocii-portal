import type { PrismaClient } from '@portal/db';
import {
  normalizeGatewayBaseUrl,
  resolveGatewayAppSource,
  signGatewayJwt,
} from '../core/domain/gateway-jwt';
import {
  AIGatewayError,
  type AIGatewayModelInfo,
  type AIGatewayPort,
  type AIGatewayStreamChunk,
  type ChatMessage,
  type QuotaPort,
  type QuotaStatus,
} from '../core/ports/ai-gateway';

export interface AIGatewayClientConfig {
  baseUrl?: string;
  appSource?: string | null;
  jwtSecret?: string;
  jwtIssuer?: string;
  jwtAudience?: string;
  defaultTextModel?: string;
  fetchImpl?: typeof fetch;
}

interface GatewayErrorPayload {
  error?: { code?: string; message?: string; type?: string } | string;
  code?: string;
  message?: string;
}

function extractErrorDetails(rawText: string): { code?: string; message?: string } {
  if (!rawText.trim()) return {};
  try {
    const parsed = JSON.parse(rawText) as GatewayErrorPayload;
    if (typeof parsed.error === 'string') {
      return { code: parsed.code, message: parsed.error };
    }
    if (parsed.error && typeof parsed.error === 'object') {
      return {
        code: parsed.error.code ?? parsed.code,
        message: parsed.error.message ?? parsed.message,
      };
    }
    return { code: parsed.code, message: parsed.message };
  } catch {
    return { message: rawText.slice(0, 300) };
  }
}

export async function parseGatewayErrorResponse(res: Response): Promise<AIGatewayError> {
  const rawText = await res.text().catch(() => '');
  const { code, message } = extractErrorDetails(rawText);
  const normalizedCode = (code ?? '').toLowerCase();

  if (res.status === 402 || normalizedCode === 'insufficient_quota') {
    return new AIGatewayError(
      message || 'AI Gateway quota exhausted. Please top up or contact an administrator.',
      402,
      'INSUFFICIENT_QUOTA',
      code,
    );
  }

  if (res.status === 403 || normalizedCode === 'model_not_allowed') {
    return new AIGatewayError(
      message || 'Your role is not permitted to invoke the requested AI model.',
      403,
      'MODEL_NOT_ALLOWED',
      code,
    );
  }

  if (res.status === 401) {
    return new AIGatewayError(
      message || 'AI Gateway authentication failed.',
      401,
      'UNAUTHORIZED',
      code,
    );
  }

  return new AIGatewayError(
    message || `AI Gateway returned HTTP ${res.status}`,
    res.status || 502,
    'GATEWAY_ERROR',
    code,
  );
}

function readNumericField(obj: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
    if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return undefined;
}

function parseQuotaPayload(payload: unknown): QuotaStatus {
  const root =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};
  const data =
    root.data && typeof root.data === 'object' && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : root;

  const remainingTokens = readNumericField(data, [
    'token_balance',
    'tokenBalance',
    'remainingTokens',
    'remaining_tokens',
    'remaining',
    'quotaRemaining',
    'quota_remaining',
    'balance',
  ]);
  const usedTokens = readNumericField(data, [
    'total_tokens_used',
    'totalTokensUsed',
    'usedTokens',
    'used_tokens',
    'used',
  ]);
  const totalTokens = readNumericField(data, [
    'totalTokens',
    'total_tokens',
    'limit',
    'total',
    'quota',
  ]);
  const explicitAvailable =
    typeof data.available === 'boolean'
      ? data.available
      : data.status === 'suspended' || data.status === 'disabled'
        ? false
        : undefined;
  const available =
    explicitAvailable ?? (remainingTokens !== undefined ? remainingTokens > 0 : true);

  return {
    available,
    remainingTokens,
    usedTokens,
    totalTokens,
    message: typeof data.message === 'string' ? data.message : undefined,
  };
}

interface GatewayModelItemRaw {
  id?: unknown;
  provider?: unknown;
  owned_by?: unknown;
  ownedBy?: unknown;
  model_type?: unknown;
  modelType?: unknown;
  capabilities?: unknown;
  min_role?: unknown;
  minRole?: unknown;
  description?: unknown;
  is_active?: unknown;
  isActive?: unknown;
  sort_order?: unknown;
  sortOrder?: unknown;
  modality?: unknown;
  type?: unknown;
  category?: unknown;
}

function parseCapabilities(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0,
        );
      }
    } catch {
      return [];
    }
  }
  return [];
}

function parseAdminModelsPayload(payload: unknown): AIGatewayModelInfo[] {
  const root =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};
  const data =
    root.data && typeof root.data === 'object' && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : root;

  const rawItems = Array.isArray(data.items)
    ? data.items
    : Array.isArray(root.data)
      ? root.data
      : Array.isArray(payload)
        ? payload
        : [];

  const models: AIGatewayModelInfo[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as GatewayModelItemRaw;
    if (typeof item.id !== 'string' || !item.id.trim()) continue;

    const activeFlag = item.is_active ?? item.isActive;
    const isActive =
      activeFlag === undefined
        ? true
        : activeFlag === 1 || activeFlag === true || activeFlag === '1';

    if (!isActive) continue;

    const sortRaw = item.sort_order ?? item.sortOrder;
    const sortOrder = typeof sortRaw === 'number' && Number.isFinite(sortRaw) ? sortRaw : 9999;

    const modelTypeRaw =
      item.model_type ?? item.modelType ?? item.modality ?? item.type ?? item.category;
    const modelType =
      typeof modelTypeRaw === 'string' && modelTypeRaw.trim()
        ? modelTypeRaw.trim().toLowerCase()
        : undefined;

    models.push({
      id: item.id.trim(),
      provider: typeof item.provider === 'string' ? item.provider : 'unknown',
      ownedBy:
        typeof item.owned_by === 'string'
          ? item.owned_by
          : typeof item.ownedBy === 'string'
            ? item.ownedBy
            : undefined,
      modelType,
      capabilities: parseCapabilities(item.capabilities),
      minRole:
        typeof item.min_role === 'string'
          ? item.min_role
          : typeof item.minRole === 'string'
            ? item.minRole
            : undefined,
      description: typeof item.description === 'string' ? item.description : undefined,
      isActive,
      sortOrder,
    });
  }

  models.sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  return models;
}

export interface WorkflowGatewaySettings {
  gatewayBaseUrl: string | null;
  gatewayAppSource: string | null;
  gatewayJwtIssuer: string | null;
  gatewayJwtAudience: string | null;
  textModel: string | null;
  imageModel: string | null;
  videoModel: string | null;
}

export async function loadWorkflowGatewaySettings(
  prisma: PrismaClient,
): Promise<WorkflowGatewaySettings> {
  const row = await prisma.wfSetting.findUnique({
    where: { id: 'default' },
    select: {
      gatewayBaseUrl: true,
      gatewayAppSource: true,
      gatewayJwtIssuer: true,
      gatewayJwtAudience: true,
      textModel: true,
      imageModel: true,
      videoModel: true,
    },
  });

  return {
    gatewayBaseUrl: row?.gatewayBaseUrl ?? null,
    gatewayAppSource: row?.gatewayAppSource ?? null,
    gatewayJwtIssuer: row?.gatewayJwtIssuer ?? null,
    gatewayJwtAudience: row?.gatewayJwtAudience ?? null,
    textModel: row?.textModel ?? null,
    imageModel: row?.imageModel ?? null,
    videoModel: row?.videoModel ?? null,
  };
}

export async function createAIGatewayClientFromSettings(
  prisma: PrismaClient,
  config: Omit<AIGatewayClientConfig, 'baseUrl' | 'jwtIssuer' | 'jwtAudience'> & {
    request?: Pick<Request, 'headers' | 'url'>;
  } = {},
): Promise<AIGatewayPort & QuotaPort> {
  const settings = await loadWorkflowGatewaySettings(prisma);
  const { request, ...clientConfig } = config;
  const resolvedAppSource =
    clientConfig.appSource !== undefined
      ? clientConfig.appSource
      : resolveGatewayAppSource({
          configuredAppSource: settings.gatewayAppSource,
          request,
        });

  return createAIGatewayClient({
    ...clientConfig,
    baseUrl: settings.gatewayBaseUrl ?? undefined,
    appSource: resolvedAppSource,
    jwtIssuer: settings.gatewayJwtIssuer ?? undefined,
    jwtAudience: settings.gatewayJwtAudience ?? undefined,
    defaultTextModel: clientConfig.defaultTextModel ?? settings.textModel ?? undefined,
  });
}

export function createAIGatewayClient(
  config: AIGatewayClientConfig = {},
): AIGatewayPort & QuotaPort {
  const fetchFn = config.fetchImpl ?? fetch;

  async function issueToken(user: { id: string; role: string }) {
    return signGatewayJwt({
      userId: user.id,
      role: user.role,
      appSource: config.appSource,
      secret: config.jwtSecret,
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
    });
  }

  return {
    async listAdminModels(
      user: { id: string; role: string },
      signal?: AbortSignal,
    ): Promise<AIGatewayModelInfo[]> {
      const baseUrl = normalizeGatewayBaseUrl(config.baseUrl);
      const token = await issueToken(user);

      const res = await fetchFn(`${baseUrl}/admin/models`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
        signal,
      });

      if (!res.ok) {
        throw await parseGatewayErrorResponse(res);
      }

      const payload = (await res.json().catch(() => ({}))) as unknown;
      return parseAdminModelsPayload(payload);
    },

    async checkQuota(
      user: { id: string; role: string },
      signal?: AbortSignal,
    ): Promise<QuotaStatus> {
      const baseUrl = normalizeGatewayBaseUrl(config.baseUrl);
      const token = await issueToken(user);

      const res = await fetchFn(`${baseUrl}/user/quota`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
        signal,
      });

      if (!res.ok) {
        const err = await parseGatewayErrorResponse(res);
        if (err.code === 'INSUFFICIENT_QUOTA') {
          return {
            available: false,
            remainingTokens: 0,
            message: err.message,
          };
        }
        throw err;
      }

      const payload = (await res.json().catch(() => ({}))) as unknown;
      return parseQuotaPayload(payload);
    },

    async *streamTextGeneration(input: {
      user: { id: string; role: string };
      model?: string;
      messages: ChatMessage[];
      signal?: AbortSignal;
      temperature?: number;
    }): AsyncIterable<AIGatewayStreamChunk> {
      const baseUrl = normalizeGatewayBaseUrl(config.baseUrl);
      const token = await issueToken(input.user);
      const model = input.model?.trim() || config.defaultTextModel?.trim();
      if (!model) {
        throw new AIGatewayError(
          'Workflow text model is not configured. Please ask an admin to configure it in /admin/workflow.',
          400,
          'CONFIG_ERROR',
        );
      }

      const res = await fetchFn(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          stream: true,
          stream_options: { include_usage: true },
          messages: input.messages,
          ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
        }),
        signal: input.signal,
      });

      if (!res.ok) {
        throw await parseGatewayErrorResponse(res);
      }

      if (!res.body) {
        throw new AIGatewayError(
          'AI Gateway returned an empty response body',
          502,
          'GATEWAY_ERROR',
        );
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line.startsWith(':') || !line.startsWith('data:')) {
              continue;
            }

            const dataStr = line.slice(5).trim();
            if (dataStr === '[DONE]') {
              return;
            }

            let parsed: {
              choices?: Array<{ delta?: { content?: string | null } }>;
              usage?: { prompt_tokens?: number; completion_tokens?: number };
              error?: { code?: string; message?: string };
            };

            try {
              parsed = JSON.parse(dataStr);
            } catch {
              continue;
            }

            if (parsed.error) {
              throw new AIGatewayError(
                parsed.error.message || 'Upstream AI Gateway stream error',
                502,
                parsed.error.code === 'insufficient_quota'
                  ? 'INSUFFICIENT_QUOTA'
                  : parsed.error.code === 'model_not_allowed'
                    ? 'MODEL_NOT_ALLOWED'
                    : 'GATEWAY_ERROR',
                parsed.error.code,
              );
            }

            const delta = parsed.choices?.[0]?.delta?.content ?? '';
            const usage = parsed.usage
              ? {
                  promptTokens: parsed.usage.prompt_tokens ?? 0,
                  completionTokens: parsed.usage.completion_tokens ?? 0,
                }
              : undefined;

            if (delta || usage) {
              yield { delta, usage };
            }
          }
        }
      } finally {
        reader.releaseLock();
      }
    },
  };
}
