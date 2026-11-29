import type { PrismaClient } from '@portal/db';
import type { WfCampaignDto, WfTemplateDto } from '../ui/types';
import { createWorkflowCaller, type WorkflowTrpcUser } from './router';

function toSerializableDto<T>(data: unknown): T {
  return JSON.parse(
    JSON.stringify(data, (_key, value) => (typeof value === 'bigint' ? Number(value) : value)),
  ) as T;
}

export interface WorkflowCampaignsInitialData {
  campaigns: WfCampaignDto[];
  templates: WfTemplateDto[];
}

/**
 * Prefetch serialized campaigns & templates on the server for `/workflow` SSR,
 * avoiding a client-side fetch waterfall on initial page load.
 */
export async function loadWorkflowCampaignsInitialData(
  prisma: PrismaClient,
  user: WorkflowTrpcUser,
): Promise<WorkflowCampaignsInitialData> {
  const caller = createWorkflowCaller({ prisma, session: { user } });
  const [campaigns, templates] = await Promise.all([
    caller.campaign.list(),
    caller.template.list(),
  ]);

  return {
    campaigns: toSerializableDto<WfCampaignDto[]>(campaigns),
    templates: toSerializableDto<WfTemplateDto[]>(templates),
  };
}

/**
 * Prefetch serialized templates on the server for `/workflow/templates` SSR.
 */
export async function loadWorkflowTemplatesInitialData(
  prisma: PrismaClient,
  user: WorkflowTrpcUser,
): Promise<WfTemplateDto[]> {
  const caller = createWorkflowCaller({ prisma, session: { user } });
  const templates = await caller.template.list();
  return toSerializableDto<WfTemplateDto[]>(templates);
}
