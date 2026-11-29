import type { PrismaClient } from '@portal/db';
import { TRPCError } from '@trpc/server';
import { AIGatewayError, type AIGatewayPort } from '../core/ports/ai-gateway';
import type { AuthPort, WorkflowUser } from '../core/ports/auth';
import { createAIGatewayClientFromSettings } from './ai-gateway';
import { withWorkflowAuth } from './http-handlers';
import { createWorkflowCaller } from './router';

export interface WorkflowCrudDeps {
  auth: AuthPort;
  prisma: PrismaClient;
}

export interface WorkflowAdminModelsDeps {
  auth: AuthPort;
  prisma?: PrismaClient;
  aiGateway?: AIGatewayPort;
}

export interface WorkflowImageUploadDeps extends WorkflowCrudDeps {
  uploadImageToStorage?: (filename: string, buffer: Buffer, mimeType: string) => Promise<string>;
}

const MAX_RELAY_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function serializeJson(data: unknown, status = 200): Response {
  const body = JSON.stringify(data, (_key, value) =>
    typeof value === 'bigint' ? Number(value) : value,
  );
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function mapTrpcErrorStatus(code: TRPCError['code']): number {
  switch (code) {
    case 'UNAUTHORIZED':
      return 401;
    case 'FORBIDDEN':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'BAD_REQUEST':
      return 400;
    default:
      return 500;
  }
}

async function runWithCaller(
  req: Request,
  deps: WorkflowCrudDeps,
  fn: (caller: ReturnType<typeof createWorkflowCaller>, user: WorkflowUser) => Promise<Response>,
): Promise<Response> {
  return withWorkflowAuth(req, { auth: deps.auth }, async (user) => {
    try {
      const caller = createWorkflowCaller({
        prisma: deps.prisma,
        session: { user },
      });
      return await fn(caller, user);
    } catch (err) {
      if (err instanceof TRPCError) {
        return serializeJson({ error: err.message, code: err.code }, mapTrpcErrorStatus(err.code));
      }
      if (err instanceof SyntaxError) {
        return serializeJson({ error: 'Invalid JSON request body', code: 'BAD_REQUEST' }, 400);
      }
      const message = err instanceof Error ? err.message : 'Workflow operation failed';
      return serializeJson({ error: message, code: 'INTERNAL_ERROR' }, 500);
    }
  });
}

export async function handleCampaignsCollection(
  req: Request,
  deps: WorkflowCrudDeps,
): Promise<Response> {
  return runWithCaller(req, deps, async (caller) => {
    if (req.method === 'GET') {
      const campaigns = await caller.campaign.list();
      return serializeJson({ ok: true, campaigns });
    }
    if (req.method === 'POST') {
      const body = (await req.json()) as Record<string, unknown>;
      const campaign = await caller.campaign.create(body as never);
      return serializeJson({ ok: true, campaign }, 201);
    }
    return serializeJson({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
  });
}

export async function handleCampaignItem(
  req: Request,
  id: string,
  deps: WorkflowCrudDeps,
): Promise<Response> {
  return runWithCaller(req, deps, async (caller) => {
    if (req.method === 'GET') {
      const campaign = await caller.campaign.getById({ id });
      return serializeJson({ ok: true, campaign });
    }
    if (req.method === 'PATCH') {
      const body = (await req.json()) as Record<string, unknown>;
      const campaign = await caller.campaign.update({ ...body, id } as never);
      return serializeJson({ ok: true, campaign });
    }
    if (req.method === 'DELETE') {
      const result = await caller.campaign.delete({ id });
      return serializeJson({ ok: true, ...result });
    }
    return serializeJson({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
  });
}

export async function handleTemplatesCollection(
  req: Request,
  deps: WorkflowCrudDeps,
): Promise<Response> {
  return runWithCaller(req, deps, async (caller) => {
    if (req.method === 'GET') {
      const templates = await caller.template.list();
      return serializeJson({ ok: true, templates });
    }
    if (req.method === 'POST') {
      const body = (await req.json()) as Record<string, unknown>;
      const template = await caller.template.create(body as never);
      return serializeJson({ ok: true, template }, 201);
    }
    return serializeJson({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
  });
}

export async function handleAssetsCollection(
  req: Request,
  deps: WorkflowCrudDeps,
): Promise<Response> {
  return runWithCaller(req, deps, async (caller) => {
    if (req.method === 'POST') {
      const body = (await req.json()) as Record<string, unknown>;
      const asset = await caller.asset.create(body as never);
      return serializeJson({ ok: true, asset }, 201);
    }
    return serializeJson({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
  });
}

export async function handleAssetItem(
  req: Request,
  id: string,
  deps: WorkflowCrudDeps,
): Promise<Response> {
  return runWithCaller(req, deps, async (caller) => {
    if (req.method === 'DELETE') {
      const result = await caller.asset.delete({ id });
      return serializeJson({ ok: true, ...result });
    }
    return serializeJson({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
  });
}

export async function handlePublishTargetItem(
  req: Request,
  id: string,
  deps: WorkflowCrudDeps,
): Promise<Response> {
  return runWithCaller(req, deps, async (caller) => {
    if (req.method === 'PATCH') {
      const body = (await req.json()) as Record<string, unknown>;
      const publishTarget = await caller.publishTarget.update({ ...body, id } as never);
      return serializeJson({ ok: true, publishTarget });
    }
    return serializeJson({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
  });
}

export async function handleImageUploadRelay(
  req: Request,
  deps: WorkflowImageUploadDeps,
): Promise<Response> {
  return runWithCaller(req, deps, async (caller, user) => {
    if (!deps.uploadImageToStorage) {
      return serializeJson(
        { error: 'R2 image upload adapter is not configured', code: 'NOT_IMPLEMENTED' },
        501,
      );
    }

    const formData = await req.formData();
    const file = formData.get('file');
    const campaignId = formData.get('campaignId');
    const assetRoleRaw = formData.get('assetRole');

    if (!(file instanceof File)) {
      return serializeJson({ error: 'Missing image file', code: 'BAD_REQUEST' }, 400);
    }
    if (typeof campaignId !== 'string' || !campaignId.trim()) {
      return serializeJson({ error: 'campaignId is required', code: 'BAD_REQUEST' }, 400);
    }
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
      return serializeJson(
        {
          error: 'Only PNG/JPG/WebP/GIF images are supported for relay upload',
          code: 'BAD_REQUEST',
        },
        400,
      );
    }
    if (file.size > MAX_RELAY_IMAGE_BYTES) {
      return serializeJson(
        {
          error: 'Image exceeds 4MB server relay limit (large direct upload is deferred in M1.3)',
          code: 'BAD_REQUEST',
        },
        400,
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const r2Key = `workflow/${user.id}/${campaignId}/${Date.now()}-${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    const publicUrl = await deps.uploadImageToStorage(r2Key, buffer, file.type);

    const assetRole =
      assetRoleRaw === 'photo' || assetRoleRaw === 'thumbnail' ? assetRoleRaw : 'screenshot';

    const asset = await caller.asset.create({
      campaignId,
      origin: 'user_upload',
      assetRole,
      r2Key,
      publicUrl,
      fileName: file.name,
      mimeType: file.type,
      fileSize: file.size,
    });

    return serializeJson({ ok: true, asset }, 201);
  });
}

export async function handleAdminModels(
  req: Request,
  deps: WorkflowAdminModelsDeps,
): Promise<Response> {
  return withWorkflowAuth(req, { auth: deps.auth }, async (user) => {
    if (user.role !== 'admin') {
      return serializeJson({ error: 'Admin access required', code: 'FORBIDDEN' }, 403);
    }

    try {
      const gateway =
        deps.aiGateway ??
        (deps.prisma
          ? await createAIGatewayClientFromSettings(deps.prisma, { request: req })
          : null);
      if (!gateway) {
        return serializeJson(
          { error: 'Prisma client is not configured', code: 'CONFIG_ERROR' },
          500,
        );
      }
      if (!gateway.listAdminModels) {
        return serializeJson(
          { error: 'AI Gateway listAdminModels is not implemented', code: 'NOT_IMPLEMENTED' },
          501,
        );
      }
      const models = await gateway.listAdminModels(user, req.signal);
      return serializeJson({ ok: true, models });
    } catch (err) {
      if (err instanceof AIGatewayError) {
        return serializeJson(
          { error: err.message, code: err.code, upstreamCode: err.upstreamCode },
          err.status,
        );
      }
      const message = err instanceof Error ? err.message : 'Failed to fetch AI Gateway models';
      return serializeJson({ error: message, code: 'GATEWAY_ERROR' }, 502);
    }
  });
}

export async function handleAdminSettings(req: Request, deps: WorkflowCrudDeps): Promise<Response> {
  return runWithCaller(req, deps, async (caller) => {
    if (req.method === 'GET') {
      const settings = await caller.adminSettings.get();
      return serializeJson({ ok: true, settings });
    }
    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = (await req.json()) as Record<string, unknown>;
      const settings = await caller.adminSettings.update(body as never);
      return serializeJson({ ok: true, settings });
    }
    return serializeJson({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
  });
}
