import { handleHealthRequest } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export async function GET(req: Request) {
  return handleHealthRequest(req, { auth: workflowAuthPort });
}
