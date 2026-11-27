import { prisma } from '@portal/db';
import { handleCampaignItem } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handleCampaignItem(req, id, { auth: workflowAuthPort, prisma });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handleCampaignItem(req, id, { auth: workflowAuthPort, prisma });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handleCampaignItem(req, id, { auth: workflowAuthPort, prisma });
}
