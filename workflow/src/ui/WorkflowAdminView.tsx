'use client';

import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  type AIGatewayModelInfo,
  filterModelsForWorkflowSlot,
  type WorkflowModelSlot,
} from '../core/ports/ai-gateway';
import { WorkflowSelect, type WorkflowSelectOption } from './WorkflowSelect';

export interface WorkflowModelSettingsDto {
  gatewayBaseUrl: string | null;
  gatewayAppSource: string | null;
  gatewayJwtIssuer: string | null;
  gatewayJwtAudience: string | null;
  textModel: string | null;
  imageModel: string | null;
  videoModel: string | null;
  updatedAt: string | null;
}

const MODEL_FIELDS: Array<{
  key: 'textModel' | 'imageModel' | 'videoModel';
  slot: WorkflowModelSlot;
  id: string;
  label: string;
  hint: string;
  emptyOption: string;
  acceptedTypesLabel: string;
}> = [
  {
    key: 'textModel',
    slot: 'text',
    id: 'wf-admin-text-model',
    label: '文本模型 (LLM / Multimodal)',
    hint: '筛选 model_type 为 llm 或 multimodal 的模型，用于流式文案生成、多模态识图与局部微调。',
    emptyOption: '未配置（请从列表中选择一个文本模型）',
    acceptedTypesLabel: 'llm / multimodal',
  },
  {
    key: 'imageModel',
    slot: 'image',
    id: 'wf-admin-image-model',
    label: '图像模型 (Image)',
    hint: '筛选 model_type 为 image 的模型，用于宣发配图与视频封面生成。',
    emptyOption: '暂不配置',
    acceptedTypesLabel: 'image',
  },
  {
    key: 'videoModel',
    slot: 'video',
    id: 'wf-admin-video-model',
    label: '视频模型 (Video)',
    hint: '筛选 model_type 为 video 的模型，用于宣发短视频异步生成。',
    emptyOption: '暂不配置',
    acceptedTypesLabel: 'video',
  },
];

