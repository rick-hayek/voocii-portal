'use client';

import { type ChangeEvent, type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  FORMAT_LABELS,
  LANGUAGE_OPTIONS,
  PLATFORM_OPTIONS,
  SCENARIO_LABELS,
  TONE_OPTIONS,
  type WfCampaignDto,
  type WfTemplateDto,
} from './types';
import { WorkflowSelect, type WorkflowSelectOption } from './WorkflowSelect';

export interface CampaignsViewProps {
  basePath?: string;
  isAuthenticated?: boolean;
  signInHref?: string;
  initialCampaigns?: WfCampaignDto[];
  initialTemplates?: WfTemplateDto[];
}

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  draft: {
    label: '草稿',
    className:
      'border-[var(--portal-color-border)] bg-[var(--portal-color-surface-alt)] text-[var(--portal-color-text-secondary)]',
  },
  generating: {
    label: '生成中',
    className:
      'border-[var(--portal-color-primary)]/40 bg-[var(--portal-color-primary-soft)] text-[var(--portal-color-primary)]',
  },
  ready: {
    label: '已生成',
    className:
      'border-[var(--portal-color-success)]/40 bg-[var(--portal-color-success)]/10 text-[var(--portal-color-success)]',
  },
  archived: {
    label: '已归档',
    className:
      'border-[var(--portal-color-border)] bg-[var(--portal-color-surface-alt)] text-[var(--portal-color-text-tertiary)]',
  },
};

