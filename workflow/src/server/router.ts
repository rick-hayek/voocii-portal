import { type Prisma, type PrismaClient, PrismaJsonNull } from '@portal/db';
import { initTRPC, TRPCError } from '@trpc/server';
import superjson from 'superjson';
import { z } from 'zod';
import { normalizeAppSource } from '../core/domain/gateway-jwt';
import { AIGatewayError } from '../core/ports/ai-gateway';
import { isWorkflowRoleAllowed } from '../core/ports/auth';

export interface WorkflowTrpcUser {
  id: string;
  role: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

export interface WorkflowTrpcContext {
  prisma: PrismaClient;
  session: {
    user: WorkflowTrpcUser;
  } | null;
}

const t = initTRPC.context<WorkflowTrpcContext>().create({
  transformer: superjson,
});

const workflowProcedure = t.procedure.use(({ ctx, next }) => {
  const user = ctx.session?.user;
  if (!user?.id) {
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Not authenticated' });
  }
  if (!isWorkflowRoleAllowed(user.role)) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Role not permitted for workflow' });
  }
  return next({
    ctx: {
      ...ctx,
      user,
    },
  });
});

const workflowAdminProcedure = workflowProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
  }
  return next();
});

const formatTypeSchema = z.enum(['text', 'text_image', 'text_video']);
const scenarioTypeSchema = z.enum(['launch', 'release_update', 'feature', 'custom']);
const campaignStatusSchema = z.enum(['draft', 'generating', 'ready', 'archived']);
const assetOriginSchema = z.enum(['user_upload', 'ai_generated']);
const assetRoleSchema = z.enum([
  'screenshot',
  'photo',
  'demo_video',
  'ai_image',
  'ai_video',
  'thumbnail',
]);
const platformSchema = z.enum(['x', 'youtube', 'xiaohongshu', 'linkedin', 'markdown']);
const jsonRecordSchema = z.record(z.string(), z.unknown());

function toNullableJsonInput(
  value: Record<string, unknown> | null | undefined,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (value === undefined) return undefined;
  if (value === null) return PrismaJsonNull;
  return value as Prisma.InputJsonValue;
}

async function requireOwnedCampaign(prisma: PrismaClient, campaignId: string, userId: string) {
  const campaign = await prisma.wfCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Campaign not found' });
  }
  if (campaign.userId !== userId) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
  }
  return campaign;
}

async function requireAccessibleTemplate(prisma: PrismaClient, templateId: string, userId: string) {
  const template = await prisma.wfTemplate.findUnique({ where: { id: templateId } });
  if (!template) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Template not found' });
  }
  if (!template.isSystem && template.userId !== userId) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
  }
  return template;
}

async function requireEditableTemplate(
  prisma: PrismaClient,
  templateId: string,
  user: WorkflowTrpcUser,
) {
  const template = await prisma.wfTemplate.findUnique({ where: { id: templateId } });
  if (!template) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Template not found' });
  }
  if (template.isSystem) {
    if (user.role !== 'admin') {
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: 'Only admins can modify system templates',
      });
    }
    return template;
  }
  if (template.userId !== user.id) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
  }
  return template;
}

async function requireOwnedAsset(prisma: PrismaClient, assetId: string, userId: string) {
  const asset = await prisma.wfMediaAsset.findUnique({ where: { id: assetId } });
  if (!asset) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Asset not found' });
  }
  if (asset.userId !== userId) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
  }
  return asset;
}

async function requireOwnedPublishTarget(prisma: PrismaClient, targetId: string, userId: string) {
  const target = await prisma.wfPublishTarget.findUnique({ where: { id: targetId } });
  if (!target) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Publish target not found' });
  }
  if (target.userId !== userId) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
  }
  return target;
}

