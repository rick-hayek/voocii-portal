'use client';

import { type ReactNode, useEffect, useState } from 'react';
import type { QuotaStatus } from '../core/ports/ai-gateway';
import type { WorkflowUser } from '../core/ports/auth';

export interface WorkflowShellProps {
  user: WorkflowUser | null;
  basePath?: string;
  homeHref?: string;
  signInHref?: string;
  children: ReactNode;
}

interface QuotaState {
  loading: boolean;
  quota?: QuotaStatus;
  errorCode?: string;
  errorMessage?: string;
}

export function WorkflowShell({
  user,
  basePath = '/workflow',
  homeHref = '/',
  signInHref = '/auth/signin?callbackUrl=%2Fworkflow',
  children,
}: WorkflowShellProps) {
  const [quotaState, setQuotaState] = useState<QuotaState>({ loading: Boolean(user) });
  const [currentPath, setCurrentPath] = useState('');

  useEffect(() => {
    setCurrentPath(window.location.pathname);
    if (!user) {
      setQuotaState({ loading: false });
      return;
    }

    const controller = new AbortController();

    fetch('/api/workflow/quota', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          quota?: QuotaStatus;
          code?: string;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          setQuotaState({
            loading: false,
            errorCode: data.code,
            errorMessage: data.error || `HTTP ${res.status}`,
          });
          return;
        }
        setQuotaState({ loading: false, quota: data.quota });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setQuotaState({
          loading: false,
          errorCode: 'NETWORK_ERROR',
          errorMessage: err instanceof Error ? err.message : '额度查询失败',
        });
      });

    return () => controller.abort();
  }, [user]);

  const navItems = [
    { label: '宣发项目', href: basePath, active: currentPath === basePath },
    {
      label: '模版库',
      href: `${basePath}/templates`,
      active: currentPath.startsWith(`${basePath}/templates`),
    },
  ];

  const renderQuotaBadge = () => {
    if (quotaState.loading) {
      return (
        <span className="rounded-full border border-[var(--portal-color-border)] bg-[var(--portal-color-surface-alt)] px-2.5 py-1 text-xs text-[var(--portal-color-text-secondary)]">
          额度查询中…
        </span>
      );
    }

    if (quotaState.quota) {
      const remaining = quotaState.quota.remainingTokens;
      const isExhausted = !quotaState.quota.available || remaining === 0;
      return (
        <span
          title={quotaState.quota.message || 'AI Gateway 剩余 Token 额度'}
          className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
            isExhausted
              ? 'border-[var(--portal-color-error)]/40 bg-[var(--portal-color-error)]/10 text-[var(--portal-color-error)]'
              : 'border-[var(--portal-color-border)] bg-[var(--portal-color-surface-alt)] text-[var(--portal-color-text)]'
          }`}
        >
          {remaining !== undefined
            ? `额度: ${remaining.toLocaleString()} Tokens`
            : isExhausted
              ? '额度不足'
              : '额度正常'}
        </span>
      );
    }

    return (
      <span
        title={quotaState.errorMessage || '未能获取 AI Gateway 额度'}
        className="rounded-full border border-[var(--portal-color-border)] bg-[var(--portal-color-surface-alt)] px-2.5 py-1 text-xs text-[var(--portal-color-text-secondary)]"
      >
        {quotaState.errorCode === 'INSUFFICIENT_QUOTA'
          ? '额度已耗尽'
          : quotaState.errorCode === 'MODEL_NOT_ALLOWED'
            ? '模型权限受限'
            : '额度暂不可用'}
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-[var(--portal-color-background)] text-[var(--portal-color-text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--portal-color-border)] bg-[var(--portal-color-surface)]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <a
              href={basePath}
              className="flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--portal-color-text)]"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[var(--portal-color-primary)] text-xs font-bold text-white">
                W
              </span>
              <span>宣发工作流 Studio</span>
            </a>

            <nav className="hidden items-center gap-1 sm:flex" aria-label="Workflow navigation">
              {navItems.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    item.active
                      ? 'bg-[var(--portal-color-primary-soft)] text-[var(--portal-color-primary)]'
                      : 'text-[var(--portal-color-text-secondary)] hover:bg-[var(--portal-color-surface-alt)] hover:text-[var(--portal-color-text)]'
                  }`}
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 text-xs text-[var(--portal-color-text-secondary)]">
            {user ? (
              <>
                {renderQuotaBadge()}
                <span className="hidden rounded-full border border-[var(--portal-color-border)] bg-[var(--portal-color-surface-alt)] px-2.5 py-1 font-medium text-[var(--portal-color-text)] sm:inline-block">
                  {user.name || user.email || user.id} · {user.role}
                </span>
              </>
            ) : (
              <a
                href={signInHref}
                className="rounded-lg bg-[var(--portal-color-primary)] px-3 py-1.5 font-medium text-white transition-opacity hover:opacity-90"
              >
                登录工作台
              </a>
            )}
            <a
              href={homeHref}
              className="rounded-md border border-[var(--portal-color-border)] px-2.5 py-1 font-medium transition-colors hover:border-[var(--portal-color-primary)] hover:text-[var(--portal-color-primary)]"
            >
              返回主站
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
