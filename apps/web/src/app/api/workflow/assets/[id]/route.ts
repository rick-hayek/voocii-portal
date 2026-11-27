import { prisma } from '@portal/db';
import { handleAssetItem } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handleAssetItem(req, id, { auth: workflowAuthPort, prisma });
}