const templateRouter = t.router({
  list: workflowProcedure
    .input(
      z
        .object({
          formatType: formatTypeSchema.optional(),
          scenarioType: scenarioTypeSchema.optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      return ctx.prisma.wfTemplate.findMany({
        where: {
          OR: [{ isSystem: true }, { userId: ctx.user.id }],
          ...(input?.formatType ? { formatType: input.formatType } : {}),
          ...(input?.scenarioType ? { scenarioType: input.scenarioType } : {}),
        },
        orderBy: [{ isSystem: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'desc' }],
      });
    }),

  getById: workflowProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      return requireAccessibleTemplate(ctx.prisma, input.id, ctx.user.id);
    }),

  create: workflowProcedure
    .input(
      z.object({
        slug: z.string().trim().min(1).max(100).optional(),
        name: z.string().trim().min(1).max(120),
        description: z.string().trim().max(500).optional(),
        formatType: formatTypeSchema,
        scenarioType: scenarioTypeSchema,
        systemPrompt: z.string().trim().min(1),
        inputSchema: jsonRecordSchema.nullable().optional(),
        outputSchema: jsonRecordSchema.nullable().optional(),
        isSystem: z.boolean().optional(),
        sortOrder: z.number().int().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const isSystem = Boolean(input.isSystem);
      if (isSystem && ctx.user.role !== 'admin') {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Only admins can create system templates',
        });
      }

      return ctx.prisma.wfTemplate.create({
        data: {
          slug: input.slug,
          userId: isSystem ? null : ctx.user.id,
          name: input.name,
          description: input.description,
          formatType: input.formatType,
          scenarioType: input.scenarioType,
          systemPrompt: input.systemPrompt,
          inputSchema: toNullableJsonInput(input.inputSchema),
          outputSchema: toNullableJsonInput(input.outputSchema),
          isSystem,
          sortOrder: input.sortOrder ?? 100,
        },
      });
    }),

  update: workflowProcedure
    .input(
      z.object({
        id: z.string().min(1),
        name: z.string().trim().min(1).max(120).optional(),
        description: z.string().trim().max(500).nullable().optional(),
        formatType: formatTypeSchema.optional(),
        scenarioType: scenarioTypeSchema.optional(),
        systemPrompt: z.string().trim().min(1).optional(),
        inputSchema: jsonRecordSchema.nullable().optional(),
        outputSchema: jsonRecordSchema.nullable().optional(),
        sortOrder: z.number().int().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireEditableTemplate(ctx.prisma, input.id, ctx.user);

      return ctx.prisma.wfTemplate.update({
        where: { id: input.id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.formatType !== undefined ? { formatType: input.formatType } : {}),
          ...(input.scenarioType !== undefined ? { scenarioType: input.scenarioType } : {}),
          ...(input.systemPrompt !== undefined ? { systemPrompt: input.systemPrompt } : {}),
          ...(input.inputSchema !== undefined
            ? { inputSchema: toNullableJsonInput(input.inputSchema) }
            : {}),
          ...(input.outputSchema !== undefined
            ? { outputSchema: toNullableJsonInput(input.outputSchema) }
            : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        },
      });
    }),

  delete: workflowProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await requireEditableTemplate(ctx.prisma, input.id, ctx.user);
      await ctx.prisma.wfTemplate.delete({ where: { id: input.id } });
      return { success: true, id: input.id };
    }),
});

