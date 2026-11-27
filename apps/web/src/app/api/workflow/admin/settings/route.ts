import { prisma } from '@portal/db';
import { handleAdminSettings } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export async function GET(req: Request) {
  return handleAdminSettings(req, { auth: workflowAuthPort, prisma });
}

export async function PUT(req: Request) {
  return handleAdminSettings(req, { auth: workflowAuthPort, prisma });
}

export async function PATCH(req: Request) {
  return handleAdminSettings(req, { auth: workflowAuthPort, prisma });
}
