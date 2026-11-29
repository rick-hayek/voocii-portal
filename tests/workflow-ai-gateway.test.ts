import type { PrismaClient } from '@portal/db';
import {
  AIGatewayError,
  type AIGatewayPort,
  type AuthPort,
  buildWorkflowPromptMessages,
  mapPortalRoleToGatewayRole,
  normalizeGatewayBaseUrl,
  parseGenerationOutput,
  resolveGatewayAppSource,
  signGatewayJwt,
  verifyGatewayJwt,
} from '@portal/workflow/core';
import {
  createAIGatewayClient,
  handleGenerateRequest,
  handleQuotaRequest,
} from '@portal/workflow/server';
import { describe, expect, it } from 'vitest';

describe('Workflow — AI Gateway JWT & URL Normalization', () => {
  it('maps portal roles to gateway roles correctly', () => {
    expect(mapPortalRoleToGatewayRole('admin')).toBe('admin');
    expect(mapPortalRoleToGatewayRole('editor')).toBe('vip');
    expect(mapPortalRoleToGatewayRole('viewer')).toBe('user');
    expect(mapPortalRoleToGatewayRole('unknown')).toBe('user');
  });

  it('normalizes gateway base URLs with /v1 and trailing slashes', () => {
    expect(normalizeGatewayBaseUrl('https://ai.voocii.com/v1/')).toBe('https://ai.voocii.com/v1');
    expect(normalizeGatewayBaseUrl('https://ai.voocii.com/v1///')).toBe('https://ai.voocii.com/v1');
  });

  it('signs HS256 JWT with sub, mapped role, 5m exp, and omits empty iss/aud', async () => {
    const secret = 'test-shared-gateway-secret-at-least-32-chars';
    const token = await signGatewayJwt({
      userId: 'user_42',
      role: 'editor',
      secret,
      issuer: '',
      audience: '   ',
    });

    const verified = await verifyGatewayJwt(token, { secret });
    expect(verified.payload.sub).toBe('user_42');
    expect(verified.payload.role).toBe('vip');
    expect(verified.payload.app_source).toBe('voocii.com');
    expect(verified.payload.iss).toBeUndefined();
    expect(verified.payload.aud).toBeUndefined();
    expect(verified.payload.exp).toBeDefined();
    expect(verified.payload.iat).toBeDefined();
    expect((verified.payload.exp ?? 0) - (verified.payload.iat ?? 0)).toBe(300);
  });

  it('normalizes custom appSource, omits when explicitly cleared, and rejects invalid format', async () => {
    const secret = 'test-shared-gateway-secret-at-least-32-chars';
    const customToken = await signGatewayJwt({
      userId: 'user_42',
      role: 'viewer',
      appSource: ' Voocii_Web:v1 ',
      secret,
    });
    const verifiedCustom = await verifyGatewayJwt(customToken, { secret });
    expect(verifiedCustom.payload.app_source).toBe('voocii_web:v1');

    const omittedToken = await signGatewayJwt({
      userId: 'user_42',
      role: 'viewer',
      appSource: null,
      secret,
    });
    const verifiedOmitted = await verifyGatewayJwt(omittedToken, { secret });
    expect(verifiedOmitted.payload.app_source).toBeUndefined();

    await expect(
      signGatewayJwt({
        userId: 'user_42',
        role: 'viewer',
        appSource: 'invalid source!',
        secret,
      }),
    ).rejects.toThrow(AIGatewayError);
  });

  it('includes iss and aud when non-empty', async () => {
    const secret = 'test-shared-gateway-secret-at-least-32-chars';
    const token = await signGatewayJwt({
      userId: 'admin_1',
      role: 'admin',
      secret,
      issuer: 'voocii-portal',
      audience: 'voocii-ai-gateway',
    });

    const verified = await verifyGatewayJwt(token, {
      secret,
      issuer: 'voocii-portal',
      audience: 'voocii-ai-gateway',
    });
    expect(verified.payload.sub).toBe('admin_1');
    expect(verified.payload.role).toBe('admin');
  });

  it('resolves app_source from admin setting first, then request host (including localhost)', () => {
    expect(
      resolveGatewayAppSource({
        configuredAppSource: ' Custom.Voocii.Com ',
        request: new Request('https://other.example.com/api/workflow/quota'),
      }),
    ).toBe('custom.voocii.com');

    expect(
      resolveGatewayAppSource({
        configuredAppSource: null,
        request: new Request('https://internal.local/api/workflow/quota', {
          headers: { 'x-forwarded-host': 'Voocii.com:443, proxy.local' },
        }),
      }),
    ).toBe('voocii.com');

    expect(
      resolveGatewayAppSource({
        configuredAppSource: '',
        request: new Request('http://localhost:3000/api/workflow/quota', {
          headers: { host: 'localhost:3000' },
        }),
      }),
    ).toBe('localhost');
  });
});

