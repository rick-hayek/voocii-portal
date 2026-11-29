import { prisma } from '@portal/db';
import { loadWorkflowTemplatesInitialData } from '@portal/workflow/server';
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

  let initialTemplates: Awaited<ReturnType<typeof loadWorkflowTemplatesInitialData>> | undefined;
  if (user && workflowAuthPort.isRoleAllowed(user.role)) {
    try {
      initialTemplates = await loadWorkflowTemplatesInitialData(prisma, user);
    } catch (err) {
      console.error('[workflow/templates/page] Failed to prefetch templates on SSR:', err);
    }
  }

  return (
    <TemplatesView
      basePath={basePath}
      isAuthenticated={Boolean(user)}
      signInHref={signInHref}
      initialTemplates={initialTemplates}
    />
  );
}
