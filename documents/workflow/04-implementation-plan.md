# 产品宣发工作流 Web App — 实施计划与进度追踪 (Implementation Plan)

> **当前状态**：Planning Complete（待启动 Phase 0 / Phase 1）  
> **人力基准**：按 1 名全栈工程师投入评估  
> **关联文档**：[需求文档](file:///Users/rick/src/portal/documents/workflow/01-requirements.md) ｜ [可行性评估](file:///Users/rick/src/portal/documents/workflow/02-feasibility-assessment.md) ｜ [架构设计](file:///Users/rick/src/portal/documents/workflow/03-architecture-design.md)

---

## 阶段总览

| 阶段 | 核心目标 | 预计周期 | 当前状态 | 进度 |
| :--- | :--- | :---: | :---: | :---: |
| **Phase 0** | 外部配置与环境就绪（AI Gateway / R2 CORS） | 0.5 天 | ✅ 已完成 | 100% |
| **Phase 1 (P0 MVP)** | AI 宣发生成工作台 + 人工辅助导出闭环 | 1 ~ 1.5 周 | 🚧 进行中 | 90% |
| **Phase 2 (P1)** | 多模态生图/生视频、ZIP 打包与 Portal 协同 | 1 ~ 1.5 周 | ⬜ 待规划 | 0% |
| **Phase 3 (P2)** | 平台 API 自动发布、充值联动与独立剥离 | 按需演进 | ⬜ 远期规划 | 0% |

---

## Phase 0：环境与配置前置准备

**阶段目标**：补齐 AI Gateway 鉴权参数与 R2 浏览器直传跨域规则，确保本地与 Vercel 环境具备联调条件。

- [x] **P0-Env-1**：已配置 `WF_AI_GATEWAY_BASE_URL`（含 `/v1` 前缀）与共享密钥 `WF_AI_GATEWAY_JWT_SECRET`；`WF_AI_GATEWAY_JWT_ISSUER` / `WF_AI_GATEWAY_JWT_AUDIENCE` 当前留空（代码侧仅在非空时写入 `iss`/`aud` Claim）。
- [x] **P0-Env-2**：已确认开发环境使用 `qwen3.8-max-0902` 模型，且所有角色（`'user'` / `'vip'` / `'admin'`）均可调用。
- [ ] **P0-Env-3（按需可选）**：仅当工作流需要由**浏览器直传 > 4.5MB 视频或大图到 R2** 时，需在 Cloudflare R2 Bucket 设置允许 `PUT` / `GET` / `HEAD` 的 CORS 策略；若 P0 仅经服务端中转上传 ≤ 4MB 产品图片（沿用现有 `uploadToR2` 链路），本项可直接跳过。
- [x] **P0-Env-4**：本地 `.env` 已配置完整 `WF_AI_GATEWAY_*`（含 `WF_AI_GATEWAY_TEXT_MODEL="qwen3.8-max-0902"`），数据库沿用现有 Supabase PostgreSQL `DATABASE_URL` / `DIRECT_URL`（生产环境配置在 `M1.5-4` 同步录入 Vercel）。
- [x] **P0-Env-5**：已确认 Vercel 控制台 Portal 项目 `Settings -> Functions` 的 **Fluid Compute** 为 `Enabled` 状态（将在下次代码部署时自动生效）。

---

## Phase 1（P0 MVP）：AI 宣发生成工作台 + 人工辅助导出

**阶段目标**：跑通“登录鉴权 → 素材上传（R2）→ 选模版/自定义要求 → 调用 AI Gateway (`WF_AI_GATEWAY_TEXT_MODEL`，开发环境为 `qwen3.8-max-0902`) 流式生成与快照微调 → 人工辅助导出与归档”全流程，随 Portal 合并部署上线 Vercel。

### Milestone 1.1：独立目录骨架与 `apps/web` 薄挂载（第 1~2 天）
- [x] **M1.1-1**：在仓库根目录创建 `workflow/`（`@portal/workflow`），配置 `package.json`、`tsconfig.json` 并接入 [pnpm-workspace.yaml](file:///Users/rick/src/portal/pnpm-workspace.yaml)。
- [x] **M1.1-2**：更新 [next.config.ts](file:///Users/rick/src/portal/apps/web/next.config.ts)，将 `'@portal/workflow'` 加入 `transpilePackages`；建立依赖边界检查（确保 `workflow/` 不引用 `apps/web`）。
- [x] **M1.1-3**：在 `apps/web/src/app/[locale]/workflow/` 挂载薄路由壳（`layout.tsx` 校验 NextAuth 登录态，向所有已登录用户 `admin`/`editor`/`viewer` 开放），在 `apps/web/src/app/api/workflow/` 挂载薄 API 透传入口。
- [x] **M1.1-4**：在 `apps/web/src/adapters/workflow-bridge.ts` 实现 `AuthPort`。

### Milestone 1.2：独立数据模型与系统预设模版（第 1~2 天）
- [x] **M1.2-1**：在 [schema.prisma](file:///Users/rick/src/portal/packages/db/prisma/schema.prisma) 中新增工作流独立表（`WfTemplate`、`WfCampaign`、`WfMediaAsset`、`WfGenerationRun`、`WfPublishTarget`，采用独立 Schema 或 `wf_*` 前缀，不建跨边界外键）。
- [x] **M1.2-2**：确认 `WfGenerationRun` 包含 `parentRunId`、`mode`（`fresh | refine`）、`targetPlatform`、`instruction`、`promptTokens`、`completionTokens`。
- [x] **M1.2-3**：执行 Prisma Migration，并编写系统预设模版 Seed（覆盖纯文字 / 图文 / 视频配文 × 产品首发 / 版本更新 / 功能亮点）。
- [x] **M1.2-4**：在 `workflow/src/server/router.ts` 完成基础 tRPC CRUD（Campaign / Template / Asset，强校验 `userId` 属主）。

### Milestone 1.3：素材输入与 R2 客户端直传（延后 · 按需启用）
- [ ] **M1.3-1（延后）**：实现 `/api/workflow/upload/presign` 与 `/api/workflow/upload/multipart/*` 签名签发与合并接口（待 R2 Bucket 配置 CORS 后启用）。
- [ ] **M1.3-2（延后）**：实现前端直传组件：图片单传 + 大视频（≥ 100MB）分片并发直传，带进度条、客户端媒体元数据读取（时长/分辨率/体积）与入库 `WfMediaAsset`。
- [ ] **M1.3-3（已并入 M1.5-1）**：纯浏览器端产品文档输入区（Markdown 编辑 + `.md`/`.txt` 本地文件解析）。

### Milestone 1.4：AI Gateway JWT 签发、额度查询与流式生成（第 4~5 天）
- [x] **M1.4-1**：引入 `jose`，实现服务端短效 `HS256` JWT 签发器（`sub = user.id`、`exp = 5m`、角色映射 `admin->admin`、`editor->vip`、`viewer->user`）。
- [x] **M1.4-2**：实现 `QuotaPort` 对接 `GET /v1/user/quota`，在工作台顶部展示剩余额度，并统一处理 `402 insufficient_quota` / `403 model_not_allowed` 等网关错误码。
- [x] **M1.4-3**：实现 `AIGatewayPort` 对接 `POST ${WF_AI_GATEWAY_BASE_URL}/chat/completions`（默认读取 `WF_AI_GATEWAY_TEXT_MODEL`，开发环境为 `"qwen3.8-max-0902"`，`stream: true`）；路由强制声明 `runtime = 'nodejs'` 与 `maxDuration = 300`，支持 SSE 立即建连、10s 心跳保活、`req.signal` 级联中止并在流结束时落库 `WfGenerationRun` 与 Token 耗量。
- [x] **M1.4-4**：实现模版引擎与双模式上下文构造器：
  - `fresh`：全新生成；
  - `refine`：基于当前编辑器快照（含用户手工修改）的恒定 4 段式局部微调，支持全量与单平台定向微调。

### Milestone 1.5：工作台 UI、人工导出闭环与验收上线（第 6~7 天）
- [x] **M1.5-1**：完成 `StudioWorkspace` 主工作台（左：Markdown 编辑与 `.md`/`.txt` 本地解析、外部素材 URL / ≤4MB 图片添加与模版选择；右：流式生成、分平台 Tab 展示、局部微调指令栏与版本历史回退）。
- [x] **M1.5-2**：完成 `ExportPanel`（X.com 280 字实时校验 / YouTube 标题描述 Tags 分块一键复制 / 媒体下载 / 标记“已手动发布”并保存外链归档）。
- [x] **M1.5-3**：完成单元测试（JWT 签名与角色映射、Prompt 快照构造、权限属主拦截）与端到端冒烟验证（对应 PRD 第 7 节 P0 验收标准）。
- [ ] **M1.5-4**：将 `WF_AI_GATEWAY_JWT_SECRET` 同步录入 Vercel 生产环境变量后推送部署，验证 Vercel 合并构建成功及线上后台网关/模型配置与生成闭环。

### Milestone 1.6：管理后台 Workflow 配置页（网关连接 + 动态拉取 `/v1/admin/models`）
- [x] **M1.6-1**：在 [schema.prisma](file:///Users/rick/src/portal/packages/db/prisma/schema.prisma) 新增并扩展 `WfSetting`（`wf_settings`）持久化配置表，存储 `gatewayBaseUrl`、`gatewayJwtIssuer`、`gatewayJwtAudience` 与 `textModel`、`imageModel`、`videoModel`，并完成 Migration。
- [x] **M1.6-2**：扩展 AI Gateway 客户端，实现管理员从 `wf_settings` 读取网关连接参数并调用 `GET ${gatewayBaseUrl}/admin/models` 获取全部可用模型；挂载仅限 `admin` 访问的 `/api/workflow/admin/models` 与 `/api/workflow/admin/settings`（及对应 `workflowRouter` 过程）。
- [x] **M1.6-3**：在 Portal 管理后台侧边栏（[AdminLayout](file:///Users/rick/src/portal/apps/web/src/app/%5Blocale%5D/%28admin%29/layout.tsx)）与路由 `/admin/workflow` 新增 Workflow 管理页面；提供网关连接（Base URL、JWT Issuer、JWT Audience）与文本、图像、视频三个模型的配置与保存功能。
- [x] **M1.6-4**：改造生成与额度接口（[generate-handler.ts](file:///Users/rick/src/portal/workflow/src/server/generate-handler.ts)、[http-handlers.ts](file:///Users/rick/src/portal/workflow/src/server/http-handlers.ts)）与 `.env` 配置，移除 `WF_AI_GATEWAY_BASE_URL`、`WF_AI_GATEWAY_JWT_ISSUER`、`WF_AI_GATEWAY_JWT_AUDIENCE`、`WF_AI_GATEWAY_TEXT_MODEL` 环境变量指定，统一从 `wf_settings` 读取（未配置时给出清晰报错提示管理员前往 `/admin/workflow` 配置），并补充单元测试。

---

## Phase 2（P1）：多模态生图/生视频与体验增强

**阶段目标**：待 AI Gateway 开通对应模型后补齐图片/视频内容生成，并打通与 Portal 现有数据的弱耦合联动（预计 1 ~ 1.5 周）。

- [ ] **P1-1（AI 生图）**：对接 AI Gateway `/v1/images/generations`，生成宣发配图/视频封面后服务端自动转存至 R2。
- [ ] **P1-2（AI 视频生成）**：对接 AI Gateway 异步视频生成接口，实现状态轮询（或接入 Trigger.dev 长任务 Worker）并转存 R2。
- [ ] **P1-3（Portal 协同）**：在 `workflow-bridge.ts` 实现 `CatalogPort`，支持从 Portal `Project` / `Post` 一键导入产品介绍、截图与链接。
- [ ] **P1-4（打包与对比）**：支持浏览器端一键打包 `.zip` 宣发素材包（文案 Markdown + 媒体文件），支持历史生成版本 Diff 对比。

---

## Phase 3（P2）：自动发布升级、充值联动与独立剥离

**阶段目标**：按业务实际增长按需触发，不阻塞前期使用。

- [ ] **P2-1（Portal 充值对接）**：Portal 新增充值页面后，支付成功回调服务端调用网关 `POST /v1/admin/recharge` 为当前 `User.id` 充值额度。
- [ ] **P2-2（平台自动发布）**：按需为 X.com（`XPublisher` + 按量 Credits）或 YouTube（`YouTubePublisher` + 合规过审后）新增 `WfChannelConnection` 与 OAuth 2.0 绑定，将 `WfPublishTarget` 从 `manual_export` 升级为 `auto_api`。
- [ ] **P2-3（独立产品剥离）**：按 [03-architecture-design.md](file:///Users/rick/src/portal/documents/workflow/03-architecture-design.md#L338-L349) 三步演进路径，为 `workflow/` 套壳独立部署并拆分独立数据库 Schema。
