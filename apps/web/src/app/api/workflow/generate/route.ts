import { prisma } from '@portal/db';
import { handleGenerateRequest } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: Request) {
  return handleGenerateRequest(req, {
    auth: workflowAuthPort,
    prisma,
  });
}
