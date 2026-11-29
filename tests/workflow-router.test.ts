import type { PrismaClient } from '@portal/db';
import { SYSTEM_WORKFLOW_TEMPLATES } from '@portal/workflow/core';
import { createWorkflowCaller } from '@portal/workflow/server';
import type { TRPCError } from '@trpc/server';
import { describe, expect, it } from 'vitest';

interface TemplateRow {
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
  createdAt: Date;
  updatedAt: Date;
}

interface CampaignRow {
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
  createdAt: Date;
  updatedAt: Date;
}

interface AssetRow {
  id: string;
  userId: string;
  campaignId: string;
  origin: string;
  assetRole: string;
  r2Key: string;
  publicUrl: string;
  fileName: string | null;
  mimeType: string;
  fileSize: bigint;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  aiPrompt: string | null;
  createdAt: Date;
}

function createMockPrisma() {
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}_${++seq}`;
  const templates: TemplateRow[] = [];
  const campaigns: CampaignRow[] = [];
  const assets: AssetRow[] = [];

  const mock = {
    wfTemplate: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        return templates.filter((item) => {
          if (where?.formatType && item.formatType !== where.formatType) return false;
          if (where?.scenarioType && item.scenarioType !== where.scenarioType) return false;
          if (Array.isArray(where?.OR)) {
            return where.OR.some(
              (cond: { isSystem?: boolean; userId?: string }) =>
                (cond.isSystem !== undefined && item.isSystem === cond.isSystem) ||
                (cond.userId !== undefined && item.userId === cond.userId),
            );
          }
          return true;
        });
      },
      findUnique: async ({ where }: { where: { id: string } }) =>
        templates.find((item) => item.id === where.id) ?? null,
      create: async ({ data }: { data: Partial<TemplateRow> & { name: string } }) => {
        const now = new Date();
        const row: TemplateRow = {
          id: nextId('tpl'),
          slug: data.slug ?? null,
          userId: data.userId ?? null,
          name: data.name,
          description: data.description ?? null,
          formatType: data.formatType ?? 'text',
          scenarioType: data.scenarioType ?? 'launch',
          systemPrompt: data.systemPrompt ?? '',
          inputSchema: data.inputSchema ?? null,
          outputSchema: data.outputSchema ?? null,
          isSystem: data.isSystem ?? false,
          sortOrder: data.sortOrder ?? 100,
          createdAt: now,
          updatedAt: now,
        };
        templates.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<TemplateRow> }) => {
        const row = templates.find((item) => item.id === where.id);
        if (!row) throw new Error('Template not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const idx = templates.findIndex((item) => item.id === where.id);
        if (idx >= 0) templates.splice(idx, 1);
      },
    },
    wfCampaign: {
      findMany: async ({ where }: { where: { userId: string; status?: string } }) =>
        campaigns
          .filter(
            (item) =>
              item.userId === where.userId && (!where.status || item.status === where.status),
          )
          .map((item) => ({
            ...item,
            template: templates.find((tpl) => tpl.id === item.templateId) ?? null,
            _count: {
              assets: assets.filter((a) => a.campaignId === item.id).length,
              generationRuns: 0,
              publishTargets: 0,
            },
          })),
      findUnique: async ({ where }: { where: { id: string } }) =>
        campaigns.find((item) => item.id === where.id) ?? null,
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
        const row = campaigns.find((item) => item.id === where.id);
        if (!row) throw new Error('Campaign not found');
        return {
          ...row,
          template: templates.find((tpl) => tpl.id === row.templateId) ?? null,
          assets: assets.filter((a) => a.campaignId === row.id),
          generationRuns: [],
          publishTargets: [],
        };
      },
      create: async ({
        data,
      }: {
        data: Partial<CampaignRow> & { userId: string; title: string };
      }) => {
        const now = new Date();
        const row: CampaignRow = {
          id: nextId('cmp'),
          userId: data.userId,
          title: data.title,
          templateId: data.templateId ?? null,
          productName: data.productName ?? '',
          productContext: data.productContext ?? '',
          customInstructions: data.customInstructions ?? null,
          tone: data.tone ?? null,
          language: data.language ?? 'zh',
          targetPlatforms: data.targetPlatforms ?? ['x', 'youtube'],
          sourceProjectId: data.sourceProjectId ?? null,
          status: data.status ?? 'draft',
          createdAt: now,
          updatedAt: now,
        };
        campaigns.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<CampaignRow> }) => {
        const row = campaigns.find((item) => item.id === where.id);
        if (!row) throw new Error('Campaign not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const idx = campaigns.findIndex((item) => item.id === where.id);
        if (idx >= 0) campaigns.splice(idx, 1);
      },
    },
    wfMediaAsset: {
      findMany: async ({ where }: { where: { campaignId: string; userId: string } }) =>
        assets.filter(
          (item) => item.campaignId === where.campaignId && item.userId === where.userId,
        ),
      findUnique: async ({ where }: { where: { id: string } }) =>
        assets.find((item) => item.id === where.id) ?? null,
      create: async ({ data }: { data: Omit<AssetRow, 'id' | 'createdAt'> }) => {
        const row: AssetRow = {
          ...data,
          id: nextId('ast'),
          createdAt: new Date(),
        };
        assets.push(row);
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const idx = assets.findIndex((item) => item.id === where.id);
        if (idx >= 0) assets.splice(idx, 1);
      },
    },
  };

  return mock as unknown as PrismaClient;
}

describe('Workflow — Preset Templates', () => {
  it('defines 9 system preset templates covering 3 formats × 3 scenarios', () => {
    expect(SYSTEM_WORKFLOW_TEMPLATES).toHaveLength(9);

    const combos = new Set(
      SYSTEM_WORKFLOW_TEMPLATES.map((tpl) => `${tpl.formatType}:${tpl.scenarioType}`),
    );
    expect(combos.size).toBe(9);

    for (const format of ['text', 'text_image', 'text_video']) {
      for (const scenario of ['launch', 'release_update', 'feature']) {
        expect(combos.has(`${format}:${scenario}`)).toBe(true);
      }
    }
  });
});

describe('Workflow — tRPC Router Ownership & CRUD', () => {
  it('rejects unauthenticated callers with UNAUTHORIZED', async () => {
    const prisma = createMockPrisma();
    const anonCaller = createWorkflowCaller({ prisma, session: null });

    await expect(anonCaller.campaign.list()).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    } satisfies Partial<TRPCError>);
  });

  it('enforces campaign userId ownership across list, getById, update, and delete', async () => {
    const prisma = createMockPrisma();
    const userACaller = createWorkflowCaller({
      prisma,
      session: { user: { id: 'user_a', role: 'viewer' } },
    });
    const userBCaller = createWorkflowCaller({
      prisma,
      session: { user: { id: 'user_b', role: 'editor' } },
    });

    const created = await userACaller.campaign.create({
      title: 'Launch Portal v2',
      productName: 'Voocii Portal',
      productContext: 'All-in-one personal portal with AI workflow studio.',
    });

    expect(created.userId).toBe('user_a');
    expect(created.status).toBe('draft');

    const userAList = await userACaller.campaign.list();
    const userBList = await userBCaller.campaign.list();
    expect(userAList).toHaveLength(1);
    expect(userBList).toHaveLength(0);

    await expect(userBCaller.campaign.getById({ id: created.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(
      userBCaller.campaign.update({ id: created.id, title: 'Hijacked' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(userBCaller.campaign.delete({ id: created.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const updated = await userACaller.campaign.update({
      id: created.id,
      status: 'ready',
    });
    expect(updated.status).toBe('ready');

    const deleted = await userACaller.campaign.delete({ id: created.id });
    expect(deleted.success).toBe(true);
  });

  it('allows creating a draft campaign with only a title and updating partial fields', async () => {
    const prisma = createMockPrisma();
    const caller = createWorkflowCaller({
      prisma,
      session: { user: { id: 'user_quick', role: 'editor' } },
    });

    const draft = await caller.campaign.create({
      title: 'Quick Draft Campaign',
    });

    expect(draft.title).toBe('Quick Draft Campaign');
    expect(draft.productName).toBe('');
    expect(draft.productContext).toBe('');
    expect(draft.tone).toBe('geek');
    expect(draft.language).toBe('zh');
    expect(draft.targetPlatforms).toEqual(['x', 'youtube']);

    const updated = await caller.campaign.update({
      id: draft.id,
      productName: 'Voocii',
      productContext: '',
    });
    expect(updated.productName).toBe('Voocii');
    expect(updated.productContext).toBe('');
  });

  it('enforces system vs personal template permissions', async () => {
    const prisma = createMockPrisma();
    const adminCaller = createWorkflowCaller({
      prisma,
      session: { user: { id: 'admin_1', role: 'admin' } },
    });
    const viewerCaller = createWorkflowCaller({
      prisma,
      session: { user: { id: 'viewer_1', role: 'viewer' } },
    });
    const otherCaller = createWorkflowCaller({
      prisma,
      session: { user: { id: 'editor_1', role: 'editor' } },
    });

    await expect(
      viewerCaller.template.create({
        name: 'Attempted System Template',
        formatType: 'text',
        scenarioType: 'launch',
        systemPrompt: 'Prompt',
        isSystem: true,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const sysTpl = await adminCaller.template.create({
      slug: 'sys-custom',
      name: 'System Preset',
      formatType: 'text',
      scenarioType: 'launch',
      systemPrompt: 'System prompt',
      isSystem: true,
    });
    expect(sysTpl.userId).toBeNull();

    const viewerTpl = await viewerCaller.template.create({
      name: 'My Personal Template',
      formatType: 'text_image',
      scenarioType: 'feature',
      systemPrompt: 'Personal prompt',
    });
    expect(viewerTpl.userId).toBe('viewer_1');

    // Viewer can list both system template and own template, but not edit system template
    const viewerTemplates = await viewerCaller.template.list();
    expect(viewerTemplates).toHaveLength(2);

    await expect(
      viewerCaller.template.update({ id: sysTpl.id, name: 'Modified' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // Another user cannot view or edit viewer's private template
    await expect(otherCaller.template.getById({ id: viewerTpl.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(otherCaller.template.delete({ id: viewerTpl.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('enforces campaign and asset ownership for media assets', async () => {
    const prisma = createMockPrisma();
    const userACaller = createWorkflowCaller({
      prisma,
      session: { user: { id: 'user_a', role: 'viewer' } },
    });
    const userBCaller = createWorkflowCaller({
      prisma,
      session: { user: { id: 'user_b', role: 'viewer' } },
    });

    const campaign = await userACaller.campaign.create({
      title: 'Asset Ownership Test',
      productName: 'Test App',
      productContext: 'Demo context',
    });

    await expect(
      userBCaller.asset.create({
        campaignId: campaign.id,
        assetRole: 'screenshot',
        r2Key: 'workflow/user_b/shot.png',
        publicUrl: 'https://cdn.example.com/shot.png',
        mimeType: 'image/png',
        fileSize: 1024,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const asset = await userACaller.asset.create({
      campaignId: campaign.id,
      assetRole: 'screenshot',
      r2Key: 'workflow/user_a/shot.png',
      publicUrl: 'https://cdn.example.com/shot.png',
      mimeType: 'image/png',
      fileSize: 2048,
      width: 1280,
      height: 720,
    });
    expect(asset.fileSize).toBe(2048n);

    await expect(
      userBCaller.asset.listByCampaign({ campaignId: campaign.id }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await expect(userBCaller.asset.delete({ id: asset.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const listed = await userACaller.asset.listByCampaign({ campaignId: campaign.id });
    expect(listed).toHaveLength(1);

    const deleted = await userACaller.asset.delete({ id: asset.id });
    expect(deleted.success).toBe(true);
  });
});
