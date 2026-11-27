import { prisma } from '@portal/db';
import { handlePublishTargetItem } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handlePublishTargetItem(req, id, { auth: workflowAuthPort, prisma });
}