describe('Workflow — Prompt Builder & Output Parser', () => {
  it('builds 2 messages in fresh mode and includes multimodal image_url parts', () => {
    const messages = buildWorkflowPromptMessages({
      mode: 'fresh',
      template: {
        name: '图文首发',
        formatType: 'text_image',
        scenarioType: 'launch',
        systemPrompt: '突出产品差异化。',
      },
      campaign: {
        productName: 'Portal Studio',
        productContext: 'AI 产品宣发工作流。',
        customInstructions: '附带试用引导',
        tone: 'geek',
        language: 'zh',
        targetPlatforms: ['x', 'xiaohongshu'],
      },
      imageUrls: ['https://cdn.example.com/screen.png'],
    });

    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe('system');
    expect(messages[1]?.role).toBe('user');
    expect(Array.isArray(messages[1]?.content)).toBe(true);
    const parts = messages[1]?.content as Array<{ type: string }>;
    expect(parts.some((p) => p.type === 'image_url')).toBe(true);
  });

  it('builds constant 4-message snapshot in refine mode (full and single-platform)', () => {
    const messages = buildWorkflowPromptMessages({
      mode: 'refine',
      campaign: {
        productName: 'Portal Studio',
        productContext: 'AI 产品宣发工作流。',
        targetPlatforms: ['x', 'youtube'],
      },
      targetPlatform: 'x',
      currentDraft: '{"summary":"旧版","platforms":{"x":{"posts":["旧推文"]}}}',
      refinementInstruction: '更简洁，控制在 140 字以内',
    });

    expect(messages).toHaveLength(4);
    expect(messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(messages[2]?.content).toContain('旧推文');
    expect(messages[3]?.content).toContain('x');
    expect(messages[3]?.content).toContain('140 字');
  });

  it('parses fenced JSON and falls back cleanly for plain text', () => {
    const parsedJson = parseGenerationOutput(
      '```json\n{"summary":"亮点","platforms":{"x":{"posts":["hello"]}}}\n```',
      ['x'],
    );
    expect(parsedJson.summary).toBe('亮点');
    expect(parsedJson.platforms.x).toEqual({ posts: ['hello'] });

    const fallback = parseGenerationOutput('纯文本兜底内容', ['youtube']);
    expect(fallback.platforms.youtube).toEqual({ body: '纯文本兜底内容' });
  });
});

describe('Workflow — QuotaPort & Gateway Error Mapping', () => {
  const authedPort: AuthPort = {
    async getCurrentUser() {
      return { id: 'u_1', role: 'viewer' };
    },
    async requireUser() {
      return { id: 'u_1', role: 'viewer' };
    },
    isRoleAllowed: () => true,
  };

  it('queries GET /v1/user/quota and parses remaining tokens', async () => {
    const secret = 'test-shared-gateway-secret-at-least-32-chars';
    const client = createAIGatewayClient({
      baseUrl: 'https://ai.example.com/v1/',
      jwtSecret: secret,
      fetchImpl: async (url, init) => {
        expect(url).toBe('https://ai.example.com/v1/user/quota');
        const authHeader = (init?.headers as Record<string, string>).Authorization;
        expect(authHeader).toMatch(/^Bearer /);
        const verified = await verifyGatewayJwt(authHeader.slice(7), { secret });
        expect(verified.payload.app_source).toBe('voocii.com');
        return new Response(
          JSON.stringify({ remainingTokens: 98500, usedTokens: 1500, totalTokens: 100000 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const res = await handleQuotaRequest(new Request('http://localhost/api/workflow/quota'), {
      auth: authedPort,
      quota: client,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      quota: { available: boolean; remainingTokens: number };
    };
    expect(body.ok).toBe(true);
    expect(body.quota.available).toBe(true);
    expect(body.quota.remainingTokens).toBe(98500);
  });

  it('maps 403 model_not_allowed and 402 insufficient_quota cleanly', async () => {
    const forbiddenClient = createAIGatewayClient({
      baseUrl: 'https://ai.example.com/v1',
      jwtSecret: 'test-shared-gateway-secret-at-least-32-chars',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: { code: 'model_not_allowed', message: 'Model forbidden' } }),
          { status: 403 },
        ),
    });

    const res403 = await handleQuotaRequest(new Request('http://localhost/api/workflow/quota'), {
      auth: authedPort,
      quota: forbiddenClient,
    });
    expect(res403.status).toBe(403);
    const body403 = (await res403.json()) as { code: string };
    expect(body403.code).toBe('MODEL_NOT_ALLOWED');

    const exhaustedClient = createAIGatewayClient({
      baseUrl: 'https://ai.example.com/v1',
      jwtSecret: 'test-shared-gateway-secret-at-least-32-chars',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: { code: 'insufficient_quota', message: 'No credits left' } }),
          { status: 402 },
        ),
    });

    const status = await exhaustedClient.checkQuota({ id: 'u_1', role: 'viewer' });
    expect(status.available).toBe(false);
    expect(status.remainingTokens).toBe(0);
  });
});

describe('Workflow — SSE Generate Handler & Persistence', () => {
  const authedPort: AuthPort = {
    async getCurrentUser() {
      return { id: 'user_a', role: 'editor' };
    },
    async requireUser() {
      return { id: 'user_a', role: 'editor' };
    },
    isRoleAllowed: () => true,
  };

  function createGenerateMockPrisma(ownerId = 'user_a') {
    const runs: Array<Record<string, unknown>> = [];
    const targets: Array<Record<string, unknown>> = [];
    let campaignStatus = 'draft';

    const prisma = {
      wfCampaign: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === 'cmp_1'
            ? {
                id: 'cmp_1',
                userId: ownerId,
                productName: 'Voocii',
                productContext: 'Product context',
                customInstructions: null,
                tone: 'geek',
                language: 'zh',
                targetPlatforms: ['x'],
                template: null,
                assets: [],
              }
            : null,
        update: async ({ data }: { data: { status: string } }) => {
          campaignStatus = data.status;
          return { id: 'cmp_1', status: campaignStatus };
        },
      },
      wfSetting: {
        findUnique: async () => ({
          id: 'default',
          gatewayBaseUrl: 'https://ai.voocii.com/v1',
          gatewayAppSource: null,
          gatewayJwtIssuer: null,
          gatewayJwtAudience: null,
          textModel: 'qwen3.8-max-0902',
          imageModel: null,
          videoModel: null,
        }),
      },
      wfGenerationRun: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: `run_${runs.length + 1}`, ...data };
          runs.push(row);
          return row;
        },
        update: async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const row = runs.find((r) => r.id === where.id);
          if (row) Object.assign(row, data);
          return row;
        },
      },
      wfPublishTarget: {
        createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
          targets.push(...data);
          return { count: data.length };
        },
      },
    } as unknown as PrismaClient;

    return { prisma, runs, targets, getCampaignStatus: () => campaignStatus };
  }

  it('streams status, heartbeat, delta, done and persists token usage', async () => {
    const { prisma, runs, targets, getCampaignStatus } = createGenerateMockPrisma();

    const aiGateway: AIGatewayPort = {
      async *streamTextGeneration() {
        await new Promise((r) => setTimeout(r, 25));
        yield { delta: '{"summary":"S",' };
        yield {
          delta: '"platforms":{"x":{"posts":["Hi"]}}}',
          usage: { promptTokens: 120, completionTokens: 45 },
        };
      },
    };

    const res = await handleGenerateRequest(
      new Request('http://localhost/api/workflow/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId: 'cmp_1', mode: 'fresh' }),
      }),
      {
        auth: authedPort,
        prisma,
        aiGateway,
        heartbeatIntervalMs: 10,
      },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    const sseText = await res.text();
    expect(sseText).toContain('event: status');
    expect(sseText).toContain('"stage":"thinking"');
    expect(sseText).toContain(': ping');
    expect(sseText).toContain('event: delta');
    expect(sseText).toContain('event: done');

    expect(runs).toHaveLength(1);
    expect(runs[0]?.status).toBe('succeeded');
    expect(runs[0]?.promptTokens).toBe(120);
    expect(runs[0]?.completionTokens).toBe(45);
    expect(targets).toHaveLength(1);
    expect(targets[0]?.platform).toBe('x');
    expect(getCampaignStatus()).toBe('ready');
  });

  it('does not persist failed run and emits SSE error event on 402 insufficient_quota', async () => {
    const { prisma, runs, targets, getCampaignStatus } = createGenerateMockPrisma();

    const aiGateway: AIGatewayPort = {
      streamTextGeneration() {
        return {
          [Symbol.asyncIterator]() {
            return {
              async next() {
                throw new AIGatewayError(
                  'Quota exceeded',
                  402,
                  'INSUFFICIENT_QUOTA',
                  'insufficient_quota',
                );
              },
            };
          },
        };
      },
    };

    const res = await handleGenerateRequest(
      new Request('http://localhost/api/workflow/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId: 'cmp_1', mode: 'fresh' }),
      }),
      { auth: authedPort, prisma, aiGateway, heartbeatIntervalMs: 1000 },
    );

    const sseText = await res.text();
    expect(sseText).toContain('event: error');
    expect(sseText).toContain('INSUFFICIENT_QUOTA');
    expect(runs).toHaveLength(0);
    expect(targets).toHaveLength(0);
    expect(getCampaignStatus()).toBe('draft');
  });

  it('enforces per-user rate limit on generation requests with 429', async () => {
    const { prisma } = createGenerateMockPrisma('user_rate_limit_test');
    const rateLimitedAuth: AuthPort = {
      async getCurrentUser() {
        return { id: 'user_rate_limit_test', role: 'editor', name: 'Tester' };
      },
      async requireUser() {
        return { id: 'user_rate_limit_test', role: 'editor', name: 'Tester' };
      },
      isRoleAllowed() {
        return true;
      },
    };
    const aiGateway: AIGatewayPort = {
      async *streamTextGeneration() {
        yield { delta: '{"summary":"ok","platforms":{"x":{"posts":["Hi"]}}}' };
      },
    };
    const makeReq = () =>
      new Request('http://localhost/api/workflow/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId: 'cmp_1', mode: 'fresh' }),
      });
    const deps = {
      auth: rateLimitedAuth,
      prisma,
      aiGateway,
      heartbeatIntervalMs: 1000,
      rateLimit: { windowMs: 60_000, maxRequests: 1 },
    };

    const firstRes = await handleGenerateRequest(makeReq(), deps);
    expect(firstRes.status).toBe(200);
    await firstRes.text();

    const secondRes = await handleGenerateRequest(makeReq(), deps);
    expect(secondRes.status).toBe(429);
    const errJson = (await secondRes.json()) as { code?: string };
    expect(errJson.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('rejects generation with 400 when campaign productContext is empty', async () => {
    const emptyDraftPrisma = {
      wfCampaign: {
        findUnique: async () => ({
          id: 'cmp_empty',
          title: 'Empty Draft',
          userId: 'user_empty_ctx_test',
          productName: '',
          productContext: '   ',
          customInstructions: null,
          tone: 'geek',
          language: 'zh',
          targetPlatforms: ['x'],
          template: null,
          assets: [],
        }),
      },
    } as unknown as PrismaClient;

    const emptyCtxAuth: AuthPort = {
      async getCurrentUser() {
        return { id: 'user_empty_ctx_test', role: 'editor', name: 'Tester' };
      },
      async requireUser() {
        return { id: 'user_empty_ctx_test', role: 'editor', name: 'Tester' };
      },
      isRoleAllowed() {
        return true;
      },
    };

    const res = await handleGenerateRequest(
      new Request('http://localhost/api/workflow/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId: 'cmp_empty', mode: 'fresh' }),
      }),
      {
        auth: emptyCtxAuth,
        prisma: emptyDraftPrisma,
        rateLimit: false,
      },
    );

    expect(res.status).toBe(400);
    const json = (await res.json()) as { code?: string; error?: string };
    expect(json.code).toBe('BAD_REQUEST');
    expect(json.error).toContain('产品文档');
  });
});