const campaignRouter = t.router({
  list: workflowProcedure
    .input(
      z
        .object({
          status: campaignStatusSchema.optional(),
          limit: z.number().int().min(1).max(100).default(50),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      return ctx.prisma.wfCampaign.findMany({
        where: {
          userId: ctx.user.id,
          ...(input?.status ? { status: input.status } : {}),
        },
        take: input?.limit ?? 50,
        orderBy: { updatedAt: 'desc' },
        include: {
          template: {
            select: { id: true, slug: true, name: true, formatType: true, scenarioType: true },
          },
          _count: {
            select: {
              assets: true,
              generationRuns: { where: { status: 'succeeded' } },
              publishTargets: true,
            },
          },
        },
      });
    }),

  getById: workflowProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      await requireOwnedCampaign(ctx.prisma, input.id, ctx.user.id);

      return ctx.prisma.wfCampaign.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          template: true,
          assets: { orderBy: { createdAt: 'desc' } },
          generationRuns: {
            where: { status: 'succeeded' },
            orderBy: { createdAt: 'desc' },
            take: 20,
          },
          publishTargets: { orderBy: { updatedAt: 'desc' } },
        },
      });
    }),

  create: workflowProcedure
    .input(
      z.object({
        title: z.string().trim().min(1).max(160),
        templateId: z.string().min(1).optional(),
        productName: z.string().trim().max(120).default(''),
        productContext: z.string().trim().default(''),
        customInstructions: z.string().trim().max(4000).optional(),
        tone: z.string().trim().max(60).default('geek'),
        language: z.enum(['zh', 'en', 'bilingual']).default('zh'),
        targetPlatforms: z.array(platformSchema).min(1).default(['x', 'youtube']),
        sourceProjectId: z.string().min(1).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.templateId) {
        await requireAccessibleTemplate(ctx.prisma, input.templateId, ctx.user.id);
      }

      return ctx.prisma.wfCampaign.create({
        data: {
          userId: ctx.user.id,
          title: input.title,
          templateId: input.templateId ?? null,
          productName: input.productName,
          productContext: input.productContext,
          customInstructions: input.customInstructions,
          tone: input.tone,
          language: input.language,
          targetPlatforms: input.targetPlatforms,
          sourceProjectId: input.sourceProjectId,
          status: 'draft',
        },
      });
    }),

  update: workflowProcedure
    .input(
      z.object({
        id: z.string().min(1),
        title: z.string().trim().min(1).max(160).optional(),
        templateId: z.string().min(1).nullable().optional(),
        productName: z.string().trim().max(120).optional(),
        productContext: z.string().trim().optional(),
        customInstructions: z.string().trim().max(4000).nullable().optional(),
        tone: z.string().trim().max(60).nullable().optional(),
        language: z.enum(['zh', 'en', 'bilingual']).optional(),
        targetPlatforms: z.array(platformSchema).min(1).optional(),
        status: campaignStatusSchema.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireOwnedCampaign(ctx.prisma, input.id, ctx.user.id);

      if (input.templateId) {
        await requireAccessibleTemplate(ctx.prisma, input.templateId, ctx.user.id);
      }

      return ctx.prisma.wfCampaign.update({
        where: { id: input.id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.templateId !== undefined ? { templateId: input.templateId } : {}),
          ...(input.productName !== undefined ? { productName: input.productName } : {}),
          ...(input.productContext !== undefined ? { productContext: input.productContext } : {}),
          ...(input.customInstructions !== undefined
            ? { customInstructions: input.customInstructions }
            : {}),
          ...(input.tone !== undefined ? { tone: input.tone } : {}),
          ...(input.language !== undefined ? { language: input.language } : {}),
          ...(input.targetPlatforms !== undefined
            ? { targetPlatforms: input.targetPlatforms }
            : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      });
    }),

  delete: workflowProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await requireOwnedCampaign(ctx.prisma, input.id, ctx.user.id);
      await ctx.prisma.wfCampaign.delete({ where: { id: input.id } });
      return { success: true, id: input.id };
    }),
});

