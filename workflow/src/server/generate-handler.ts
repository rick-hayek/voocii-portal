import type { Prisma, PrismaClient } from '@portal/db';
import { z } from 'zod';
import { resolveGatewayAppSource } from '../core/domain/gateway-jwt';
import { buildWorkflowPromptMessages, parseGenerationOutput } from '../core/domain/prompt-builder';
import { AIGatewayError, type AIGatewayPort } from '../core/ports/ai-gateway';
import { type AuthPort, WorkflowAuthError, type WorkflowUser } from '../core/ports/auth';
import { createAIGatewayClient } from './ai-gateway';

const platformSchema = z.enum(['x', 'youtube', 'xiaohongshu', 'linkedin', 'markdown']);

const generateRequestSchema = z.object({
  campaignId: z.string().min(1),
  mode: z.enum(['fresh', 'refine']).default('fresh'),
  targetPlatform: platformSchema.nullable().optional(),
  instruction: z.string().trim().max(4000).optional(),
  currentDraft: z.string().optional(),
  model: z.string().trim().min(1).optional(),
  imageUrls: z.array(z.string().url()).optional(),
  targetPlatforms: z.array(platformSchema).min(1).optional(),
  parentRunId: z.string().min(1).optional(),
});

export interface WorkflowGenerateRateLimit {
  windowMs: number;
  maxRequests: number;
}

export interface WorkflowGenerateDeps {
  auth: AuthPort;
  prisma?: PrismaClient;
  aiGateway?: AIGatewayPort;
  heartbeatIntervalMs?: number;
  rateLimit?: WorkflowGenerateRateLimit | false;
}

const DEFAULT_GENERATE_RATE_LIMIT: WorkflowGenerateRateLimit = {
  windowMs: 60_000,
  maxRequests: 10,
};

const userGenerateTimestamps = new Map<string, number[]>();

function checkGenerateRateLimit(
  userId: string,
  limit: WorkflowGenerateRateLimit,
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - limit.windowMs;
  const recent = (userGenerateTimestamps.get(userId) ?? []).filter((ts) => ts > windowStart);

  if (recent.length >= limit.maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + limit.windowMs - now) / 1000));
    userGenerateTimestamps.set(userId, recent);
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  userGenerateTimestamps.set(userId, recent);
  return { allowed: true };
}