export function WorkflowAdminView() {
  const [models, setModels] = useState<AIGatewayModelInfo[]>([]);
  const [gatewayBaseUrl, setGatewayBaseUrl] = useState<string>('');
  const [gatewayAppSource, setGatewayAppSource] = useState<string>('');
  const [gatewayJwtIssuer, setGatewayJwtIssuer] = useState<string>('');
  const [gatewayJwtAudience, setGatewayJwtAudience] = useState<string>('');
  const [textModel, setTextModel] = useState<string>('');
  const [imageModel, setImageModel] = useState<string>('');
  const [videoModel, setVideoModel] = useState<string>('');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fetchModels = useCallback(async () => {
    const res = await fetch('/api/workflow/admin/models', { cache: 'no-store' });
    const json = (await res.json()) as {
      ok?: boolean;
      models?: AIGatewayModelInfo[];
      error?: string;
      code?: string;
    };
    return { res, json };
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const settingsRes = await fetch('/api/workflow/admin/settings', { cache: 'no-store' });
      const settingsJson = (await settingsRes.json()) as {
        ok?: boolean;
        settings?: WorkflowModelSettingsDto;
        error?: string;
      };

      if (!settingsRes.ok || !settingsJson.ok || !settingsJson.settings) {
        throw new Error(settingsJson.error || '加载工作流配置失败');
      }

      const loaded = settingsJson.settings;
      setGatewayBaseUrl(loaded.gatewayBaseUrl ?? '');
      setGatewayAppSource(loaded.gatewayAppSource ?? '');
      setGatewayJwtIssuer(loaded.gatewayJwtIssuer ?? '');
      setGatewayJwtAudience(loaded.gatewayJwtAudience ?? '');
      setTextModel(loaded.textModel ?? '');
      setImageModel(loaded.imageModel ?? '');
      setVideoModel(loaded.videoModel ?? '');
      setUpdatedAt(loaded.updatedAt ?? null);

      if (loaded.gatewayBaseUrl) {
        const { res: modelsRes, json: modelsJson } = await fetchModels();
        if (modelsRes.ok && modelsJson.ok) {
          setModels(modelsJson.models ?? []);
        } else {
          setError(modelsJson.error || '拉取 AI Gateway 模型列表失败');
        }
      } else {
        setModels([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载配置失败');
    } finally {
      setLoading(false);
    }
  }, [fetchModels]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRefreshModels = async () => {
    setRefreshingModels(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const { res, json } = await fetchModels();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || '刷新模型列表失败');
      }
      setModels(json.models ?? []);
      setSuccessMessage(`已从 AI Gateway 同步 ${json.models?.length ?? 0} 个可用模型`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '刷新模型列表失败');
    } finally {
      setRefreshingModels(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch('/api/workflow/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gatewayBaseUrl: gatewayBaseUrl.trim() || null,
          gatewayAppSource: gatewayAppSource.trim() || null,
          gatewayJwtIssuer: gatewayJwtIssuer.trim() || null,
          gatewayJwtAudience: gatewayJwtAudience.trim() || null,
          textModel: textModel.trim() || null,
          imageModel: imageModel.trim() || null,
          videoModel: videoModel.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        settings?: WorkflowModelSettingsDto;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.settings) {
        throw new Error(json.error || '保存配置失败');
      }

      setGatewayBaseUrl(json.settings.gatewayBaseUrl ?? '');
      setGatewayAppSource(json.settings.gatewayAppSource ?? '');
      setGatewayJwtIssuer(json.settings.gatewayJwtIssuer ?? '');
      setGatewayJwtAudience(json.settings.gatewayJwtAudience ?? '');
      setTextModel(json.settings.textModel ?? '');
      setImageModel(json.settings.imageModel ?? '');
      setVideoModel(json.settings.videoModel ?? '');
      setUpdatedAt(json.settings.updatedAt ?? null);

      if (json.settings.gatewayBaseUrl) {
        const { res: modelsRes, json: modelsJson } = await fetchModels();
        if (modelsRes.ok && modelsJson.ok) {
          setModels(modelsJson.models ?? []);
          setSuccessMessage(
            `Workflow 配置已保存，并同步 ${modelsJson.models?.length ?? 0} 个可用模型`,
          );
        } else {
          setSuccessMessage('配置已保存，但拉取模型列表失败，请检查网关地址与 JWT 配置');
          setError(modelsJson.error || '拉取模型列表失败');
        }
      } else {
        setModels([]);
        setSuccessMessage('Workflow 配置已保存');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存配置失败');
    } finally {
      setSaving(false);
    }
  };

  const valuesMap = {
    textModel,
    imageModel,
    videoModel,
  };

  const settersMap = {
    textModel: setTextModel,
    imageModel: setImageModel,
    videoModel: setVideoModel,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--portal-color-text)]">Workflow 配置</h1>
          <p className="mt-1 text-sm text-[var(--portal-color-text-secondary)]">
            配置 AI Gateway 连接参数（Base URL、JWT Issuer/Audience），并从{' '}
            <code className="font-mono text-xs">/admin/models</code> 动态配置文本、图像与视频模型。
          </p>
        </div>

        <button
          type="button"
          disabled={loading || refreshingModels || !gatewayBaseUrl.trim()}
          onClick={() => void handleRefreshModels()}
          className="cursor-pointer rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-4 py-2 text-sm font-medium text-[var(--portal-color-text)] transition-colors hover:bg-[var(--portal-color-surface-alt)] disabled:opacity-50"
        >
          {refreshingModels ? '同步中…' : `刷新模型列表 (${models.length})`}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[var(--portal-color-error)]/40 bg-[var(--portal-color-error)]/10 px-4 py-3 text-sm text-[var(--portal-color-error)]">
          {error}
        </div>
      )}

      {successMessage && (
        <div className="rounded-xl border border-[var(--portal-color-success)]/40 bg-[var(--portal-color-success)]/10 px-4 py-3 text-sm text-[var(--portal-color-success)]">
          {successMessage}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-10 text-center text-sm text-[var(--portal-color-text-secondary)]">
          正在加载工作流配置…
        </div>
      ) : (
        <form
          onSubmit={handleSave}
          className="space-y-6 rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-6"
        >
          <div className="space-y-4 rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] p-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--portal-color-text)]">
                AI Gateway 连接与 JWT 参数
              </h2>
              <p className="mt-0.5 text-xs text-[var(--portal-color-text-secondary)]">
                共享签名密钥 <code className="font-mono">WF_AI_GATEWAY_JWT_SECRET</code>{' '}
                仍保存在服务端环境变量中；网关地址与 JWT Claim 在此统一配置。
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="wf-admin-gateway-url"
                  className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
                >
                  AI Gateway Base URL *
                </label>
                <input
                  id="wf-admin-gateway-url"
                  type="url"
                  value={gatewayBaseUrl}
                  onChange={(e) => setGatewayBaseUrl(e.target.value)}
                  placeholder="https://ai.voocii.com/v1"
                  className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-2 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
                />
              </div>

              <div>
                <label
                  htmlFor="wf-admin-app-source"
                  className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
                >
                  App Source (app_source，可选)
                </label>
                <input
                  id="wf-admin-app-source"
                  type="text"
                  value={gatewayAppSource}
                  onChange={(e) => setGatewayAppSource(e.target.value)}
                  placeholder="留空则自动取当前访问域名（如 voocii.com / localhost）"
                  className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-2 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="wf-admin-jwt-issuer"
                  className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
                >
                  JWT Issuer (iss，可选)
                </label>
                <input
                  id="wf-admin-jwt-issuer"
                  type="text"
                  value={gatewayJwtIssuer}
                  onChange={(e) => setGatewayJwtIssuer(e.target.value)}
                  placeholder="https://voocii.com（留空则不写入 iss）"
                  className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-2 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
                />
              </div>

              <div>
                <label
                  htmlFor="wf-admin-jwt-audience"
                  className="mb-1 block text-xs font-medium text-[var(--portal-color-text-secondary)]"
                >
                  JWT Audience (aud，可选)
                </label>
                <input
                  id="wf-admin-jwt-audience"
                  type="text"
                  value={gatewayJwtAudience}
                  onChange={(e) => setGatewayJwtAudience(e.target.value)}
                  placeholder="https://ai.voocii.com（留空则不写入 aud）"
                  className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-3 py-2 text-sm text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)]"
                />
              </div>
            </div>

            {!gatewayBaseUrl.trim() && (
              <p className="text-xs text-[var(--portal-color-primary)]">
                填写并保存 AI Gateway Base URL 后，将自动从网关拉取可用模型列表。
              </p>
            )}
          </div>

          <div className="space-y-5">
            {MODEL_FIELDS.map((field) => {
              const value = valuesMap[field.key];
              const setValue = settersMap[field.key];
              const slotModels = filterModelsForWorkflowSlot(models, field.slot);
              const selectedInfo =
                slotModels.find((m) => m.id === value) ?? models.find((m) => m.id === value);
              const isLegacyMissing = Boolean(value) && !slotModels.some((m) => m.id === value);

              const selectOptions: WorkflowSelectOption[] = [
                { value: '', label: field.emptyOption },
                ...(isLegacyMissing
                  ? [
                      {
                        value,
                        label: value,
                        description: '(已保存 · 网关当前未返回该类型)',
                      },
                    ]
                  : []),
                ...slotModels.map((m) => ({
                  value: m.id,
                  label: `${m.id} · ${m.provider}`,
                  description: `${m.modelType ? `[${m.modelType}]` : ''}${
                    m.minRole ? ` · min_role:${m.minRole}` : ''
                  }${m.capabilities.length > 0 ? ` (${m.capabilities.join(', ')})` : ''}`.trim(),
                })),
              ];

              return (
                <div
                  key={field.key}
                  className="rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-background)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      id={`${field.id}-label`}
                      htmlFor={field.id}
                      className="block text-sm font-semibold text-[var(--portal-color-text)]"
                    >
                      {field.label}
                    </label>
                    <span className="text-xs text-[var(--portal-color-text-tertiary)]">
                      可用 {slotModels.length} 个
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--portal-color-text-secondary)]">
                    {field.hint}
                  </p>

                  <div className="mt-3">
                    <WorkflowSelect
                      id={field.id}
                      labelId={`${field.id}-label`}
                      value={value}
                      onChange={setValue}
                      options={selectOptions}
                      placeholder={field.emptyOption}
                    />
                  </div>

                  {slotModels.length === 0 && (
                    <p className="mt-2 text-xs text-[var(--portal-color-text-tertiary)]">
                      网关暂未返回 <code className="font-mono">{field.acceptedTypesLabel}</code>{' '}
                      类型模型，开通后点击右上角「刷新模型列表」即可配置。
                    </p>
                  )}

                  {selectedInfo && (
                    <div className="mt-2 space-y-1.5">
                      {selectedInfo.description && (
                        <p className="text-xs text-[var(--portal-color-text-secondary)]">
                          {selectedInfo.description}
                        </p>
                      )}
                      {selectedInfo.capabilities.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {selectedInfo.capabilities.map((cap) => (
                            <span
                              key={cap}
                              className="rounded-full border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--portal-color-text-secondary)]"
                            >
                              {cap}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--portal-color-border)] pt-4">
            <span className="text-xs text-[var(--portal-color-text-tertiary)]">
              {updatedAt ? `上次保存：${new Date(updatedAt).toLocaleString()}` : '尚未保存过配置'}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded-xl bg-[var(--portal-color-primary)] px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {saving ? '保存中…' : '保存配置'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
