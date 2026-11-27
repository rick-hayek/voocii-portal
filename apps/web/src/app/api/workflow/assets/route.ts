import { prisma } from '@portal/db';
import { handleAssetsCollection } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export async function POST(req: Request) {
  return handleAssetsCollection(req, { auth: workflowAuthPort, prisma });
}