function jsonError(
  body: Record<string, unknown>,
  status: number,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function formatSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function handleGenerateRequest(
  req: Request,
  deps: WorkflowGenerateDeps,
): Promise<Response> {
  let user: WorkflowUser;
  try {
    user = await deps.auth.requireUser(req);
  } catch (err) {
    if (err instanceof WorkflowAuthError) {
      return jsonError({ error: err.message, code: err.code }, err.status);
    }
    return jsonError({ error: 'Authentication failed', code: 'INTERNAL_ERROR' }, 500);
  }

  if (!deps.prisma) {
    return jsonError({ error: 'Prisma client is not configured', code: 'CONFIG_ERROR' }, 500);
  }
  const prisma = deps.prisma;

  if (deps.rateLimit !== false) {
    const rateCheck = checkGenerateRateLimit(
      user.id,
      deps.rateLimit ?? DEFAULT_GENERATE_RATE_LIMIT,
    );
    if (!rateCheck.allowed) {
      return jsonError(
        {
          error: `请求过于频繁，请在 ${rateCheck.retryAfterSec} 秒后重试`,
          code: 'RATE_LIMIT_EXCEEDED',
        },
        429,
        { 'Retry-After': String(rateCheck.retryAfterSec) },
      );
    }
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonError({ error: 'Invalid JSON request body', code: 'BAD_REQUEST' }, 400);
  }

  const parsed = generateRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError(
      { error: 'Invalid generation parameters', code: 'BAD_REQUEST', issues: parsed.error.issues },
      400,
    );
  }

  const input = parsed.data;
  if (input.mode === 'refine' && (!input.currentDraft?.trim() || !input.instruction?.trim())) {
    return jsonError(
      {
        error: 'currentDraft and instruction are required when mode is "refine"',
        code: 'BAD_REQUEST',
      },
      400,
    );
  }

  const campaign = await prisma.wfCampaign.findUnique({
    where: { id: input.campaignId },
    include: {
      template: true,
      assets: {
        where: { assetRole: { in: ['screenshot', 'photo', 'ai_image', 'thumbnail'] } },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!campaign) {
    return jsonError({ error: 'Campaign not found', code: 'NOT_FOUND' }, 404);
  }
  if (campaign.userId !== user.id) {
    return jsonError({ error: 'Access denied', code: 'FORBIDDEN' }, 403);
  }

  if (!campaign.productContext.trim()) {
    return jsonError(
      {
        error: '请先在工作台左侧填写「产品文档 / 介绍」后再生成内容',
        code: 'BAD_REQUEST',
      },
      400,
    );
  }

  if (input.parentRunId) {
    const parentRun = await prisma.wfGenerationRun.findUnique({
      where: { id: input.parentRunId },
      select: { id: true, userId: true, campaignId: true },
    });
    if (!parentRun) {
      return jsonError({ error: 'Parent generation run not found', code: 'NOT_FOUND' }, 404);
    }
    if (parentRun.userId !== user.id || parentRun.campaignId !== campaign.id) {
      return jsonError({ error: 'Access denied to parent generation run', code: 'FORBIDDEN' }, 403);
    }
  }

  const activePlatforms =
    input.mode === 'refine' && input.targetPlatform
      ? [input.targetPlatform]
      : (input.targetPlatforms ??
        (campaign.targetPlatforms.length > 0 ? campaign.targetPlatforms : ['x', 'youtube']));

  const imageUrls = input.imageUrls ?? campaign.assets.map((asset) => asset.publicUrl);
  const messages = buildWorkflowPromptMessages({
    mode: input.mode,
    template: campaign.template,
    campaign: {
      productName: campaign.productName.trim() || campaign.title,
      productContext: campaign.productContext,
      customInstructions: campaign.customInstructions,
      tone: campaign.tone,
      language: campaign.language,
      targetPlatforms: activePlatforms,
    },
    targetPlatform: input.targetPlatform ?? null,
    imageUrls,
    currentDraft: input.currentDraft,
    refinementInstruction: input.instruction,
  });

  const setting = await prisma.wfSetting.findUnique({
    where: { id: 'default' },
    select: {
      gatewayBaseUrl: true,
      gatewayAppSource: true,
      gatewayJwtIssuer: true,
      gatewayJwtAudience: true,
      textModel: true,
    },
  });

  if (!deps.aiGateway && !setting?.gatewayBaseUrl?.trim()) {
    return jsonError(
      {
        error: '尚未配置 AI Gateway Base URL，请管理员前往管理后台 (/admin/workflow) 完成配置',
        code: 'GATEWAY_NOT_CONFIGURED',
      },
      400,
    );
  }

  const modelId = input.model?.trim() || setting?.textModel?.trim() || '';

  if (!modelId) {
    return jsonError(
      {
        error: '尚未配置工作流文本模型，请管理员前往管理后台 (/admin/workflow) 完成配置',
        code: 'MODEL_NOT_CONFIGURED',
      },
      400,
    );
  }

  const aiGateway =
    deps.aiGateway ??
    createAIGatewayClient({
      baseUrl: setting?.gatewayBaseUrl ?? undefined,
      appSource: resolveGatewayAppSource({
        configuredAppSource: setting?.gatewayAppSource,
        request: req,
      }),
      jwtIssuer: setting?.gatewayJwtIssuer ?? undefined,
      jwtAudience: setting?.gatewayJwtAudience ?? undefined,
      defaultTextModel: modelId,
    });
  const heartbeatIntervalMs = deps.heartbeatIntervalMs ?? 10_000;
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      // Immediately notify client while upstream model starts thinking
      safeEnqueue(formatSseEvent('status', { stage: 'thinking', modelId }));

      const heartbeat = setInterval(() => {
        safeEnqueue(': ping\n\n');
      }, heartbeatIntervalMs);

      let fullText = '';
      let promptTokens = 0;
      let completionTokens = 0;

      try {
        for await (const chunk of aiGateway.streamTextGeneration({
          user,
          model: modelId,
          messages,
          signal: req.signal,
        })) {
          if (chunk.delta) {
            fullText += chunk.delta;
            safeEnqueue(formatSseEvent('delta', { delta: chunk.delta }));
          }
          if (chunk.usage) {
            promptTokens = chunk.usage.promptTokens;
            completionTokens = chunk.usage.completionTokens;
          }
        }

        if (req.signal.aborted) {
          throw new Error('Generation aborted by client');
        }
        if (!fullText.trim()) {
          throw new AIGatewayError(
            'AI Gateway returned empty generation output',
            502,
            'GATEWAY_ERROR',
            'empty_output',
          );
        }

        const parsedOutput = parseGenerationOutput(fullText, activePlatforms);

        // Persist run, targets, and campaign status only after generation succeeds
        const run = await prisma.wfGenerationRun.create({
          data: {
            userId: user.id,
            campaignId: campaign.id,
            parentRunId: input.parentRunId ?? null,
            mode: input.mode,
            targetPlatform: input.targetPlatform ?? null,
            instruction: input.instruction ?? null,
            taskType: 'copywriting',
            modelId,
            status: 'succeeded',
            inputSnapshot: {
              mode: input.mode,
              targetPlatform: input.targetPlatform ?? null,
              targetPlatforms: activePlatforms,
              instruction: input.instruction ?? null,
              imageUrls,
              messages,
            } as unknown as Prisma.InputJsonValue,
            rawOutput: parsedOutput as unknown as Prisma.InputJsonValue,
            promptTokens,
            completionTokens,
          },
        });

        const platformEntries = Object.entries(parsedOutput.platforms);
        if (platformEntries.length > 0) {
          await prisma.wfPublishTarget.createMany({
            data: platformEntries.map(([platform, adaptedContent]) => ({
              userId: user.id,
              campaignId: campaign.id,
              generationRunId: run.id,
              platform,
              adaptedContent: adaptedContent as Prisma.InputJsonValue,
              deliveryMode: 'manual_export',
              status: 'ready_to_export',
            })),
          });
        }

        await prisma.wfCampaign.update({
          where: { id: campaign.id },
          data: { status: 'ready' },
        });

        safeEnqueue(
          formatSseEvent('done', {
            runId: run.id,
            modelId,
            promptTokens,
            completionTokens,
            rawOutput: parsedOutput,
          }),
        );
      } catch (err) {
        const isAborted = req.signal.aborted;
        const status = err instanceof AIGatewayError ? err.status : isAborted ? 499 : 500;
        const code =
          err instanceof AIGatewayError ? err.code : isAborted ? 'ABORTED' : 'GENERATION_FAILED';
        const message =
          err instanceof Error
            ? err.message
            : isAborted
              ? 'Generation aborted by client'
              : 'Generation failed';

        safeEnqueue(formatSseEvent('error', { status, code, message }));
      } finally {
        clearInterval(heartbeat);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
