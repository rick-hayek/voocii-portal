import { prisma } from '@portal/db';
import { handleCampaignsCollection } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export async function GET(req: Request) {
  return handleCampaignsCollection(req, { auth: workflowAuthPort, prisma });
}

export async function POST(req: Request) {
  return handleCampaignsCollection(req, { auth: workflowAuthPort, prisma });
}
