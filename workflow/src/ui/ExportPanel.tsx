'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  formatPlatformContentForCopy,
  validateXPostLength,
  validateYouTubeTitle,
} from '../core/domain/platform-validators';
import type { WfGenerationRunDto, WfMediaAssetDto, WfPublishTargetDto } from './types';

export interface ExportPanelProps {
  assets: WfMediaAssetDto[];
  selectedRun: WfGenerationRunDto | null;
  publishTargets: WfPublishTargetDto[];
  onTargetUpdated: (updated: WfPublishTargetDto) => void;
  onDraftSnapshotChange?: (snapshot: string) => void;
}

const PLATFORM_TAB_LABELS: Record<string, string> = {
  x: 'X.com',
  youtube: 'YouTube',
  xiaohongshu: '小红书',
  linkedin: 'LinkedIn',
  markdown: 'Markdown',
};

function normalizePlatformRecord(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') return { body: raw };
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return { ...(raw as Record<string, unknown>) };
  }
  return {};
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  if (typeof value === 'string' && value.trim()) {
    return [value];
  }
  return [];
}

export function ExportPanel({
  assets,
  selectedRun,
  publishTargets,
  onTargetUpdated,
  onDraftSnapshotChange,
}: ExportPanelProps) {
  const [activeTab, setActiveTab] = useState<string>('x');
  const [editedMap, setEditedMap] = useState<Record<string, Record<string, unknown>>>({});
  const [externalUrls, setExternalUrls] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savingTargetId, setSavingTargetId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const runTargets = useMemo(() => {
    if (!selectedRun) return [];
    return publishTargets.filter((t) => t.generationRunId === selectedRun.id);
  }, [publishTargets, selectedRun]);

  const platformKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const target of runTargets) {
      keys.add(target.platform);
    }
    const rawPlatforms = selectedRun?.rawOutput?.platforms;
    if (rawPlatforms && typeof rawPlatforms === 'object') {
      for (const k of Object.keys(rawPlatforms)) {
        keys.add(k);
      }
    }
    return Array.from(keys);
  }, [runTargets, selectedRun]);

  useEffect(() => {
    const nextMap: Record<string, Record<string, unknown>> = {};
    const nextUrls: Record<string, string> = {};

    const rawPlatforms = selectedRun?.rawOutput?.platforms ?? {};
    for (const key of Object.keys(rawPlatforms)) {
      nextMap[key] = normalizePlatformRecord(rawPlatforms[key]);
    }
    for (const target of runTargets) {
      nextMap[target.platform] = normalizePlatformRecord(target.adaptedContent);
      nextUrls[target.id] = target.externalPostUrl ?? '';
    }

    setEditedMap(nextMap);
    setExternalUrls(nextUrls);
    setActionError(null);
  }, [selectedRun, runTargets]);

  useEffect(() => {
    if (platformKeys.length > 0 && !platformKeys.includes(activeTab)) {
      setActiveTab(platformKeys[0]!);
    }
  }, [platformKeys, activeTab]);

  useEffect(() => {
    if (!onDraftSnapshotChange) return;
    const snapshot = JSON.stringify(
      {
        summary: selectedRun?.rawOutput?.summary ?? '',
        platforms: editedMap,
      },
      null,
      2,
    );
    onDraftSnapshotChange(snapshot);
  }, [editedMap, onDraftSnapshotChange, selectedRun?.rawOutput?.summary]);

  const copyText = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      setActionError('浏览器剪贴板权限受限，请手动选中文本复制。');
    }
  };

  const updatePlatformField = (platform: string, patch: Record<string, unknown>) => {
    setEditedMap((prev) => ({
      ...prev,
      [platform]: {
        ...(prev[platform] ?? {}),
        ...patch,
      },
    }));
  };

  const handleSaveTarget = async (target: WfPublishTargetDto, markManualPublished: boolean) => {
    setSavingTargetId(target.id);
    setActionError(null);
    const urlInput = (externalUrls[target.id] ?? '').trim();

    if (markManualPublished && urlInput) {
      try {
        new URL(urlInput);
      } catch {
        setActionError('请输入合法的发布外链 URL（以 https:// 开头）');
        setSavingTargetId(null);
        return;
      }
    }

    try {
      const res = await fetch(`/api/workflow/publish-targets/${target.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adaptedContent: editedMap[target.platform] ?? target.adaptedContent,
          ...(markManualPublished ? { status: 'published_manual' } : {}),
          externalPostUrl: urlInput || null,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        publishTarget?: WfPublishTargetDto;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.publishTarget) {
        throw new Error(json.error || '保存发布状态失败');
      }
      onTargetUpdated(json.publishTarget);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSavingTargetId(null);
    }
  };

  if (!selectedRun) {
    return (
      <div className="rounded-2xl border border-dashed border-[var(--portal-color-border)] bg-[var(--portal-color-background)]/40 p-8 text-center text-sm text-[var(--portal-color-text-secondary)]">
        尚未生成宣发内容。点击上方「全新生成」开始生成多平台适配文案。
      </div>
    );
  }

  if (platformKeys.length === 0) {
    return (
      <div className="rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] p-5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--portal-color-text)]">
            原始生成文本
          </span>
          <button
            type="button"
            onClick={() => copyText('raw', selectedRun.rawOutput?.rawText ?? '')}
            className="cursor-pointer rounded-lg border border-[var(--portal-color-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--portal-color-surface)]"
          >
            {copiedKey === 'raw' ? '已复制 ✓' : '一键复制'}
          </button>
        </div>
        <pre className="whitespace-pre-wrap text-xs text-[var(--portal-color-text-secondary)]">
          {selectedRun.rawOutput?.rawText || selectedRun.errorMessage || '暂无可展示内容'}
        </pre>
      </div>
    );
  }

  const activeTarget = runTargets.find((t) => t.platform === activeTab) ?? null;
  const activeContent = editedMap[activeTab] ?? {};

  const renderPlatformEditor = () => {
    if (activeTab === 'x') {
      const posts = toStringArray(activeContent.posts);
      const effectivePosts =
        posts.length > 0
          ? posts
          : typeof activeContent.body === 'string'
            ? [activeContent.body]
            : [''];
      const hashtags = toStringArray(activeContent.hashtags);

      return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--portal-color-text-secondary)]">
              支持单条推文或 Thread 分段（每条实时校验 280 字符上限）
            </span>
            <button
              type="button"
              onClick={() => copyText('x-all', formatPlatformContentForCopy('x', activeContent))}
              className="cursor-pointer rounded-lg bg-[var(--portal-color-primary)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
            >
              {copiedKey === 'x-all' ? '已复制全部 ✓' : '一键复制全部推文'}
            </button>
          </div>

          {effectivePosts
            .map((text, pos) => ({ slotKey: `x-post-slot-${pos + 1}`, pos, text }))
            .map((item) => {
              const check = validateXPostLength(item.text);
              return (
                <div
                  key={item.slotKey}
                  className="space-y-2 rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--portal-color-text-secondary)]">
                      推文 #{item.pos + 1}
                    </span>
                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono font-medium ${
                          check.valid
                            ? 'text-[var(--portal-color-success)]'
                            : 'text-[var(--portal-color-error)]'
                        }`}
                      >
                        {check.length} / {check.maxLength}
                        {check.remaining < 0 ? ` (超出 ${Math.abs(check.remaining)} 字)` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(item.slotKey, item.text)}
                        className="cursor-pointer rounded-md border border-[var(--portal-color-border)] px-2 py-0.5 text-xs hover:bg-[var(--portal-color-surface)]"
                      >
                        {copiedKey === item.slotKey ? '已复制 ✓' : '复制本条'}
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={item.text}
                    onChange={(e) => {
                      const updated = [...effectivePosts];
                      updated[item.pos] = e.target.value;
                      updatePlatformField('x', { posts: updated });
                    }}
                    className="w-full rounded-lg border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-2.5 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
                  />
                </div>
              );
            })}

          <div>
            <label
              htmlFor="wf-export-x-hashtags"
              className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
            >
              推荐 Hashtags（空格或逗号分隔）
            </label>
            <input
              id="wf-export-x-hashtags"
              type="text"
              value={hashtags.join(' ')}
              onChange={(e) =>
                updatePlatformField('x', {
                  hashtags: e.target.value
                    .split(/[\s,]+/)
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="w-full rounded-lg border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-1.5 text-xs text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
            />
          </div>
        </div>
      );
    }

    if (activeTab === 'youtube') {
      const titles = toStringArray(activeContent.titles);
      const effectiveTitles = titles.length > 0 ? titles : [''];
      const description =
        typeof activeContent.description === 'string'
          ? activeContent.description
          : typeof activeContent.body === 'string'
            ? activeContent.body
            : '';
      const tags = toStringArray(activeContent.tags);
      const coverCopy = typeof activeContent.coverCopy === 'string' ? activeContent.coverCopy : '';

      return (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--portal-color-text-secondary)]">
                备选视频标题（≤ 100 字符）
              </span>
            </div>
            {effectiveTitles
              .map((text, pos) => ({ slotKey: `yt-title-slot-${pos + 1}`, pos, text }))
              .map((item) => {
                const titleCheck = validateYouTubeTitle(item.text);
                return (
                  <div key={item.slotKey} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={item.text}
                      onChange={(e) => {
                        const next = [...effectiveTitles];
                        next[item.pos] = e.target.value;
                        updatePlatformField('youtube', { titles: next });
                      }}
                      className="flex-1 rounded-lg border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-1.5 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
                    />
                    <span
                      className={`w-16 text-right font-mono text-xs ${
                        titleCheck.valid
                          ? 'text-[var(--portal-color-text-secondary)]'
                          : 'text-[var(--portal-color-error)]'
                      }`}
                    >
                      {titleCheck.length}/100
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(item.slotKey, item.text)}
                      className="cursor-pointer rounded-lg border border-[var(--portal-color-border)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--portal-color-surface-alt)]"
                    >
                      {copiedKey === item.slotKey ? '已复制 ✓' : '复制标题'}
                    </button>
                  </div>
                );
              })}
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="wf-export-yt-desc"
                className="text-xs font-medium text-[var(--portal-color-text-secondary)]"
              >
                视频描述 (Description)
              </label>
              <button
                type="button"
                onClick={() => copyText('yt-desc', description)}
                className="cursor-pointer rounded-lg border border-[var(--portal-color-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--portal-color-surface-alt)]"
              >
                {copiedKey === 'yt-desc' ? '已复制 ✓' : '复制描述'}
              </button>
            </div>
            <textarea
              id="wf-export-yt-desc"
              rows={6}
              value={description}
              onChange={(e) => updatePlatformField('youtube', { description: e.target.value })}
              className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-3 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="wf-export-yt-tags"
                className="text-xs font-medium text-[var(--portal-color-text-secondary)]"
              >
                Tags（逗号分隔）
              </label>
              <button
                type="button"
                onClick={() => copyText('yt-tags', tags.join(', '))}
                className="cursor-pointer rounded-lg border border-[var(--portal-color-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--portal-color-surface-alt)]"
              >
                {copiedKey === 'yt-tags' ? '已复制 ✓' : '复制 Tags'}
              </button>
            </div>
            <input
              id="wf-export-yt-tags"
              type="text"
              value={tags.join(', ')}
              onChange={(e) =>
                updatePlatformField('youtube', {
                  tags: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="w-full rounded-lg border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-1.5 text-xs text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
            />
          </div>

          {coverCopy && (
            <div className="rounded-xl bg-[var(--portal-color-surface-alt)] p-3 text-xs text-[var(--portal-color-text-secondary)]">
              <span className="font-semibold text-[var(--portal-color-text)]">封面文案建议：</span>
              {coverCopy}
            </div>
          )}
        </div>
      );
    }

    const titleKey = activeTab === 'linkedin' ? 'headline' : 'title';
    const titleVal =
      typeof activeContent[titleKey] === 'string'
        ? (activeContent[titleKey] as string)
        : typeof activeContent.title === 'string'
          ? activeContent.title
          : '';
    const bodyVal = typeof activeContent.body === 'string' ? activeContent.body : '';
    const hashtags = toStringArray(activeContent.hashtags);

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--portal-color-text-secondary)]">
            {PLATFORM_TAB_LABELS[activeTab] ?? activeTab} 适配文案
          </span>
          <button
            type="button"
            onClick={() =>
              copyText(`plat-${activeTab}`, formatPlatformContentForCopy(activeTab, activeContent))
            }
            className="cursor-pointer rounded-lg bg-[var(--portal-color-primary)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
          >
            {copiedKey === `plat-${activeTab}` ? '已复制 ✓' : '一键复制全文'}
          </button>
        </div>

        <div>
          <label
            htmlFor="wf-export-plat-title"
            className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
          >
            标题 / Headline
          </label>
          <input
            id="wf-export-plat-title"
            type="text"
            value={titleVal}
            onChange={(e) => updatePlatformField(activeTab, { [titleKey]: e.target.value })}
            className="w-full rounded-lg border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-1.5 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
          />
        </div>

        <div>
          <label
            htmlFor="wf-export-plat-body"
            className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
          >
            正文内容
          </label>
          <textarea
            id="wf-export-plat-body"
            rows={8}
            value={bodyVal}
            onChange={(e) => updatePlatformField(activeTab, { body: e.target.value })}
            className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-3 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
          />
        </div>

        {activeTab !== 'markdown' && (
          <div>
            <label
              htmlFor="wf-export-plat-hashtags"
              className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
            >
              Hashtags
            </label>
            <input
              id="wf-export-plat-hashtags"
              type="text"
              value={hashtags.join(' ')}
              onChange={(e) =>
                updatePlatformField(activeTab, {
                  hashtags: e.target.value
                    .split(/[\s,]+/)
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="w-full rounded-lg border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-1.5 text-xs text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {selectedRun.rawOutput?.summary && (
        <div className="rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface-alt)] px-4 py-3 text-xs text-[var(--portal-color-text-secondary)]">
          <span className="font-semibold text-[var(--portal-color-text)]">核心切入点：</span>
          {selectedRun.rawOutput.summary}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-[var(--portal-color-border)] pb-3">
        {platformKeys.map((plat) => {
          const target = runTargets.find((t) => t.platform === plat);
          const isPublished = target?.status === 'published_manual';
          return (
            <button
              key={plat}
              type="button"
              onClick={() => setActiveTab(plat)}
              className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors ${
                activeTab === plat
                  ? 'bg-[var(--portal-color-primary)] text-white'
                  : 'border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] text-[var(--portal-color-text-secondary)] hover:bg-[var(--portal-color-surface-alt)]'
              }`}
            >
              {PLATFORM_TAB_LABELS[plat] ?? plat}
              {isPublished ? ' ✓' : ''}
            </button>
          );
        })}
      </div>

      {actionError && (
        <div className="rounded-xl border border-[var(--portal-color-error)]/40 bg-[var(--portal-color-error)]/10 px-3 py-2 text-xs text-[var(--portal-color-error)]">
          {actionError}
        </div>
      )}

      {renderPlatformEditor()}

      {selectedRun.rawOutput?.videoScript !== undefined &&
        selectedRun.rawOutput.videoScript !== null &&
        String(selectedRun.rawOutput.videoScript).trim() !== '' && (
          <div className="rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--portal-color-text)]">
                配套视频分镜 / 口播脚本
              </span>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    'video-script',
                    typeof selectedRun.rawOutput?.videoScript === 'string'
                      ? selectedRun.rawOutput.videoScript
                      : JSON.stringify(selectedRun.rawOutput?.videoScript, null, 2),
                  )
                }
                className="cursor-pointer rounded-md border border-[var(--portal-color-border)] px-2 py-0.5 text-xs"
              >
                {copiedKey === 'video-script' ? '已复制 ✓' : '复制脚本'}
              </button>
            </div>
            <pre className="whitespace-pre-wrap text-xs text-[var(--portal-color-text-secondary)]">
              {typeof selectedRun.rawOutput.videoScript === 'string'
                ? selectedRun.rawOutput.videoScript
                : JSON.stringify(selectedRun.rawOutput.videoScript, null, 2)}
            </pre>
          </div>
        )}

      {selectedRun.rawOutput?.imagePrompts && selectedRun.rawOutput.imagePrompts.length > 0 && (
        <div className="rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] p-4">
          <p className="mb-2 text-xs font-semibold text-[var(--portal-color-text)]">
            AI 配图提示词 / 视觉建议
          </p>
          <ul className="space-y-1.5 text-xs text-[var(--portal-color-text-secondary)]">
            {selectedRun.rawOutput.imagePrompts.map((prompt) => (
              <li key={prompt} className="flex items-start justify-between gap-2">
                <span>• {prompt}</span>
                <button
                  type="button"
                  onClick={() => copyText(`img-prompt-${prompt}`, prompt)}
                  className="shrink-0 cursor-pointer rounded border border-[var(--portal-color-border)] px-2 py-0.5 text-[11px]"
                >
                  {copiedKey === `img-prompt-${prompt}` ? '已复制' : '复制'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {assets.length > 0 && (
        <div className="rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] p-4">
          <p className="mb-2 text-xs font-semibold text-[var(--portal-color-text)]">
            关联素材下载（用于手动发布附件）
          </p>
          <div className="flex flex-wrap gap-2">
            {assets.map((asset) => (
              <a
                key={asset.id}
                href={asset.publicUrl}
                download={asset.fileName || true}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-1.5 text-xs font-medium text-[var(--portal-color-text)] hover:border-[var(--portal-color-primary)]"
              >
                下载 {asset.fileName || asset.assetRole} ↗
              </a>
            ))}
          </div>
        </div>
      )}

      {activeTarget && (
        <div className="space-y-3 rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface-alt)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-[var(--portal-color-text)]">
                人工辅助发布归档 · {PLATFORM_TAB_LABELS[activeTab] ?? activeTab}
              </span>
              <p className="text-[11px] text-[var(--portal-color-text-secondary)]">
                当前状态：
                {activeTarget.status === 'published_manual' ? '已手动发布归档' : '待手动导出'}
                {activeTarget.publishedAt
                  ? `（${new Date(activeTarget.publishedAt).toLocaleString()}）`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              disabled={savingTargetId === activeTarget.id}
              onClick={() => handleSaveTarget(activeTarget, false)}
              className="cursor-pointer rounded-lg border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-1.5 text-xs font-medium text-[var(--portal-color-text)] hover:bg-[var(--portal-color-background)] disabled:opacity-50"
            >
              保存文案微调
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              value={externalUrls[activeTarget.id] ?? ''}
              onChange={(e) =>
                setExternalUrls((prev) => ({ ...prev, [activeTarget.id]: e.target.value }))
              }
              placeholder="贴入发布后的外部链接（如 https://x.com/.../status/...）"
              className="flex-1 rounded-lg border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-1.5 text-xs text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
            />
            <button
              type="button"
              disabled={savingTargetId === activeTarget.id}
              onClick={() => handleSaveTarget(activeTarget, true)}
              className="cursor-pointer rounded-lg bg-[var(--portal-color-success)] px-4 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {savingTargetId === activeTarget.id ? '保存中…' : '标记已手动发布'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
