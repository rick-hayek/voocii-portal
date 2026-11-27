import { prisma } from '@portal/db';
import { handleTemplatesCollection } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export async function GET(req: Request) {
  return handleTemplatesCollection(req, { auth: workflowAuthPort, prisma });
}

export async function POST(req: Request) {
  return handleTemplatesCollection(req, { auth: workflowAuthPort, prisma });
}
