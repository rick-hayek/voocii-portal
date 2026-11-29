import type { PrismaClient } from '@portal/db';
import { AIGatewayError, type QuotaPort } from '../core/ports/ai-gateway';
import { type AuthPort, WorkflowAuthError, type WorkflowUser } from '../core/ports/auth';
import { createAIGatewayClientFromSettings } from './ai-gateway';

export interface WorkflowServerDeps {
  auth: AuthPort;
  prisma?: PrismaClient;
  quota?: QuotaPort;
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * Guard any workflow HTTP handler with AuthPort verification.
 */
export async function withWorkflowAuth(
  req: Request,
  deps: WorkflowServerDeps,
  handler: (user: WorkflowUser) => Promise<Response>,
): Promise<Response> {
  try {
    const user = await deps.auth.requireUser(req);
    return await handler(user);
  } catch (err) {
    if (err instanceof WorkflowAuthError) {
      return jsonResponse({ error: err.message, code: err.code }, err.status);
    }
    return jsonResponse({ error: 'Internal workflow server error', code: 'INTERNAL_ERROR' }, 500);
  }
}

/**
 * Authenticated health/session check endpoint for Milestone 1.1 smoke verification.
 */
export async function handleHealthRequest(
  req: Request,
  deps: WorkflowServerDeps,
): Promise<Response> {
  return withWorkflowAuth(req, deps, async (user) =>
    jsonResponse(
      {
        ok: true,
        module: '@portal/workflow',
        user: {
          id: user.id,
          role: user.role,
          name: user.name ?? null,
        },
      },
      200,
    ),
  );
}

/**
 * Query AI Gateway remaining quota for the current authenticated user.
 */
export async function handleQuotaRequest(
  req: Request,
  deps: WorkflowServerDeps,
): Promise<Response> {
  return withWorkflowAuth(req, deps, async (user) => {
    try {
      const quotaClient =
        deps.quota ??
        (deps.prisma
          ? await createAIGatewayClientFromSettings(deps.prisma, { request: req })
          : null);
      if (!quotaClient) {
        return jsonResponse(
          { ok: false, error: 'Prisma client is not configured', code: 'CONFIG_ERROR' },
          500,
        );
      }
      const quota = await quotaClient.checkQuota(user, req.signal);
      return jsonResponse({ ok: true, quota }, 200);
    } catch (err) {
      if (err instanceof AIGatewayError) {
        return jsonResponse(
          {
            ok: false,
            error: err.message,
            code: err.code,
            upstreamCode: err.upstreamCode,
          },
          err.status,
        );
      }
      return jsonResponse(
        { ok: false, error: 'Failed to query AI Gateway quota', code: 'GATEWAY_ERROR' },
        502,
      );
    }
  });
}

/**
 * Thin placeholder for R2 presign upload endpoint (deferred per Milestone 1.3 plan).
 */
export async function handleUploadPresignRequest(
  req: Request,
  deps: WorkflowServerDeps,
): Promise<Response> {
  return withWorkflowAuth(req, deps, async () =>
    jsonResponse(
      {
        error: 'R2 presigned upload is deferred until R2 CORS is configured',
        code: 'NOT_IMPLEMENTED',
      },
      501,
    ),
  );
}