export function CampaignsView({
  basePath = '/workflow',
  isAuthenticated = true,
  signInHref = '/auth/signin?callbackUrl=%2Fworkflow',
  initialCampaigns,
  initialTemplates,
}: CampaignsViewProps) {
  const hasInitialCampaigns = initialCampaigns !== undefined;
  const hasInitialTemplates = initialTemplates !== undefined;

  const [campaigns, setCampaigns] = useState<WfCampaignDto[]>(initialCampaigns ?? []);
  const [templates, setTemplates] = useState<WfTemplateDto[]>(initialTemplates ?? []);
  const [loading, setLoading] = useState(isAuthenticated && !hasInitialCampaigns);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [title, setTitle] = useState('');
  const [productName, setProductName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [tone, setTone] = useState('geek');
  const [language, setLanguage] = useState('zh');
  const [targetPlatforms, setTargetPlatforms] = useState<string[]>(['x', 'youtube']);
  const [productContext, setProductContext] = useState('');
  const [customInstructions, setCustomInstructions] = useState('');

  const applyTemplateDefaults = useCallback((list: WfTemplateDto[]) => {
    const searchParams = new URLSearchParams(window.location.search);
    const preselectedTemplateId = searchParams.get('templateId');
    if (preselectedTemplateId && list.some((t) => t.id === preselectedTemplateId)) {
      setTemplateId(preselectedTemplateId);
      setShowCreate(true);
    } else if (list[0]) {
      setTemplateId((prev) => prev || list[0]!.id);
    }
  }, []);

  const loadCampaigns = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const cmpRes = await fetch('/api/workflow/campaigns', { cache: 'no-store' });
      const cmpJson = (await cmpRes.json()) as {
        ok?: boolean;
        campaigns?: WfCampaignDto[];
        error?: string;
      };

      if (!cmpRes.ok || !cmpJson.ok) {
        throw new Error(cmpJson.error || '加载宣发项目失败');
      }
      setCampaigns(cmpJson.campaigns ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  const loadTemplates = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const tplRes = await fetch('/api/workflow/templates', { cache: 'no-store' });
      const tplJson = (await tplRes.json()) as {
        ok?: boolean;
        templates?: WfTemplateDto[];
        error?: string;
      };
      if (tplRes.ok && tplJson.ok) {
        const list = tplJson.templates ?? [];
        setTemplates(list);
        applyTemplateDefaults(list);
      }
    } catch {
      // Non-blocking: templates can still be selected once available or retried
    }
  }, [applyTemplateDefaults, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }

    if (!hasInitialCampaigns) {
      void loadCampaigns();
    }

    if (hasInitialTemplates && initialTemplates) {
      applyTemplateDefaults(initialTemplates);
    } else {
      void loadTemplates();
    }
  }, [
    applyTemplateDefaults,
    hasInitialCampaigns,
    hasInitialTemplates,
    initialTemplates,
    isAuthenticated,
    loadCampaigns,
    loadTemplates,
  ]);

  if (!isAuthenticated) {
    return (
      <section className="space-y-6">
        <div className="rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-6 sm:p-8">
          <span className="inline-block rounded-full bg-[var(--portal-color-primary-soft)] px-3 py-1 text-xs font-medium text-[var(--portal-color-primary)]">
            AI 宣发工作流 Studio · 只读预览
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-[var(--portal-color-text)] sm:text-3xl">
            把产品文档与截图，一键转化为多平台宣发内容
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--portal-color-text-secondary)]">
            输入产品介绍或 Changelog，挑选「内容形式 × 宣发场景」预设模版，即可通过 AI Gateway
            流式生成 X.com、YouTube、小红书、LinkedIn
            差异化文案与视频分镜脚本，支持快照局部微调与一键导出归档。
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href={signInHref}
              className="rounded-xl bg-[var(--portal-color-primary)] px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
            >
              立即登录体验工作台
            </a>
            <a
              href={`${basePath}/templates`}
              className="rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] px-5 py-2.5 text-sm font-medium text-[var(--portal-color-text)] transition-colors hover:bg-[var(--portal-color-surface-alt)]"
            >
              浏览预设模版库 (9)
            </a>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              step: '01 · 上下文与素材输入',
              desc: '支持 Markdown 文档编辑、本地 .md/.txt 解析与产品截图参照，避免 AI 脱离产品真实功能。',
            },
            {
              step: '02 · 模版驱动与快照微调',
              desc: '内置纯文字 / 图文 / 视频配文 9 大专业模版；支持基于当前修改稿执行全量或单平台定向微调与版本回退。',
            },
            {
              step: '03 · 分平台校验与导出归档',
              desc: '实时校验 X.com 280 字上限与 YouTube 100 字标题，提供一键复制、素材下载与手动发布链接归档。',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-5"
            >
              <h2 className="text-sm font-semibold text-[var(--portal-color-primary)]">
                {item.step}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--portal-color-text-secondary)]">
                {item.desc}
              </p>
            </div>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-5">
            <div className="flex items-center justify-between text-xs text-[var(--portal-color-text-secondary)]">
              <span className="font-semibold text-[var(--portal-color-text)]">
                输出示例 · X.com Thread
              </span>
              <span className="font-mono text-[var(--portal-color-success)]">138 / 280</span>
            </div>
            <p className="mt-3 rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] p-3.5 text-sm leading-relaxed text-[var(--portal-color-text-secondary)]">
              上线新版本还在逐个平台手写宣发推文？我们把产品
              Changelog、截图理解和多平台规范整合成一条 AI 工作流：一次输入，实时流式产出 X /
              YouTube / 小红书适配文案，还能对单平台做定向微调。
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-5">
            <div className="flex items-center justify-between text-xs text-[var(--portal-color-text-secondary)]">
              <span className="font-semibold text-[var(--portal-color-text)]">
                输出示例 · YouTube 发布套件
              </span>
              <span>标题 / 描述 / Tags / 分镜脚本</span>
            </div>
            <div className="mt-3 space-y-2 rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] p-3.5 text-xs text-[var(--portal-color-text-secondary)]">
              <p>
                <strong className="text-[var(--portal-color-text)]">备选标题：</strong>3
                分钟跑通产品宣发全流程：从 Markdown 文档到全平台发布套件
              </p>
              <p>
                <strong className="text-[var(--portal-color-text)]">视频描述：</strong>
                00:00 痛点拆解 · 00:45 导入产品文档与截图 · 01:30 分平台微调与一键导出
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const togglePlatform = (platformId: string) => {
    setTargetPlatforms((prev) => {
      if (prev.includes(platformId)) {
        return prev.length > 1 ? prev.filter((item) => item !== platformId) : prev;
      }
      return [...prev, platformId];
    });
  };

  const handleImportMarkdown = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setProductContext(text);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.(md|markdown|txt)$/i, ''));
    }
    e.target.value = '';
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !productName.trim() || !productContext.trim()) {
      setError('请完整填写项目标题、产品名称与产品文档上下文');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/workflow/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          productName: productName.trim(),
          templateId: templateId || undefined,
          tone,
          language,
          targetPlatforms,
          productContext: productContext.trim(),
          customInstructions: customInstructions.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        campaign?: WfCampaignDto;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.campaign) {
        throw new Error(json.error || '创建项目失败');
      }
      window.location.href = `${basePath}/${json.campaign.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建项目失败');
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string, campaignTitle: string) => {
    if (!window.confirm(`确定删除宣发项目「${campaignTitle}」？关联生成历史将同步移除。`)) {
      return;
    }
    try {
      const res = await fetch(`/api/workflow/campaigns/${id}`, { method: 'DELETE' });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || '删除失败');
      }
      setCampaigns((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败');
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--portal-color-text)]">
            产品宣发项目
          </h1>
          <p className="mt-1 text-sm text-[var(--portal-color-text-secondary)]">
            管理产品宣发任务，结合预设模版调用 AI Gateway 流式生成多平台文案与人工导出归档。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href={`${basePath}/templates`}
            className="rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-4 py-2 text-sm font-medium text-[var(--portal-color-text)] transition-colors hover:bg-[var(--portal-color-surface-alt)]"
          >
            浏览模版库 ({templates.length})
          </a>
          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="cursor-pointer rounded-xl bg-[var(--portal-color-primary)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            {showCreate ? '收起新建表单' : '+ 新建宣发项目'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[var(--portal-color-error)]/40 bg-[var(--portal-color-error)]/10 px-4 py-3 text-sm text-[var(--portal-color-error)]">
          {error}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[var(--portal-color-text)]">新建宣发项目</h2>
            <label className="cursor-pointer rounded-lg border border-[var(--portal-color-border)] px-3 py-1.5 text-xs font-medium text-[var(--portal-color-text)] hover:bg-[var(--portal-color-surface-alt)]">
              导入 .md / .txt 文档
              <input
                type="file"
                accept=".md,.markdown,.txt,text/markdown,text/plain"
                onChange={handleImportMarkdown}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="wf-create-title"
                className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
              >
                项目标题 *
              </label>
              <input
                id="wf-create-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：Voocii v2.0 正式发布宣发"
                className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] px-3 py-2 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="wf-create-product"
                className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
              >
                产品名称 *
              </label>
              <input
                id="wf-create-product"
                type="text"
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="例如：Voocii Portal"
                className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] px-3 py-2 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label
                id="wf-create-template-label"
                htmlFor="wf-create-template"
                className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
              >
                预设模版
              </label>
              <WorkflowSelect
                id="wf-create-template"
                labelId="wf-create-template-label"
                variant="background"
                value={templateId}
                onChange={setTemplateId}
                options={
                  [
                    { value: '', label: '不使用模版（纯自定义）' },
                    ...templates.map((tpl) => ({
                      value: tpl.id,
                      label: tpl.name,
                      description: `(${FORMAT_LABELS[tpl.formatType] ?? tpl.formatType} × ${SCENARIO_LABELS[tpl.scenarioType] ?? tpl.scenarioType})`,
                    })),
                  ] satisfies WorkflowSelectOption[]
                }
              />
            </div>

            <div>
              <label
                id="wf-create-tone-label"
                htmlFor="wf-create-tone"
                className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
              >
                语气风格
              </label>
              <WorkflowSelect
                id="wf-create-tone"
                labelId="wf-create-tone-label"
                variant="background"
                value={tone}
                onChange={setTone}
                options={TONE_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
              />
            </div>

            <div>
              <label
                id="wf-create-language-label"
                htmlFor="wf-create-language"
                className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
              >
                输出语言
              </label>
              <WorkflowSelect
                id="wf-create-language"
                labelId="wf-create-language-label"
                variant="background"
                value={language}
                onChange={setLanguage}
                options={LANGUAGE_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
              />
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-[var(--portal-color-text-secondary)]">
              目标平台
            </span>
            <div className="flex flex-wrap gap-2">
              {PLATFORM_OPTIONS.map((plat) => {
                const selected = targetPlatforms.includes(plat.id);
                return (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => togglePlatform(plat.id)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-[var(--portal-color-primary)] bg-[var(--portal-color-primary-soft)] text-[var(--portal-color-primary)]'
                        : 'border-[var(--portal-color-border)] text-[var(--portal-color-text-secondary)] hover:bg-[var(--portal-color-surface-alt)]'
                    }`}
                  >
                    {plat.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="wf-create-context"
              className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
            >
              产品文档 / 介绍 / 更新日志 (Markdown) *
            </label>
            <textarea
              id="wf-create-context"
              required
              rows={6}
              value={productContext}
              onChange={(e) => setProductContext(e.target.value)}
              placeholder="粘贴产品功能说明、核心卖点、Changelog 或官网链接…"
              className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] p-3 font-mono text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="wf-create-instructions"
              className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
            >
              自定义要求（可选）
            </label>
            <input
              id="wf-create-instructions"
              type="text"
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              placeholder="例如：必须包含官网链接 https://voocii.com，避开夸张词汇"
              className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] px-3 py-2 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="cursor-pointer rounded-xl border border-[var(--portal-color-border)] px-4 py-2 text-sm font-medium text-[var(--portal-color-text)] hover:bg-[var(--portal-color-surface-alt)]"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-xl bg-[var(--portal-color-primary)] px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? '创建中…' : '创建并进入工作台'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-10 text-center text-sm text-[var(--portal-color-text-secondary)]">
          正在加载宣发项目…
        </div>
      ) : campaigns.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-10 text-center">
          <p className="text-base font-semibold text-[var(--portal-color-text)]">还没有宣发项目</p>
          <p className="mt-1 text-sm text-[var(--portal-color-text-secondary)]">
            点击右上角「+ 新建宣发项目」或从模版库挑选一个预设模版开始生成。
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {campaigns.map((cmp) => {
            const badge = STATUS_BADGES[cmp.status] ?? STATUS_BADGES.draft!;
            return (
              <div
                key={cmp.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-5 transition-colors hover:border-[var(--portal-color-primary)]/40"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span
                      suppressHydrationWarning
                      className="text-xs text-[var(--portal-color-text-tertiary)]"
                    >
                      {new Date(cmp.updatedAt).toLocaleDateString()}
                    </span>
                  </div>

                  <h2 className="mt-3 text-base font-semibold text-[var(--portal-color-text)]">
                    {cmp.title}
                  </h2>
                  <p className="mt-1 text-xs font-medium text-[var(--portal-color-primary)]">
                    {cmp.productName}
                    {cmp.template ? ` · ${cmp.template.name}` : ''}
                  </p>
                  <p className="mt-2 line-clamp-2 text-sm text-[var(--portal-color-text-secondary)]">
                    {cmp.productContext}
                  </p>
                </div>

                <div className="mt-4 border-t border-[var(--portal-color-border)] pt-3">
                  <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-[var(--portal-color-text-tertiary)]">
                    <span>生成 {cmp._count?.generationRuns ?? 0} 次</span>
                    <span>·</span>
                    <span>素材 {cmp._count?.assets ?? 0} 个</span>
                    <span>·</span>
                    <span>{cmp.targetPlatforms.join(', ')}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={`${basePath}/${cmp.id}`}
                      className="flex-1 rounded-xl bg-[var(--portal-color-primary)] px-3 py-2 text-center text-xs font-medium text-white transition-opacity hover:opacity-90"
                    >
                      打开工作台
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDelete(cmp.id, cmp.title)}
                      className="cursor-pointer rounded-xl border border-[var(--portal-color-border)] px-3 py-2 text-xs font-medium text-[var(--portal-color-text-secondary)] hover:border-[var(--portal-color-error)]/40 hover:text-[var(--portal-color-error)]"
                    >
                      删除
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
