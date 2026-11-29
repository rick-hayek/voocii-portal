import { prisma } from '@portal/db';
import { loadWorkflowCampaignsInitialData } from '@portal/workflow/server';
import { CampaignsView } from '@portal/workflow/ui';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export default async function WorkflowPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const basePath = locale === 'en' ? '/en/workflow' : '/workflow';
  const signInBase = locale === 'en' ? '/en/auth/signin' : '/auth/signin';
  const signInHref = `${signInBase}?callbackUrl=${encodeURIComponent(basePath)}`;
  const user = await workflowAuthPort.getCurrentUser();

  let initialData: Awaited<ReturnType<typeof loadWorkflowCampaignsInitialData>> | undefined;
  if (user && workflowAuthPort.isRoleAllowed(user.role)) {
    try {
      initialData = await loadWorkflowCampaignsInitialData(prisma, user);
    } catch (err) {
      console.error('[workflow/page] Failed to prefetch campaigns/templates on SSR:', err);
    }
  }

  return (
    <CampaignsView
      basePath={basePath}
      isAuthenticated={Boolean(user)}
      signInHref={signInHref}
      initialCampaigns={initialData?.campaigns}
      initialTemplates={initialData?.templates}
    />
  );
}
