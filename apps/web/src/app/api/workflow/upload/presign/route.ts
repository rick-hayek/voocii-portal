import { handleUploadPresignRequest } from '@portal/workflow/server';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export async function POST(req: Request) {
  return handleUploadPresignRequest(req, { auth: workflowAuthPort });
}