const assetRouter = t.router({
  listByCampaign: workflowProcedure
    .input(z.object({ campaignId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      await requireOwnedCampaign(ctx.prisma, input.campaignId, ctx.user.id);

      return ctx.prisma.wfMediaAsset.findMany({
        where: {
          campaignId: input.campaignId,
          userId: ctx.user.id,
        },
        orderBy: { createdAt: 'desc' },
      });
    }),

  create: workflowProcedure
    .input(
      z.object({
        campaignId: z.string().min(1),
        origin: assetOriginSchema.default('user_upload'),
        assetRole: assetRoleSchema,
        r2Key: z.string().trim().min(1),
        publicUrl: z.string().url(),
        fileName: z.string().trim().max(255).optional(),
        mimeType: z.string().trim().min(1).max(120),
        fileSize: z.union([z.number().int().nonnegative(), z.bigint().nonnegative()]),
        durationSec: z.number().int().nonnegative().optional(),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
        aiPrompt: z.string().trim().max(2000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireOwnedCampaign(ctx.prisma, input.campaignId, ctx.user.id);

      return ctx.prisma.wfMediaAsset.create({
        data: {
          userId: ctx.user.id,
          campaignId: input.campaignId,
          origin: input.origin,
          assetRole: input.assetRole,
          r2Key: input.r2Key,
          publicUrl: input.publicUrl,
          fileName: input.fileName,
          mimeType: input.mimeType,
          fileSize: BigInt(input.fileSize),
          durationSec: input.durationSec,
          width: input.width,
          height: input.height,
          aiPrompt: input.aiPrompt,
        },
      });
    }),

  delete: workflowProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await requireOwnedAsset(ctx.prisma, input.id, ctx.user.id);
      await ctx.prisma.wfMediaAsset.delete({ where: { id: input.id } });
      return { success: true, id: input.id };
    }),
});

export const workflowRouter = t.router({
  template: templateRouter,
  campaign: campaignRouter,
  asset: assetRouter,
  generationRun: t.router({
    listByCampaign: workflowProcedure
      .input(z.object({ campaignId: z.string().min(1) }))
      .query(async ({ ctx, input }) => {
        await requireOwnedCampaign(ctx.prisma, input.campaignId, ctx.user.id);
        return ctx.prisma.wfGenerationRun.findMany({
          where: { campaignId: input.campaignId, userId: ctx.user.id, status: 'succeeded' },
          orderBy: { createdAt: 'desc' },
          take: 30,
        });
      }),
  }),
  publishTarget: t.router({
    listByCampaign: workflowProcedure
      .input(z.object({ campaignId: z.string().min(1) }))
      .query(async ({ ctx, input }) => {
        await requireOwnedCampaign(ctx.prisma, input.campaignId, ctx.user.id);
        return ctx.prisma.wfPublishTarget.findMany({
          where: { campaignId: input.campaignId, userId: ctx.user.id },
          orderBy: { updatedAt: 'desc' },
        });
      }),
    update: workflowProcedure
      .input(
        z.object({
          id: z.string().min(1),
          adaptedContent: jsonRecordSchema.optional(),
          status: z
            .enum(['draft', 'ready_to_export', 'exported', 'published_manual', 'published_auto'])
            .optional(),
          externalPostUrl: z.string().url().nullable().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const existing = await requireOwnedPublishTarget(ctx.prisma, input.id, ctx.user.id);
        const nextStatus = input.status ?? existing.status;

        return ctx.prisma.wfPublishTarget.update({
          where: { id: input.id },
          data: {
            ...(input.adaptedContent !== undefined
              ? { adaptedContent: input.adaptedContent as Prisma.InputJsonValue }
              : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.externalPostUrl !== undefined
              ? { externalPostUrl: input.externalPostUrl }
              : {}),
            ...(nextStatus === 'published_manual' && !existing.publishedAt
              ? { publishedAt: new Date() }
              : {}),
          },
        });
      }),
  }),
  adminSettings: t.router({
    get: workflowAdminProcedure.query(async ({ ctx }) => {
      const row = await ctx.prisma.wfSetting.findUnique({
        where: { id: 'default' },
      });
      return {
        gatewayBaseUrl: row?.gatewayBaseUrl ?? null,
        gatewayAppSource: row?.gatewayAppSource ?? null,
        gatewayJwtIssuer: row?.gatewayJwtIssuer ?? null,
        gatewayJwtAudience: row?.gatewayJwtAudience ?? null,
        textModel: row?.textModel ?? null,
        imageModel: row?.imageModel ?? null,
        videoModel: row?.videoModel ?? null,
        updatedBy: row?.updatedBy ?? null,
        updatedAt: row?.updatedAt ?? null,
      };
    }),
    update: workflowAdminProcedure
      .input(
        z.object({
          gatewayBaseUrl: z
            .string()
            .trim()
            .url()
            .refine((val) => val.startsWith('http://') || val.startsWith('https://'), {
              message: 'AI Gateway Base URL must start with http:// or https://',
            })
            .nullable()
            .optional(),
          gatewayAppSource: z.string().trim().max(64).nullable().optional(),
          gatewayJwtIssuer: z.string().trim().max(300).nullable().optional(),
          gatewayJwtAudience: z.string().trim().max(300).nullable().optional(),
          textModel: z.string().trim().min(1).nullable().optional(),
          imageModel: z.string().trim().min(1).nullable().optional(),
          videoModel: z.string().trim().min(1).nullable().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const normalizedBaseUrl =
          input.gatewayBaseUrl === undefined
            ? undefined
            : input.gatewayBaseUrl === null
              ? null
              : input.gatewayBaseUrl.replace(/\/+$/, '');
        let normalizedAppSource: string | null | undefined;
        if (input.gatewayAppSource !== undefined) {
          try {
            normalizedAppSource = normalizeAppSource(input.gatewayAppSource) ?? null;
          } catch (err) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: err instanceof AIGatewayError ? err.message : 'Invalid app_source format',
            });
          }
        }
        const normalizedIssuer =
          input.gatewayJwtIssuer === undefined ? undefined : input.gatewayJwtIssuer?.trim() || null;
        const normalizedAudience =
          input.gatewayJwtAudience === undefined
            ? undefined
            : input.gatewayJwtAudience?.trim() || null;

        const row = await ctx.prisma.wfSetting.upsert({
          where: { id: 'default' },
          create: {
            id: 'default',
            gatewayBaseUrl: normalizedBaseUrl ?? null,
            gatewayAppSource: normalizedAppSource ?? null,
            gatewayJwtIssuer: normalizedIssuer ?? null,
            gatewayJwtAudience: normalizedAudience ?? null,
            textModel: input.textModel ?? null,
            imageModel: input.imageModel ?? null,
            videoModel: input.videoModel ?? null,
            updatedBy: ctx.user.id,
          },
          update: {
            ...(normalizedBaseUrl !== undefined ? { gatewayBaseUrl: normalizedBaseUrl } : {}),
            ...(normalizedAppSource !== undefined ? { gatewayAppSource: normalizedAppSource } : {}),
            ...(normalizedIssuer !== undefined ? { gatewayJwtIssuer: normalizedIssuer } : {}),
            ...(normalizedAudience !== undefined ? { gatewayJwtAudience: normalizedAudience } : {}),
            ...(input.textModel !== undefined ? { textModel: input.textModel } : {}),
            ...(input.imageModel !== undefined ? { imageModel: input.imageModel } : {}),
            ...(input.videoModel !== undefined ? { videoModel: input.videoModel } : {}),
            updatedBy: ctx.user.id,
          },
        });
        return {
          gatewayBaseUrl: row.gatewayBaseUrl ?? null,
          gatewayAppSource: row.gatewayAppSource ?? null,
          gatewayJwtIssuer: row.gatewayJwtIssuer ?? null,
          gatewayJwtAudience: row.gatewayJwtAudience ?? null,
          textModel: row.textModel ?? null,
          imageModel: row.imageModel ?? null,
          videoModel: row.videoModel ?? null,
          updatedBy: row.updatedBy ?? null,
          updatedAt: row.updatedAt ?? null,
        };
      }),
  }),
});

export type WorkflowRouter = typeof workflowRouter;
export const createWorkflowCaller = t.createCallerFactory(workflowRouter);
