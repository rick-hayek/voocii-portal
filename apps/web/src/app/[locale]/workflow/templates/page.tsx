import { TemplatesView } from '@portal/workflow/ui';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export default async function WorkflowTemplatesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const basePath = locale === 'en' ? '/en/workflow' : '/workflow';
  const signInBase = locale === 'en' ? '/en/auth/signin' : '/auth/signin';
  const signInHref = `${signInBase}?callbackUrl=${encodeURIComponent(`${basePath}/templates`)}`;
  const user = await workflowAuthPort.getCurrentUser();

  return (
    <TemplatesView basePath={basePath} isAuthenticated={Boolean(user)} signInHref={signInHref} />
  );
}
