import { WorkflowShell } from '@portal/workflow/ui';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { workflowAuthPort } from '@/adapters/workflow-bridge';

export const dynamic = 'force-dynamic';

export default async function WorkflowLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const basePath = locale === 'en' ? '/en/workflow' : '/workflow';
  const homeHref = locale === 'en' ? '/en' : '/';
  const signInBase = locale === 'en' ? '/en/auth/signin' : '/auth/signin';
  const signInHref = `${signInBase}?callbackUrl=${encodeURIComponent(basePath)}`;

  const user = await workflowAuthPort.getCurrentUser();

  if (user && !workflowAuthPort.isRoleAllowed(user.role)) {
    return notFound();
  }

  return (
    <WorkflowShell user={user} basePath={basePath} homeHref={homeHref} signInHref={signInHref}>
      {children}
    </WorkflowShell>
  );
}
