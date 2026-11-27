import { prisma } from '@portal/db';
import { handleAdminModels } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export async function GET(req: Request) {
  return handleAdminModels(req, { auth: workflowAuthPort, prisma });
}
