'use client';

import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExportPanel } from './ExportPanel';
import {
  FORMAT_LABELS,
  LANGUAGE_OPTIONS,
  PLATFORM_OPTIONS,
  SCENARIO_LABELS,
  TONE_OPTIONS,
  type WfCampaignDetailDto,
  type WfGenerationRunDto,
  type WfMediaAssetDto,
  type WfPublishTargetDto,
  type WfTemplateDto,
} from './types';
import { WorkflowSelect } from './WorkflowSelect';

export interface StudioWorkspaceProps {
  campaignId: string;
  basePath?: string;
  isAuthenticated?: boolean;
  signInHref?: string;
}

const REFINE_CHIPS = [
  '更简洁有力，去掉空话',
  '语气更口语化、有互动感',
  '开头增加悬念钩子',
  '突出技术架构与核心差异化',
];

export function StudioWorkspace({
  campaignId,
  basePath = '/workflow',
  isAuthenticated = true,
  signInHref = '/auth/signin?callbackUrl=%2Fworkflow',
}: StudioWorkspaceProps) {
  const [campaign, setCampaign] = useState<WfCampaignDetailDto | null>(null);
  const [templates, setTemplates] = useState<WfTemplateDto[]>([]);
  const [loading, setLoading] = useState(isAuthenticated);
  const [error, setError] = useState<string | null>(null);

  // Editable campaign fields
  const [title, setTitle] = useState('');
  const [productName, setProductName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [tone, setTone] = useState('geek');
  const [language, setLanguage] = useState('zh');
  const [targetPlatforms, setTargetPlatforms] = useState<string[]>(['x', 'youtube']);
  const [productContext, setProductContext] = useState('');
  const [customInstructions, setCustomInstructions] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Asset input state
  const [newAssetUrl, setNewAssetUrl] = useState('');
  const [newAssetRole, setNewAssetRole] = useState<'screenshot' | 'photo' | 'demo_video'>(
    'screenshot',
  );
  const [addingAsset, setAddingAsset] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Generation & SSE state
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [streamStage, setStreamStage] = useState<string | null>(null);
  const [streamPreview, setStreamPreview] = useState('');
  const [refineScope, setRefineScope] = useState<string>('all');
  const [refineInstruction, setRefineInstruction] = useState('');
  const [currentDraftSnapshot, setCurrentDraftSnapshot] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const contextInputRef = useRef<HTMLTextAreaElement | null>(null);

  const hydrateFromCampaign = useCallback((detail: WfCampaignDetailDto) => {
    setCampaign(detail);
    setTitle(detail.title);
    setProductName(detail.productName);
    setTemplateId(detail.templateId ?? '');
    setTone(detail.tone ?? 'geek');
    setLanguage(detail.language ?? 'zh');
    setTargetPlatforms(
      detail.targetPlatforms.length > 0 ? detail.targetPlatforms : ['x', 'youtube'],
    );
    setProductContext(detail.productContext);
    setCustomInstructions(detail.customInstructions ?? '');
    const succeededRuns = detail.generationRuns.filter((r) => r.status === 'succeeded');
    if (succeededRuns.length > 0) {
      setSelectedRunId((prev) =>
        prev && succeededRuns.some((r) => r.id === prev) ? prev : succeededRuns[0]!.id,
      );
    }
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!isAuthenticated || campaignId === 'demo') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [cmpRes, tplRes] = await Promise.all([
        fetch(`/api/workflow/campaigns/${campaignId}`, { cache: 'no-store' }),
        fetch('/api/workflow/templates', { cache: 'no-store' }),
      ]);
      const cmpJson = (await cmpRes.json()) as {
        ok?: boolean;
        campaign?: WfCampaignDetailDto;
        error?: string;
      };
      const tplJson = (await tplRes.json()) as {
        ok?: boolean;
        templates?: WfTemplateDto[];
      };

      if (!cmpRes.ok || !cmpJson.ok || !cmpJson.campaign) {
        throw new Error(cmpJson.error || '加载宣发工作台失败');
      }
      hydrateFromCampaign(cmpJson.campaign);
      if (tplRes.ok && tplJson.ok) {
        setTemplates(tplJson.templates ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载工作台失败');
    } finally {
      setLoading(false);
    }
  }, [campaignId, hydrateFromCampaign, isAuthenticated]);

  useEffect(() => {
    void loadWorkspace();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadWorkspace]);

  const succeededRuns = useMemo(() => {
    if (!campaign) return [];
    return campaign.generationRuns.filter((r) => r.status === 'succeeded');
  }, [campaign]);

  const selectedRun: WfGenerationRunDto | null = useMemo(() => {
    if (succeededRuns.length === 0) return null;
    if (selectedRunId) {
      return succeededRuns.find((r) => r.id === selectedRunId) ?? succeededRuns[0]!;
    }
    return succeededRuns[0]!;
  }, [succeededRuns, selectedRunId]);

  const togglePlatform = (platformId: string) => {
    setTargetPlatforms((prev) => {
      if (prev.includes(platformId)) {
        return prev.length > 1 ? prev.filter((item) => item !== platformId) : prev;
      }
      return [...prev, platformId];
    });
  };

  const handleSaveConfig = async (): Promise<boolean> => {
    if (!campaign) return false;
    if (!title.trim()) {
      setError('请填写项目标题');
      return false;
    }
    setSavingConfig(true);
    setError(null);
    setSaveFeedback(null);

    try {
      const res = await fetch(`/api/workflow/campaigns/${campaign.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          productName: productName.trim(),
          templateId: templateId || null,
          tone: tone || null,
          language,
          targetPlatforms,
          productContext: productContext.trim(),
          customInstructions: customInstructions.trim() || null,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || '保存配置失败');
      }
      setCampaign((prev) =>
        prev
          ? {
              ...prev,
              title: title.trim(),
              productName: productName.trim(),
              templateId: templateId || null,
              tone: tone || null,
              language,
              targetPlatforms,
              productContext: productContext.trim(),
              customInstructions: customInstructions.trim() || null,
            }
          : prev,
      );
      setSaveFeedback('配置已保存');
      setTimeout(() => setSaveFeedback(null), 2000);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存配置失败');
      return false;
    } finally {
      setSavingConfig(false);
    }
  };

  const handleImportMarkdown = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setProductContext(text);
    e.target.value = '';
  };

  const handleAddExternalAsset = async () => {
    if (!campaign || !newAssetUrl.trim()) return;
    setAddingAsset(true);
    setError(null);
    try {
      const parsed = new URL(newAssetUrl.trim());
      const mimeType =
        newAssetRole === 'demo_video'
          ? 'video/mp4'
          : parsed.pathname.endsWith('.png')
            ? 'image/png'
            : 'image/jpeg';
      const fileName = parsed.pathname.split('/').pop() || newAssetRole;

      const res = await fetch('/api/workflow/assets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId: campaign.id,
          origin: 'user_upload',
          assetRole: newAssetRole,
          r2Key: `external/${Date.now()}-${fileName}`,
          publicUrl: newAssetUrl.trim(),
          fileName,
          mimeType,
          fileSize: 0,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        asset?: WfMediaAssetDto;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.asset) {
        throw new Error(json.error || '添加素材链接失败');
      }
      setCampaign((prev) => (prev ? { ...prev, assets: [json.asset!, ...prev.assets] } : prev));
      setNewAssetUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '请输入合法的素材 URL');
    } finally {
      setAddingAsset(false);
    }
  };

  const handleRelayImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !campaign) return;

    setUploadingImage(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('campaignId', campaign.id);
      formData.append('assetRole', 'screenshot');

      const res = await fetch('/api/workflow/upload/image', {
        method: 'POST',
        body: formData,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        asset?: WfMediaAssetDto;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.asset) {
        throw new Error(json.error || '上传图片失败');
      }
      setCampaign((prev) => (prev ? { ...prev, assets: [json.asset!, ...prev.assets] } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片上传失败');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleDeleteAsset = async (assetId: string) => {
    try {
      const res = await fetch(`/api/workflow/assets/${assetId}`, { method: 'DELETE' });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || '删除素材失败');
      }
      setCampaign((prev) =>
        prev ? { ...prev, assets: prev.assets.filter((a) => a.id !== assetId) } : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除素材失败');
    }
  };

  const runGeneration = async (mode: 'fresh' | 'refine') => {
    if (!campaign) return;
    if (!title.trim()) {
      setError('请先填写项目标题');
      return;
    }
    if (!productContext.trim()) {
      setError('请先在左侧填写「产品文档 / 介绍」后再生成内容');
      contextInputRef.current?.focus();
      return;
    }

    const saved = await handleSaveConfig();
    if (!saved) return;

    if (mode === 'refine') {
      if (!currentDraftSnapshot.trim() || !refineInstruction.trim()) {
        setError('局部微调需要已有成稿快照和修改指令');
        return;
      }
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStreaming(true);
    setStreamStage('正在连接 AI Gateway…');
    setStreamPreview('');
    setError(null);

    try {
      const res = await fetch('/api/workflow/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          campaignId: campaign.id,
          mode,
          targetPlatforms,
          ...(mode === 'refine'
            ? {
                parentRunId: selectedRun?.id,
                targetPlatform: refineScope === 'all' ? null : refineScope,
                instruction: refineInstruction.trim(),
                currentDraft: currentDraftSnapshot,
              }
            : {}),
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `生成请求失败 (HTTP ${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';
      let completedRunId: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (!line) {
            currentEvent = 'message';
            continue;
          }
          if (line.startsWith(':')) continue;
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
            continue;
          }
          if (line.startsWith('data:')) {
            const payloadStr = line.slice(5).trim();
            try {
              const payload = JSON.parse(payloadStr) as Record<string, unknown>;
              if (currentEvent === 'status') {
                setStreamStage(
                  payload.stage === 'thinking'
                    ? `模型思考中 (${String(payload.modelId ?? '')})…`
                    : '生成中…',
                );
              } else if (currentEvent === 'delta') {
                setStreamStage('正在流式输出宣发内容…');
                if (typeof payload.delta === 'string') {
                  setStreamPreview((prev) => prev + payload.delta);
                }
              } else if (currentEvent === 'done') {
                completedRunId = typeof payload.runId === 'string' ? payload.runId : null;
                setStreamStage('生成完成，正在同步最新版本…');
              } else if (currentEvent === 'error') {
                throw new Error(
                  typeof payload.message === 'string' ? payload.message : 'AI Gateway 生成失败',
                );
              }
            } catch (parseErr) {
              if (parseErr instanceof SyntaxError) continue;
              throw parseErr;
            }
          }
        }
      }

      await loadWorkspace();
      if (completedRunId) {
        setSelectedRunId(completedRunId);
      }
      if (mode === 'refine') {
        setRefineInstruction('');
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : '流式生成中断');
      }
    } finally {
      setStreaming(false);
      setStreamStage(null);
    }
  };

  const handleTargetUpdated = (updated: WfPublishTargetDto) => {
    setCampaign((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        publishTargets: prev.publishTargets.map((item) =>
          item.id === updated.id ? updated : item,
        ),
      };
    });
  };

  if (!isAuthenticated) {
    return (
      <section className="rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-8 text-center">
        <h1 className="text-xl font-bold text-[var(--portal-color-text)]">
          登录后即可使用宣发工作台
        </h1>
        <p className="mt-2 text-sm text-[var(--portal-color-text-secondary)]">
          当前处于只读预览模式。登录账号后即可创建宣发项目、运行 AI 流式生成与保存历史版本。
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <a
            href={signInHref}
            className="rounded-xl bg-[var(--portal-color-primary)] px-5 py-2 text-sm font-medium text-white"
          >
            立即登录
          </a>
          <a
            href={basePath}
            className="rounded-xl border border-[var(--portal-color-border)] px-4 py-2 text-sm font-medium text-[var(--portal-color-text)]"
          >
            返回工作流概览
          </a>
        </div>
      </section>
    );
  }

  if (campaignId === 'demo') {
    return (
      <section className="rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-8 text-center">
        <h1 className="text-xl font-bold text-[var(--portal-color-text)]">
          请选择或新建一个宣发项目
        </h1>
        <p className="mt-2 text-sm text-[var(--portal-color-text-secondary)]">
          工作台需要绑定具体的宣发项目以保存素材、生成版本历史和人工发布归档。
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <a
            href={basePath}
            className="rounded-xl bg-[var(--portal-color-primary)] px-4 py-2 text-sm font-medium text-white"
          >
            前往宣发项目列表
          </a>
          <a
            href={`${basePath}/templates`}
            className="rounded-xl border border-[var(--portal-color-border)] px-4 py-2 text-sm font-medium text-[var(--portal-color-text)]"
          >
            从模版库创建
          </a>
        </div>
      </section>
    );
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-10 text-center text-sm text-[var(--portal-color-text-secondary)]">
        正在加载宣发工作台…
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="rounded-2xl border border-[var(--portal-color-error)]/40 bg-[var(--portal-color-error)]/10 p-6 text-sm text-[var(--portal-color-error)]">
        {error || '未找到该宣发项目或无权限访问'}
      </div>
    );
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-6 py-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[var(--portal-color-text-secondary)]">
            <a href={basePath} className="hover:text-[var(--portal-color-primary)]">
              宣发项目
            </a>
            <span>/</span>
            <span className="font-mono text-[var(--portal-color-text)]">
              {title.trim() || campaign.title}
            </span>
          </div>
          <h1 className="mt-1 text-xl font-bold text-[var(--portal-color-text)]">
            {productName.trim() || title.trim() || campaign.title} · AI 宣发工作台
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {saveFeedback && (
            <span className="text-xs font-medium text-[var(--portal-color-success)]">
              {saveFeedback} ✓
            </span>
          )}
          <button
            type="button"
            disabled={savingConfig || streaming}
            onClick={() => void handleSaveConfig()}
            className="cursor-pointer rounded-xl border border-[var(--portal-color-border)] px-3.5 py-2 text-xs font-medium text-[var(--portal-color-text)] hover:bg-[var(--portal-color-surface-alt)] disabled:opacity-50"
          >
            {savingConfig ? '保存中…' : '保存配置'}
          </button>
          {streaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="cursor-pointer rounded-xl bg-[var(--portal-color-error)] px-4 py-2 text-xs font-medium text-white"
            >
              停止生成
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void runGeneration('fresh')}
              className="cursor-pointer rounded-xl bg-[var(--portal-color-primary)] px-4 py-2 text-xs font-medium text-white hover:opacity-90"
            >
              全新生成 (Fresh)
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[var(--portal-color-error)]/40 bg-[var(--portal-color-error)]/10 px-4 py-3 text-sm text-[var(--portal-color-error)]">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left column: Context, Template & Media */}
        <div className="space-y-5 lg:col-span-5">
          <div className="space-y-4 rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-5">
            <h2 className="text-base font-semibold text-[var(--portal-color-text)]">
              1. 产品上下文与模版配置
            </h2>

            <div>
              <label
                htmlFor="wf-studio-title"
                className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
              >
                项目标题 *
              </label>
              <input
                id="wf-studio-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：Voocii v2.0 正式发布宣发"
                className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] px-3 py-1.5 text-sm outline-none focus:border-[var(--portal-color-primary)]"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="wf-studio-product"
                  className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
                >
                  产品名称
                </label>
                <input
                  id="wf-studio-product"
                  type="text"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder={title.trim() || '留空则默认使用项目标题'}
                  className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] px-3 py-1.5 text-sm outline-none focus:border-[var(--portal-color-primary)]"
                />
              </div>

              <div>
                <label
                  id="wf-studio-template-label"
                  htmlFor="wf-studio-template"
                  className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
                >
                  预设模版
                </label>
                <WorkflowSelect
                  id="wf-studio-template"
                  labelId="wf-studio-template-label"
                  variant="background"
                  value={templateId}
                  onChange={setTemplateId}
                  className="py-1.5"
                  options={[
                    { value: '', label: '不使用模版' },
                    ...templates.map((tpl) => ({
                      value: tpl.id,
                      label: tpl.name,
                      description: `(${FORMAT_LABELS[tpl.formatType] ?? tpl.formatType} · ${SCENARIO_LABELS[tpl.scenarioType] ?? tpl.scenarioType})`,
                    })),
                  ]}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  id="wf-studio-tone-label"
                  htmlFor="wf-studio-tone"
                  className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
                >
                  语气风格
                </label>
                <WorkflowSelect
                  id="wf-studio-tone"
                  labelId="wf-studio-tone-label"
                  variant="background"
                  value={tone}
                  onChange={setTone}
                  className="py-1.5"
                  options={TONE_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
                />
              </div>

              <div>
                <label
                  id="wf-studio-language-label"
                  htmlFor="wf-studio-language"
                  className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
                >
                  输出语言
                </label>
                <WorkflowSelect
                  id="wf-studio-language"
                  labelId="wf-studio-language-label"
                  variant="background"
                  value={language}
                  onChange={setLanguage}
                  className="py-1.5"
                  options={LANGUAGE_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
                />
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-[var(--portal-color-text-secondary)]">
                目标发布平台
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PLATFORM_OPTIONS.map((plat) => {
                  const selected = targetPlatforms.includes(plat.id);
                  return (
                    <button
                      key={plat.id}
                      type="button"
                      onClick={() => togglePlatform(plat.id)}
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium ${
                        selected
                          ? 'border-[var(--portal-color-primary)] bg-[var(--portal-color-primary-soft)] text-[var(--portal-color-primary)]'
                          : 'border-[var(--portal-color-border)] text-[var(--portal-color-text-secondary)]'
                      }`}
                    >
                      {plat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="wf-studio-context"
                  className="text-xs font-medium text-[var(--portal-color-text-secondary)]"
                >
                  产品文档 / 介绍 (Markdown)
                </label>
                <label className="cursor-pointer rounded-md border border-[var(--portal-color-border)] px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--portal-color-surface-alt)]">
                  导入 .md / .txt
                  <input
                    type="file"
                    accept=".md,.markdown,.txt,text/markdown,text/plain"
                    onChange={handleImportMarkdown}
                    className="hidden"
                  />
                </label>
              </div>
              <textarea
                ref={contextInputRef}
                id="wf-studio-context"
                rows={8}
                value={productContext}
                onChange={(e) => setProductContext(e.target.value)}
                placeholder="粘贴产品功能说明、核心卖点、Changelog 或官网链接（生成前必填）…"
                className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] p-3 font-mono text-xs text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="wf-studio-instructions"
                className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
              >
                附加自定义要求
              </label>
              <input
                id="wf-studio-instructions"
                type="text"
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder="例如：包含官网链接、控制在 200 字以内"
                className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] px-3 py-1.5 text-sm outline-none focus:border-[var(--portal-color-primary)]"
              />
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--portal-color-text)]">
                2. 媒体素材（截图 / 视频参考）
              </h2>
              <label className="cursor-pointer rounded-lg border border-[var(--portal-color-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--portal-color-surface-alt)]">
                {uploadingImage ? '上传中…' : '上传图片 (≤4MB)'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  disabled={uploadingImage}
                  onChange={handleRelayImageUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <WorkflowSelect
                ariaLabel="选择素材类型"
                size="sm"
                variant="background"
                wrapperClassName="w-full sm:w-36 shrink-0"
                value={newAssetRole}
                onChange={(val) => setNewAssetRole(val as 'screenshot' | 'photo' | 'demo_video')}
                options={[
                  { value: 'screenshot', label: '产品截图' },
                  { value: 'photo', label: '实物/宣传图' },
                  { value: 'demo_video', label: '演示视频' },
                ]}
              />
              <input
                type="url"
                value={newAssetUrl}
                onChange={(e) => setNewAssetUrl(e.target.value)}
                placeholder="粘贴外部素材公网 URL (https://...)"
                className="flex-1 rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] px-3 py-1.5 text-xs outline-none focus:border-[var(--portal-color-primary)]"
              />
              <button
                type="button"
                disabled={addingAsset || !newAssetUrl.trim()}
                onClick={() => void handleAddExternalAsset()}
                className="cursor-pointer rounded-xl border border-[var(--portal-color-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--portal-color-surface-alt)] disabled:opacity-50"
              >
                {addingAsset ? '添加中…' : '添加 URL'}
              </button>
            </div>

            {campaign.assets.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {campaign.assets.map((asset) => (
                  <div
                    key={asset.id}
                    className="overflow-hidden rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)]"
                  >
                    {asset.mimeType.startsWith('video/') ? (
                      <video src={asset.publicUrl} controls className="h-28 w-full object-cover">
                        <track kind="captions" />
                      </video>
                    ) : (
                      <img
                        src={asset.publicUrl}
                        alt={asset.fileName || asset.assetRole}
                        className="h-28 w-full object-cover"
                      />
                    )}
                    <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px]">
                      <span className="truncate text-[var(--portal-color-text-secondary)]">
                        {asset.fileName || asset.assetRole}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAsset(asset.id)}
                        className="cursor-pointer text-[var(--portal-color-error)] hover:underline"
                      >
                        移除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--portal-color-text-tertiary)]">
                暂无素材。可上传 ≤4MB 截图或粘贴外部图床/R2 素材链接（大视频客户端分片直传已在 M1.3
                延后）。
              </p>
            )}
          </div>
        </div>

        {/* Right column: Streaming Output, Refinement, Version History & Export */}
        <div className="space-y-5 lg:col-span-7">
          <div className="space-y-4 rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--portal-color-text)]">
                  3. AI 流式生成与多平台导出
                </h2>
                {selectedRun && (
                  <p className="mt-0.5 text-xs text-[var(--portal-color-text-secondary)]">
                    当前版本：{selectedRun.mode === 'refine' ? '局部微调' : '全新生成'} ·{' '}
                    {selectedRun.modelId} · 耗量{' '}
                    {selectedRun.promptTokens + selectedRun.completionTokens} Tokens
                  </p>
                )}
              </div>

              {succeededRuns.length > 0 && (
                <WorkflowSelect
                  ariaLabel="选择历史生成版本"
                  size="sm"
                  variant="background"
                  align="right"
                  wrapperClassName="w-full sm:w-auto sm:min-w-[230px]"
                  menuClassName="sm:w-max sm:max-w-sm"
                  value={selectedRun?.id ?? ''}
                  onChange={setSelectedRunId}
                  options={succeededRuns.map((run, idx) => ({
                    value: run.id,
                    label: `v${succeededRuns.length - idx} · ${
                      run.mode === 'refine' ? `微调(${run.targetPlatform ?? '全量'})` : '全新生成'
                    } · ${new Date(run.createdAt).toLocaleTimeString()}`,
                  }))}
                />
              )}
            </div>

            {streaming && (
              <div className="space-y-2 rounded-xl border border-[var(--portal-color-primary)]/40 bg-[var(--portal-color-primary-soft)] p-4">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--portal-color-primary)]">
                  <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-[var(--portal-color-primary)]" />
                  <span>{streamStage || '正在生成…'}</span>
                </div>
                {streamPreview && (
                  <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-[var(--portal-color-surface)] p-3 font-mono text-xs text-[var(--portal-color-text-secondary)]">
                    {streamPreview}
                  </pre>
                )}
              </div>
            )}

            <ExportPanel
              assets={campaign.assets}
              selectedRun={selectedRun}
              publishTargets={campaign.publishTargets}
              onTargetUpdated={handleTargetUpdated}
              onDraftSnapshotChange={setCurrentDraftSnapshot}
            />
          </div>

          {selectedRun && (
            <div className="space-y-3 rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--portal-color-text)]">
                  基于当前稿快照微调（恒定 4 段式上下文）
                </h3>
                <WorkflowSelect
                  ariaLabel="选择微调平台范围"
                  size="sm"
                  variant="background"
                  align="right"
                  wrapperClassName="w-full sm:w-auto sm:min-w-[170px]"
                  menuClassName="sm:w-max sm:max-w-xs"
                  value={refineScope}
                  onChange={setRefineScope}
                  options={[
                    { value: 'all', label: '全平台同步微调' },
                    ...targetPlatforms.map((plat) => ({
                      value: plat,
                      label: `仅定向微调：${plat}`,
                    })),
                  ]}
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {REFINE_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setRefineInstruction(chip)}
                    className="cursor-pointer rounded-full border border-[var(--portal-color-border)] bg-[var(--portal-color-surface-alt)] px-2.5 py-1 text-[11px] text-[var(--portal-color-text-secondary)] hover:border-[var(--portal-color-primary)] hover:text-[var(--portal-color-primary)]"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={refineInstruction}
                  onChange={(e) => setRefineInstruction(e.target.value)}
                  placeholder="输入微调要求（将携带上方你手工修改后的最新草稿）…"
                  className="flex-1 rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] px-3 py-2 text-sm outline-none focus:border-[var(--portal-color-primary)]"
                />
                <button
                  type="button"
                  disabled={streaming || !refineInstruction.trim()}
                  onClick={() => void runGeneration('refine')}
                  className="cursor-pointer rounded-xl bg-[var(--portal-color-primary)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  执行微调
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
