import { prisma } from '@portal/db';
import { handleQuotaRequest } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export async function GET(req: Request) {
  return handleQuotaRequest(req, { auth: workflowAuthPort, prisma });
}
