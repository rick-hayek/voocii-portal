import type { PrismaClient } from '@portal/db';
import {
  type AIGatewayPort,
  type AuthPort,
  formatPlatformContentForCopy,
  validateXPostLength,
  validateYouTubeTitle,
  WorkflowAuthError,
} from '@portal/workflow/core';
import {
  createAIGatewayClient,
  handleCampaignItem,
  handleCampaignsCollection,
  handleGenerateRequest,
  handlePublishTargetItem,
} from '@portal/workflow/server';
import { describe, expect, it } from 'vitest';

describe('Workflow — Platform Validators & Copy Formatting', () => {
  it('validates X.com 280 character limit accurately', () => {
    expect(validateXPostLength('')).toEqual({
      length: 0,
      maxLength: 280,
      remaining: 280,
      valid: false,
    });
    expect(validateXPostLength('a'.repeat(280))).toEqual({
      length: 280,
      maxLength: 280,
      remaining: 0,
      valid: true,
    });
    expect(validateXPostLength('a'.repeat(281))).toEqual({
      length: 281,
      maxLength: 280,
      remaining: -1,
      valid: false,
    });
  });

  it('validates YouTube 100 character title limit', () => {
    expect(validateYouTubeTitle('Launch Video').valid).toBe(true);
    expect(validateYouTubeTitle('x'.repeat(101)).valid).toBe(false);
  });

  it('formats structured platform content for one-click copy', () => {
    const xCopy = formatPlatformContentForCopy('x', {
      posts: ['First tweet', 'Second tweet'],
      hashtags: ['#AI', '#Launch'],
    });
    expect(xCopy).toContain('First tweet');
    expect(xCopy).toContain('Second tweet');
    expect(xCopy).toContain('#AI #Launch');

    const ytCopy = formatPlatformContentForCopy('youtube', {
      titles: ['Title A'],
      description: 'Video desc',
      tags: ['ai', 'portal'],
    });
    expect(ytCopy).toContain('1. Title A');
    expect(ytCopy).toContain('Video desc');
    expect(ytCopy).toContain('ai, portal');
  });

  it('parses AI Gateway token_balance and total_tokens_used quota format', async () => {
    const client = createAIGatewayClient({
      baseUrl: 'https://ai.voocii.com/v1',
      jwtSecret: 'test-shared-gateway-secret-at-least-32-chars',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            code: 0,
            message: 'success',
            data: {
              user_id: 'u_1',
              token_balance: 50000,
              total_tokens_used: 1200,
              status: 'active',
            },
          }),
          { status: 200 },
        ),
    });

    const quota = await client.checkQuota({ id: 'u_1', role: 'viewer' });
    expect(quota.available).toBe(true);
    expect(quota.remainingTokens).toBe(50000);
    expect(quota.usedTokens).toBe(1200);
  });
});

