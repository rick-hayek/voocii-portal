import { prisma } from '@portal/db';
import { handleImageUploadRelay } from '@portal/workflow/server';
import { uploadWorkflowImageToR2, workflowAuthPort } from '@/adapters/workflow-bridge';

export async function POST(req: Request) {
  return handleImageUploadRelay(req, {
    auth: workflowAuthPort,
    prisma,
    uploadImageToStorage: uploadWorkflowImageToR2,
  });
}
