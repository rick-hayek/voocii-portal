'use client';

import { useEffect, useState } from 'react';
import { SYSTEM_WORKFLOW_TEMPLATES } from '../core/templates/presets';
import { FORMAT_LABELS, SCENARIO_LABELS, type WfTemplateDto } from './types';

export interface TemplatesViewProps {
  basePath?: string;
  isAuthenticated?: boolean;
  signInHref?: string;
  initialTemplates?: WfTemplateDto[];
}

export function TemplatesView({
  basePath = '/workflow',
  isAuthenticated = true,
  signInHref = '/auth/signin?callbackUrl=%2Fworkflow%2Ftemplates',
  initialTemplates,
}: TemplatesViewProps) {
  const hasInitialTemplates = initialTemplates !== undefined;
  const [templates, setTemplates] = useState<WfTemplateDto[]>(initialTemplates ?? []);
  const [loading, setLoading] = useState(isAuthenticated && !hasInitialTemplates);
  const [error, setError] = useState<string | null>(null);
  const [creatingTemplateId, setCreatingTemplateId] = useState<string | null>(null);
  const [formatFilter, setFormatFilter] = useState<string>('all');
  const [scenarioFilter, setScenarioFilter] = useState<string>('all');

  useEffect(() => {
    if (!isAuthenticated) {
      const nowIso = new Date(0).toISOString();
      setTemplates(
        SYSTEM_WORKFLOW_TEMPLATES.map((tpl) => ({
          id: tpl.slug,
          slug: tpl.slug,
          userId: null,
          name: tpl.name,
          description: tpl.description,
          formatType: tpl.formatType,
          scenarioType: tpl.scenarioType,
          systemPrompt: tpl.systemPrompt,
          inputSchema: tpl.inputSchema,
          outputSchema: tpl.outputSchema,
          isSystem: true,
          sortOrder: tpl.sortOrder,
          createdAt: nowIso,
          updatedAt: nowIso,
        })),
      );
      setLoading(false);
      return;
    }

    if (hasInitialTemplates) {
      setLoading(false);
      return;
    }

    let active = true;
    fetch('/api/workflow/templates', { cache: 'no-store' })
      .then(async (res) => {
        const json = (await res.json()) as {
          ok?: boolean;
          templates?: WfTemplateDto[];
          error?: string;
        };
        if (!res.ok || !json.ok) {
          throw new Error(json.error || '加载模版失败');
        }
        if (active) {
          setTemplates(json.templates ?? []);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : '加载模版失败');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hasInitialTemplates, isAuthenticated]);

  const filtered = templates.filter((tpl) => {
    if (formatFilter !== 'all' && tpl.formatType !== formatFilter) return false;
    if (scenarioFilter !== 'all' && tpl.scenarioType !== scenarioFilter) return false;
    return true;
  });

  const handleUseTemplate = async (tpl: WfTemplateDto) => {
    if (creatingTemplateId) return;
    setCreatingTemplateId(tpl.id);
    setError(null);
    try {
      const res = await fetch('/api/workflow/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: tpl.name,
          templateId: tpl.id,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        campaign?: { id: string };
        error?: string;
      };
      if (!res.ok || !json.ok || !json.campaign) {
        throw new Error(json.error || '使用模版创建项目失败');
      }
      window.location.href = `${basePath}/${json.campaign.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : '使用模版创建项目失败');
      setCreatingTemplateId(null);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-6">
        <div>
          <h1 className="text-2xl font-bold text-[var(--portal-color-text)]">宣发模版库</h1>
          <p className="mt-1 text-sm text-[var(--portal-color-text-secondary)]">
            按「内容形式 × 宣发场景」组织的预设 Prompt 模版，选用后可直接创建宣发工作台。
          </p>
        </div>
        <a
          href={basePath}
          className="rounded-xl border border-[var(--portal-color-border)] px-4 py-2 text-sm font-medium text-[var(--portal-color-text)] hover:bg-[var(--portal-color-surface-alt)]"
        >
          返回项目列表
        </a>
      </div>

      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[var(--portal-color-text-secondary)]">
            内容形式：
          </span>
          {[
            { id: 'all', label: '全部' },
            { id: 'text', label: '纯文字' },
            { id: 'text_image', label: '图文' },
            { id: 'text_video', label: '视频配文' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFormatFilter(item.id)}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium ${
                formatFilter === item.id
                  ? 'bg-[var(--portal-color-primary)] text-white'
                  : 'bg-[var(--portal-color-surface-alt)] text-[var(--portal-color-text-secondary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[var(--portal-color-text-secondary)]">
            宣发场景：
          </span>
          {[
            { id: 'all', label: '全部' },
            { id: 'launch', label: '产品首发' },
            { id: 'release_update', label: '版本更新' },
            { id: 'feature', label: '功能亮点' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScenarioFilter(item.id)}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium ${
                scenarioFilter === item.id
                  ? 'bg-[var(--portal-color-primary)] text-white'
                  : 'bg-[var(--portal-color-surface-alt)] text-[var(--portal-color-text-secondary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[var(--portal-color-error)]/40 bg-[var(--portal-color-error)]/10 px-4 py-3 text-sm text-[var(--portal-color-error)]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-10 text-center text-sm text-[var(--portal-color-text-secondary)]">
          正在加载模版库…
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((tpl) => (
            <div
              key={tpl.id}
              className="flex flex-col justify-between rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-5"
            >
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-[var(--portal-color-primary-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--portal-color-primary)]">
                    {FORMAT_LABELS[tpl.formatType] ?? tpl.formatType}
                  </span>
                  <span className="rounded-full bg-[var(--portal-color-surface-alt)] px-2.5 py-0.5 text-xs font-medium text-[var(--portal-color-text-secondary)]">
                    {SCENARIO_LABELS[tpl.scenarioType] ?? tpl.scenarioType}
                  </span>
                  {tpl.isSystem && (
                    <span className="rounded-full border border-[var(--portal-color-border)] px-2 py-0.5 text-[11px] text-[var(--portal-color-text-tertiary)]">
                      系统预设
                    </span>
                  )}
                </div>

                <h2 className="mt-3 text-base font-semibold text-[var(--portal-color-text)]">
                  {tpl.name}
                </h2>
                {tpl.description && (
                  <p className="mt-1.5 text-sm text-[var(--portal-color-text-secondary)]">
                    {tpl.description}
                  </p>
                )}
                <p className="mt-3 line-clamp-3 rounded-xl bg-[var(--portal-color-surface-alt)] p-3 text-xs text-[var(--portal-color-text-secondary)]">
                  {tpl.systemPrompt}
                </p>
              </div>

              <div className="mt-4 pt-3">
                {isAuthenticated ? (
                  <button
                    type="button"
                    disabled={creatingTemplateId !== null}
                    onClick={() => void handleUseTemplate(tpl)}
                    className="block w-full cursor-pointer rounded-xl bg-[var(--portal-color-primary)] px-3 py-2 text-center text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {creatingTemplateId === tpl.id ? '正在进入工作台…' : '使用此模版进入工作台'}
                  </button>
                ) : (
                  <a
                    href={signInHref}
                    className="block w-full rounded-xl border border-[var(--portal-color-primary)]/40 bg-[var(--portal-color-primary-soft)] px-3 py-2 text-center text-xs font-medium text-[var(--portal-color-primary)] transition-colors hover:bg-[var(--portal-color-primary)] hover:text-white"
                  >
                    登录后使用此模版
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