describe('Workflow — End-to-End P0 MVP Smoke Flow', () => {
  const unauthPort: AuthPort = {
    async getCurrentUser() {
      return null;
    },
    async requireUser() {
      throw new WorkflowAuthError('Authentication required', 401);
    },
    isRoleAllowed: () => false,
  };

  const userPort: AuthPort = {
    async getCurrentUser() {
      return { id: 'user_smoke', role: 'viewer' };
    },
    async requireUser() {
      return { id: 'user_smoke', role: 'viewer' };
    },
    isRoleAllowed: () => true,
  };

  it('blocks unauthenticated REST access with 401', async () => {
    const res = await handleCampaignsCollection(
      new Request('http://localhost/api/workflow/campaigns'),
      { auth: unauthPort, prisma: {} as PrismaClient },
    );
    expect(res.status).toBe(401);
  });

  it('executes create campaign -> SSE generate -> manual publish archive -> reload persistence', async () => {
    const campaigns: Array<Record<string, unknown>> = [];
    const runs: Array<Record<string, unknown>> = [];
    const targets: Array<Record<string, unknown>> = [];

    const prisma = {
      wfCampaign: {
        findMany: async () => campaigns,
        findUnique: async ({ where }: { where: { id: string } }) => {
          const cmp = campaigns.find((c) => c.id === where.id);
          return cmp ? { ...cmp, template: null, assets: [] } : null;
        },
        findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
          const cmp = campaigns.find((c) => c.id === where.id);
          if (!cmp) throw new Error('Not found');
          return {
            ...cmp,
            template: null,
            assets: [],
            generationRuns: runs.filter((r) => r.campaignId === cmp.id),
            publishTargets: targets.filter((t) => t.campaignId === cmp.id),
          };
        },
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const row = {
            id: `cmp_${campaigns.length + 1}`,
            ...data,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          campaigns.push(row);
          return row;
        },
        update: async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const row = campaigns.find((c) => c.id === where.id);
          if (row) Object.assign(row, data, { updatedAt: new Date() });
          return row;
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
          const row = { id: `run_${runs.length + 1}`, ...data, createdAt: new Date() };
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
        findUnique: async ({ where }: { where: { id: string } }) =>
          targets.find((t) => t.id === where.id) ?? null,
        createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
          for (const item of data) {
            targets.push({
              id: `tgt_${targets.length + 1}`,
              ...item,
              externalPostUrl: null,
              publishedAt: null,
              updatedAt: new Date(),
            });
          }
          return { count: data.length };
        },
        update: async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const row = targets.find((t) => t.id === where.id);
          if (row) Object.assign(row, data, { updatedAt: new Date() });
          return row;
        },
      },
    } as unknown as PrismaClient;

    // 1. Create campaign
    const createRes = await handleCampaignsCollection(
      new Request('http://localhost/api/workflow/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Smoke Launch',
          productName: 'Portal Studio',
          productContext: 'AI promotion studio',
          targetPlatforms: ['x'],
        }),
      }),
      { auth: userPort, prisma },
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as { campaign: { id: string } };
    const campaignId = createdJson.campaign.id;

    // 2. Generate via SSE
    const aiGateway: AIGatewayPort = {
      async *streamTextGeneration() {
        yield {
          delta: JSON.stringify({
            summary: 'Smoke summary',
            platforms: { x: { posts: ['Introducing Portal Studio!'], hashtags: ['#Portal'] } },
          }),
          usage: { promptTokens: 80, completionTokens: 30 },
        };
      },
    };

    const genRes = await handleGenerateRequest(
      new Request('http://localhost/api/workflow/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId, mode: 'fresh' }),
      }),
      { auth: userPort, prisma, aiGateway, heartbeatIntervalMs: 1000 },
    );
    const sseOutput = await genRes.text();
    expect(sseOutput).toContain('event: done');

    // 3. Mark manual published with externalPostUrl
    const targetId = String(targets[0]!.id);
    const patchRes = await handlePublishTargetItem(
      new Request(`http://localhost/api/workflow/publish-targets/${targetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'published_manual',
          externalPostUrl: 'https://x.com/voocii/status/123456',
        }),
      }),
      targetId,
      { auth: userPort, prisma },
    );
    expect(patchRes.status).toBe(200);

    // 4. Reload campaign and confirm persisted state
    const reloadRes = await handleCampaignItem(
      new Request(`http://localhost/api/workflow/campaigns/${campaignId}`),
      campaignId,
      { auth: userPort, prisma },
    );
    expect(reloadRes.status).toBe(200);
    const reloaded = (await reloadRes.json()) as {
      campaign: {
        status: string;
        generationRuns: Array<{ status: string }>;
        publishTargets: Array<{ status: string; externalPostUrl: string }>;
      };
    };
    expect(reloaded.campaign.status).toBe('ready');
    expect(reloaded.campaign.generationRuns[0]?.status).toBe('succeeded');
    expect(reloaded.campaign.publishTargets[0]?.status).toBe('published_manual');
    expect(reloaded.campaign.publishTargets[0]?.externalPostUrl).toBe(
      'https://x.com/voocii/status/123456',
    );
  });
});
