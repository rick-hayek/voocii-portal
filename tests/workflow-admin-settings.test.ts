import type { PrismaClient } from '@portal/db';
import {
  type AIGatewayPort,
  type AuthPort,
  filterModelsForWorkflowSlot,
  WorkflowAuthError,
} from '@portal/workflow/core';
import {
  createAIGatewayClient,
  handleAdminModels,
  handleAdminSettings,
  handleGenerateRequest,
} from '@portal/workflow/server';
import { describe, expect, it } from 'vitest';

const adminPort: AuthPort = {
  async getCurrentUser() {
    return { id: 'admin_1', role: 'admin' };
  },
  async requireUser() {
    return { id: 'admin_1', role: 'admin' };
  },
  isRoleAllowed: () => true,
};

const viewerPort: AuthPort = {
  async getCurrentUser() {
    return { id: 'viewer_1', role: 'viewer' };
  },
  async requireUser() {
    return { id: 'viewer_1', role: 'viewer' };
  },
  isRoleAllowed: () => true,
};

const unauthPort: AuthPort = {
  async getCurrentUser() {
    return null;
  },
  async requireUser() {
    throw new WorkflowAuthError('Authentication required', 401);
  },
  isRoleAllowed: () => false,
};

describe('Workflow Admin — /v1/admin/models & Settings', () => {
  it('parses model_type & capabilities and filters by workflow slot (llm/multimodal/image/video/audio)', async () => {
    const client = createAIGatewayClient({
      baseUrl: 'https://ai.voocii.com/v1/',
      jwtSecret: 'test-shared-gateway-secret-at-least-32-chars',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            code: 0,
            message: 'success',
            data: {
              total: 5,
              items: [
                {
                  id: 'gpt-6-astra',
                  provider: 'openai',
                  model_type: 'multimodal',
                  capabilities: ['vision', 'reasoning', 'tool_use'],
                  min_role: 'vip',
                  is_active: 1,
                  sort_order: 2,
                },
                {
                  id: 'o4-mini',
                  provider: 'openai',
                  model_type: 'llm',
                  capabilities: ['reasoning', 'tool_use'],
                  min_role: 'user',
                  is_active: 1,
                  sort_order: 1,
                },
                {
                  id: 'flux-pro',
                  provider: 'bfl',
                  model_type: 'image',
                  capabilities: ['image_gen'],
                  is_active: 1,
                  sort_order: 3,
                },
                {
                  id: 'sora-2',
                  provider: 'openai',
                  model_type: 'video',
                  capabilities: ['video_gen'],
                  is_active: 1,
                  sort_order: 4,
                },
                {
                  id: 'whisper-2',
                  provider: 'openai',
                  model_type: 'audio',
                  capabilities: ['stt'],
                  is_active: 1,
                  sort_order: 5,
                },
              ],
            },
          }),
          { status: 200 },
        ),
    });

    const models = await client.listAdminModels!({ id: 'admin_1', role: 'admin' });
    expect(models[0]?.modelType).toBe('llm');
    expect(models[1]?.modelType).toBe('multimodal');
    expect(models[1]?.capabilities).toEqual(['vision', 'reasoning', 'tool_use']);

    expect(filterModelsForWorkflowSlot(models, 'text').map((m) => m.id)).toEqual([
      'o4-mini',
      'gpt-6-astra',
    ]);
    expect(filterModelsForWorkflowSlot(models, 'image').map((m) => m.id)).toEqual(['flux-pro']);
    expect(filterModelsForWorkflowSlot(models, 'video').map((m) => m.id)).toEqual(['sora-2']);
  });

  it('fetches active models from /v1/admin/models sorted by sort_order', async () => {
    const client = createAIGatewayClient({
      baseUrl: 'https://ai.voocii.com/v1/',
      jwtSecret: 'test-shared-gateway-secret-at-least-32-chars',
      fetchImpl: async (url, init) => {
        expect(url).toBe('https://ai.voocii.com/v1/admin/models');
        expect((init?.headers as Record<string, string>).Authorization).toMatch(/^Bearer /);
        return new Response(
          JSON.stringify({
            code: 0,
            message: 'success',
            data: {
              total: 3,
              items: [
                { id: 'qwen4-max', provider: 'qwen', min_role: 'vip', is_active: 1, sort_order: 2 },
                { id: 'disabled-m', provider: 'test', is_active: 0, sort_order: 1 },
                {
                  id: 'gpt-6.2-sol',
                  provider: 'openai',
                  min_role: 'user',
                  is_active: 1,
                  sort_order: 1,
                },
              ],
            },
          }),
          { status: 200 },
        );
      },
    });

    const models = await client.listAdminModels!({ id: 'admin_1', role: 'admin' });
    expect(models.map((m) => m.id)).toEqual(['gpt-6.2-sol', 'qwen4-max']);
    expect(models[0]?.minRole).toBe('user');
  });

  it('blocks unauthenticated (401) and non-admin (403) requests to admin endpoints', async () => {
    const gateway: AIGatewayPort = {
      async listAdminModels() {
        return [];
      },
      async *streamTextGeneration() {
        yield { delta: '' };
      },
    };

    const m401 = await handleAdminModels(
      new Request('http://localhost/api/workflow/admin/models'),
      {
        auth: unauthPort,
        aiGateway: gateway,
      },
    );
    expect(m401.status).toBe(401);

    const m403 = await handleAdminModels(
      new Request('http://localhost/api/workflow/admin/models'),
      {
        auth: viewerPort,
        aiGateway: gateway,
      },
    );
    expect(m403.status).toBe(403);

    const s403 = await handleAdminSettings(
      new Request('http://localhost/api/workflow/admin/settings'),
      { auth: viewerPort, prisma: {} as PrismaClient },
    );
    expect(s403.status).toBe(403);
  });

  it('allows admin to persist and read gateway connection and model settings', async () => {
    let row: {
      id: string;
      gatewayBaseUrl: string | null;
      gatewayAppSource: string | null;
      gatewayJwtIssuer: string | null;
      gatewayJwtAudience: string | null;
      textModel: string | null;
      imageModel: string | null;
      videoModel: string | null;
      updatedBy: string | null;
      updatedAt: Date;
    } | null = null;

    const prisma = {
      wfSetting: {
        findUnique: async () => row,
        upsert: async ({
          create,
          update,
        }: {
          create: NonNullable<typeof row>;
          update: Partial<NonNullable<typeof row>>;
        }) => {
          row = row
            ? { ...row, ...update, updatedAt: new Date() }
            : { ...create, updatedAt: new Date() };
          return row;
        },
      },
    } as unknown as PrismaClient;

    const putRes = await handleAdminSettings(
      new Request('http://localhost/api/workflow/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gatewayBaseUrl: 'https://ai.voocii.com/v1/',
          gatewayAppSource: ' Voocii.com ',
          gatewayJwtIssuer: 'https://voocii.com',
          gatewayJwtAudience: 'https://ai.voocii.com',
          textModel: 'qwen4-max',
          imageModel: 'flux-pro',
          videoModel: null,
        }),
      }),
      { auth: adminPort, prisma },
    );
    expect(putRes.status).toBe(200);
    const putJson = (await putRes.json()) as {
      ok: boolean;
      settings: {
        gatewayBaseUrl: string;
        gatewayAppSource: string | null;
        gatewayJwtIssuer: string;
        gatewayJwtAudience: string;
        textModel: string;
        imageModel: string;
        videoModel: string | null;
      };
    };
    expect(putJson.ok).toBe(true);
    expect(putJson.settings.gatewayBaseUrl).toBe('https://ai.voocii.com/v1');
    expect(putJson.settings.gatewayAppSource).toBe('voocii.com');
    expect(putJson.settings.gatewayJwtIssuer).toBe('https://voocii.com');
    expect(putJson.settings.gatewayJwtAudience).toBe('https://ai.voocii.com');
    expect(putJson.settings.textModel).toBe('qwen4-max');
    expect(putJson.settings.imageModel).toBe('flux-pro');
    expect(putJson.settings.videoModel).toBeNull();

    const invalidSourceRes = await handleAdminSettings(
      new Request('http://localhost/api/workflow/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gatewayAppSource: 'bad source!' }),
      }),
      { auth: adminPort, prisma },
    );
    expect(invalidSourceRes.status).toBe(400);

    const getRes = await handleAdminSettings(
      new Request('http://localhost/api/workflow/admin/settings'),
      { auth: adminPort, prisma },
    );
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as {
      settings: { gatewayBaseUrl: string; textModel: string; imageModel: string };
    };
    expect(getJson.settings.gatewayBaseUrl).toBe('https://ai.voocii.com/v1');
    expect(getJson.settings.textModel).toBe('qwen4-max');
    expect(getJson.settings.imageModel).toBe('flux-pro');
  });

  it('requires gatewayBaseUrl and textModel in wf_settings when generating', async () => {
    const campaignRecord = {
      id: 'cmp_1',
      userId: 'admin_1',
      productName: 'Voocii',
      productContext: 'Context',
      customInstructions: null,
      tone: 'geek',
      language: 'zh',
      targetPlatforms: ['x'],
      template: null,
      assets: [],
    };

    const prismaWithoutGateway = {
      wfCampaign: { findUnique: async () => campaignRecord },
      wfSetting: { findUnique: async () => null },
    } as unknown as PrismaClient;

    const gatewayRes = await handleGenerateRequest(
      new Request('http://localhost/api/workflow/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId: 'cmp_1', mode: 'fresh' }),
      }),
      { auth: adminPort, prisma: prismaWithoutGateway },
    );
    expect(gatewayRes.status).toBe(400);
    expect(((await gatewayRes.json()) as { code: string }).code).toBe('GATEWAY_NOT_CONFIGURED');

    const prismaWithoutModel = {
      wfCampaign: { findUnique: async () => campaignRecord },
      wfSetting: {
        findUnique: async () => ({
          id: 'default',
          gatewayBaseUrl: 'https://ai.voocii.com/v1',
          gatewayAppSource: null,
          gatewayJwtIssuer: null,
          gatewayJwtAudience: null,
          textModel: null,
        }),
      },
    } as unknown as PrismaClient;

    const modelRes = await handleGenerateRequest(
      new Request('http://localhost/api/workflow/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId: 'cmp_1', mode: 'fresh' }),
      }),
      { auth: adminPort, prisma: prismaWithoutModel },
    );
    expect(modelRes.status).toBe(400);
    expect(((await modelRes.json()) as { code: string }).code).toBe('MODEL_NOT_CONFIGURED');
  });
});
