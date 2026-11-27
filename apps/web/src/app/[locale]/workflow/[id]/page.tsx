import { StudioWorkspace } from '@portal/workflow/ui';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export default async function WorkflowCampaignPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  const basePath = locale === 'en' ? '/en/workflow' : '/workflow';
  const signInBase = locale === 'en' ? '/en/auth/signin' : '/auth/signin';
  const signInHref = `${signInBase}?callbackUrl=${encodeURIComponent(`${basePath}/${id}`)}`;
  const user = await workflowAuthPort.getCurrentUser();

  return (
    <StudioWorkspace
      campaignId={id}
      basePath={basePath}
      isAuthenticated={Boolean(user)}
      signInHref={signInHref}
    />
  );
}
