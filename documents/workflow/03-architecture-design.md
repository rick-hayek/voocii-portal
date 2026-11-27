# 产品宣发工作流 Web App — 初步架构设计文档

> **文档状态**：Draft v0.3（战略调整：AI Gateway 内容生成为核心 + 人工辅助导出优先 + Vercel 合并部署）  
> **更新日期**：2026-11-25  
> **架构定位**：Modular Monolith（独立工作区目录 `workflow/` + `apps/web` 薄路由挂载） -> 支持平滑剥离为 Standalone Web App

---

## 1. 架构设计原则

1. **物理代码独立、部署形态合并**：工作流全部业务代码（UI 工作台、模版引擎、AI Gateway 客户端、媒体直传与导出逻辑）内聚于根目录独立目录 `workflow/`；`apps/web` 仅做极薄的路由挂载与登录态注入，随 Portal 单次构建部署至 Vercel。
2. **单向依赖红线**：`apps/web` 可以引入 `@portal/workflow`，但 **`workflow/` 严禁 `import` 任何 `apps/web` 内部文件**，确保随时可切断挂载并独立成站。
3. **端口-适配器解耦（Hexagonal Architecture）**：工作流核心通过 `AuthPort`、`StoragePort`、`AIGatewayPort`、`CatalogPort`、`QueuePort` 与 `PlatformPublisher`（未来可选自动发布）等抽象端口与外部系统交互。
4. **数据逻辑隔离**：工作流表采用独立前缀（`wf_`）或独立 PostgreSQL Schema（`workflow`），**禁止与 Portal 核心表建立数据库外键约束**，仅以字符串逻辑 ID 关联 `userId`。

---

## 2. 目录结构与集成策略

### 2.1 Workspace 与编译配置
1. **`pnpm-workspace.yaml` 扩展**：
   ```yaml
   packages:
     - "apps/*"
     - "packages/*"
     - "workflow"
   ```
2. **`apps/web/next.config.ts` 编译透传**：
   在 `transpilePackages` 中追加 `'@portal/workflow'`，随主站一次性打包上线 Vercel。

### 2.2 推荐目录树

```text
portal/
├── workflow/                         # 【新增】完全独立的工作流模块目录 (@portal/workflow)
│   ├── package.json                  # 仅依赖 @portal/shared, @portal/theme, @portal/db 等基建
│   ├── tsconfig.json
│   └── src/
│       ├── ui/                       # 工作流完整前端界面 (Client & Server Components)
│       │   ├── WorkflowShell.tsx     # 独立导航壳 (工作台 / 模版库 / 素材库 / 历史归档)
│       │   ├── CampaignsView.tsx     # 宣发项目列表与状态看板
│       │   ├── StudioWorkspace.tsx   # 核心工作台：素材输入 + 模版选择 + 流式生成 + 平台导出
│       │   ├── TemplatesView.tsx     # 预设模版管理（形式/场景/自定义模版）
│       │   ├── ExportPanel.tsx       # 人工辅助导出面板（一键复制 / 素材下载 / 手动发布归档）
│       │   └── WorkflowAdminView.tsx # 【新增】管理后台配置页（初期仅含文本/图像/视频三模型配置）
│       ├── server/                   # 服务端业务控制器与路由处理器
│       │   ├── router.ts             # 工作流专属 tRPC Router (Campaign / Template / Asset CRUD)
│       │   ├── generate-handler.ts   # AI 生成 SSE 流式接口与异步图片/视频生成调度
│       │   ├── upload-handlers.ts    # R2 Presigned / Multipart 签名与完成确认
│       │   └── ai-gateway.ts         # AI Gateway 客户端实现 (Chat / Vision / Image / Video)
│       ├── core/                     # 零框架耦合的领域核心层
│       │   ├── domain/               # 状态机、模版渲染器、平台字符与规格校验器
│       │   ├── templates/            # 内置预设模版定义（纯文字/图文/视频 × 首发/更新等）
│       │   ├── ports/                # AuthPort / StoragePort / AIGatewayPort / CatalogPort / QueuePort
│       │   └── publishers/           # 【P2 扩展预留】平台适配规范（当前提供 ManualExportAdapter）
│       │       ├── registry.ts
│       │       └── manual-export.ts  # 平台格式校验与导出包规范生成
│       └── jobs/                     # 【P1 扩展预留】异步长任务（如 AI 视频生成轮询与 R2 转存）
│
├── apps/web/                         # 现有 Portal 主站 (Vercel 单体部署入口)
│   └── src/
│       ├── app/
│       │   ├── [locale]/
│       │   │   ├── (admin)/admin/workflow/page.tsx # 【薄挂载层】admin 权限下渲染 WorkflowAdminView
│       │   │   └── workflow/         # 【薄挂载层】注入 Portal 登录态并渲染 @portal/workflow/ui
│       │   │       ├── layout.tsx    # 调用 auth() 校验登录与 role，未登录 redirect('/auth/signin')
│       │   │       ├── page.tsx      # 导出 CampaignsView
│       │   │       ├── [id]/page.tsx # 导出 StudioWorkspace
│       │   │       └── templates/page.tsx
│       │   └── api/workflow/         # 【薄挂载层】透传 Request 并注入 AuthPort
│       │       ├── admin/...         # admin 专属模型列表 (/v1/admin/models) 与三模型配置读写
│       │       ├── generate/route.ts # SSE 流式生成出口
│       │       └── upload/...        # R2 直传签发接口
│       └── adapters/workflow-bridge.ts # 实现 AuthPort & CatalogPort（只读导入 Project/Post）
│
├── packages/
│   ├── api/                          # 现有 tRPC Root Router 挂载 workflowRouter
│   ├── db/                           # 扩展独立 workflow schema / wf_* 表
│   ├── theme/                        # 共享视觉主题 CSS 变量
│   └── shared/                       # 共享基础类型与工具
└── documents/workflow/               # 需求、评估与架构文档目录
```

---

## 3. 系统总体架构图（AI 内容生成 + 人工辅助导出）

```mermaid
flowchart TB
    subgraph "用户浏览器"
        USER["已登录用户 (浏览器)"]
    end

    subgraph "Vercel 单一部署实例 (apps/web + @portal/workflow)"
        GUARD["apps/web 薄路由守卫\n(NextAuth v5 Session & Role 校验)"]
        WF_UI["workflow/src/ui\n(宣发工作台 / 模版选择 / 导出面板)"]
        WF_API["workflow/src/server\n(tRPC + SSE 生成流 + R2 签名)"]
        BRIDGE["workflow-bridge\n(AuthPort / CatalogPort)"]
    end

    subgraph "workflow/src/core (零框架耦合核心)"
        TPL_ENG["模版引擎\n(形式 × 场景 + 自定义 Prompt)"]
        AI_ADAPTER["AI Gateway 适配器\n(文本流 / 视觉理解 / 生图 / 视频)"]
        EXP_ENG["平台适配与导出器\n(X / YouTube / 小红书格式整理)"]
    end

    subgraph "外部 AI 与云存储基础设施"
        AI_GW["已上线 AI Gateway\n(统一大模型路由 API)"]
        R2[("Cloudflare R2\n(用户素材 & AI 生成图片/视频)")]
        DB_WF[("PostgreSQL\n(workflow schema / wf_* 表)")]
        ASYNC_Q["P1 可选异步任务\n(Trigger.dev: 长耗时 AI 视频转存)"]
    end

    USER -->|访问 /workflow| GUARD
    GUARD -->|鉴权放行| WF_UI
    WF_UI -->|1. 直传截图/视频分片| R2
    WF_UI -->|2. 发起生成请求 SSE| WF_API
    WF_UI -->|3. 一键复制 / 浏览器打包下载| EXP_ENG

    WF_API --> BRIDGE & TPL_ENG & EXP_ENG
    WF_API --> DB_WF
    TPL_ENG --> AI_ADAPTER
    AI_ADAPTER -->|HTTPS / SSE| AI_GW
    AI_ADAPTER -->|AI 生图/视频转存| R2
    WF_API -.->|P1 长耗时视频生成| ASYNC_Q
    ASYNC_Q -.->|轮询并转存| R2
```

---

## 4. 领域模型与数据库设计

### 4.1 隔离策略
工作流业务表全部归属独立 PostgreSQL Schema（`workflow`）或 `wf_*` 前缀，**不建立指向 Portal `User` 或 `Project` 的物理外键**（仅存逻辑 ID `userId`、`sourceProjectId`）。

### 4.2 核心实体关系图 (ER)

```mermaid
erDiagram
    WfTemplate ||--o{ WfCampaign : "used_by"
    WfCampaign ||--o{ WfMediaAsset : "inputs_and_outputs"
    WfCampaign ||--o{ WfGenerationRun : "executes"
    WfCampaign ||--o{ WfPublishTarget : "adapts_for"
    WfGenerationRun ||--o{ WfPublishTarget : "produces"

    WfTemplate {
        string id PK
        string userId "null表示系统内置模版"
        string name "模版名称"
        string formatType "text | text_image | text_video"
        string scenarioType "launch | release_update | feature | custom"
        string systemPrompt "Prompt 骨架"
        json inputSchema "所需输入字段定义"
        json outputSchema "结构化输出规范"
        boolean isSystem
    }

    WfCampaign {
        string id PK
        string userId "创建者逻辑ID (无外键)"
        string title "宣发项目标题"
        string templateId FK
        string productName "产品名称"
        text productContext "产品文档/介绍/更新日志"
        text customInstructions "自定义要求与风格偏好"
        string sourceProjectId "可选关联Portal项目ID"
        string status "draft | generating | ready | archived"
        datetime createdAt
        datetime updatedAt
    }

    WfMediaAsset {
        string id PK
        string userId
        string campaignId FK
        string origin "user_upload | ai_generated"
        string assetRole "screenshot | photo | demo_video | ai_image | ai_video | thumbnail"
        string r2Key
        string publicUrl
        string mimeType
        bigint fileSize
        int durationSec
        int width
        int height
        string aiPrompt "若为AI生成，记录提示词"
    }

    WfGenerationRun {
        string id PK
        string userId
        string campaignId FK
        string parentRunId "可选，指向被微调的上一版 Run ID"
        string mode "fresh | refine"
        string targetPlatform "可选，null表示全平台，指定平台表示局部微调"
        string instruction "本次微调或自定义指令"
        string taskType "copywriting | image_gen | video_gen"
        string modelId "AI Gateway 模型标识"
        string externalTaskId "异步生图/生视频任务ID"
        string status "running | succeeded | failed"
        json inputSnapshot "本次生成上下文快照"
        json rawOutput "完整结构化输出(支持版本回退)"
        int promptTokens
        int completionTokens
        string errorMessage
        datetime createdAt
    }

    WfPublishTarget {
        string id PK
        string campaignId FK
        string generationRunId FK
        string platform "x | youtube | xiaohongshu | linkedin | markdown"
        json adaptedContent "结构化平台适配内容(标题/正文/Thread/Tags等)"
        string deliveryMode "manual_export | auto_api"
        string status "draft | ready_to_export | exported | published_manual | published_auto"
        string externalPostUrl "手动归档或自动回填的外链"
        datetime publishedAt
    }
```

> **P2 演进预留**：当未来需要为 X.com 或 YouTube 开启 API 自动直发时，只需追加 `WfChannelConnection`（OAuth 凭证表）与 `WfPublishJob` 即可，上述 `WfPublishTarget` 的 `deliveryMode` 与 `status` 字段天然兼容平滑升级。

---

## 5. 核心业务链路设计

### 5.1 AI 宣发内容生成与人工导出时序图

```mermaid
sequenceDiagram
    autonumber
    actor User as 已登录用户
    participant Web as apps/web (薄路由 & Auth)
    participant WF as workflow/ (工作台与 AI 服务)
    participant R2 as Cloudflare R2
    participant GW as 已上线 AI Gateway
    participant DB as PostgreSQL (wf_*)

    Note over User,Web: 阶段一：访问鉴权与额度/素材准备
    User->>Web: 访问 /workflow/[id]
    Web->>Web: auth() 校验 NextAuth 登录态
    WF->>WF: 使用 WF_AI_GATEWAY_JWT_SECRET 签发短效 JWT (sub=user.id, role映射)
    WF->>GW: GET /v1/user/quota (Authorization: Bearer JWT)
    GW-->>WF: 返回当前用户剩余 Token 额度
    User->>WF: 选择上传产品截图 / 实录视频
    WF-->>User: 返回 R2 Presigned / Multipart URL
    User->>R2: 浏览器直传截图与大视频 (绕过 Vercel 4.5MB 限制)
    User->>WF: 确认素材入库 (写入 WfMediaAsset)

    Note over User,DB: 阶段二：模版驱动 AI 生成 (P0 SSE 流式)
    User->>WF: 选定模版(形式×场景) + 目标平台 + 自定义要求，点击生成
    WF->>DB: 创建 WfGenerationRun (status=running)
    WF->>WF: 组装模版 Prompt + 产品文档 + 截图参数，并签发 5min 短效 JWT
    WF->>GW: POST /v1/chat/completions (Bearer JWT, model=qwen4-max, stream=true)
    loop 实时流式推送
        GW-->>WF: Token Stream
        WF-->>User: SSE 实时渲染主文案与各平台结构化草稿
    end
    WF->>DB: 更新 WfGenerationRun (succeeded) & WfPublishTarget (ready_to_export)

    Note over User,DB: 阶段三：人工辅助导出与归档
    User->>WF: 微调内容并点击“一键复制文案 / 下载素材”
    User->>User: 前往 X / YouTube 手动发布
    User->>WF: 标记“已手动发布”并填入发布链接
    WF->>DB: 更新 WfPublishTarget (status=published_manual, externalPostUrl)
```

### 5.2 AI Gateway 自签名 JWT 与额度适配器规范 (`workflow/src/core/ports/ai-gateway.ts`)

1. **服务端自签名 JWT 规则（基于 `jose` HS256）**：
   - Portal 登录态 Cookie 为 NextAuth v5 加密 JWE，不直接透传给网关；由工作流服务端读取 `session.user` 后使用独立密钥 `WF_AI_GATEWAY_JWT_SECRET` 现场签发 **短效 JWT（建议 `exp: 5m`）**；
   - Payload 规范：`sub = session.user.id`；`WF_AI_GATEWAY_JWT_ISSUER` 与 `WF_AI_GATEWAY_JWT_AUDIENCE` 为可选项，仅在环境变量非空时写入 `iss` / `aud`；
   - 角色映射：`admin -> "admin"`、`editor -> "vip"`、`viewer -> "user"`。
   - 路径拼接规范：由于 `WF_AI_GATEWAY_BASE_URL` 可配置为包含 `/v1`（如 `https://ai.voocii.com/v1`），客户端拼接路径时统一去除末尾斜杠后再拼 `/chat/completions`、`/user/quota`。
2. **端口抽象定义（`AIGatewayPort` + `QuotaPort`）**：

```typescript
export interface QuotaStatus {
  available: boolean;
  remainingTokens?: number;
  usedTokens?: number;
  message?: string;
}

export interface QuotaPort {
  /** 调用网关 GET /v1/user/quota 查询用户余额；兼容未来 Portal 充值系统 */
  checkQuota(user: { id: string; role: string }): Promise<QuotaStatus>;
}

export interface AIGatewayPort {
  /** 流式文本生成（P0 核心：POST /v1/chat/completions，默认 model = qwen4-max） */
  streamTextGeneration(input: {
    user: { id: string; role: string }; // 服务端据此签发短效 JWT (sub + 映射后的 role)
    model?: string; // 默认 'qwen4-max'
    mode: 'fresh' | 'refine'; // 全新生成 vs 基于当前最新稿快照微调
    systemPrompt: string;
    userPrompt: string; // 产品基础资料与模版要求
    currentDraft?: string; // mode='refine' 时传入当前编辑器最新内容（含用户手工修改）
    refinementInstruction?: string; // mode='refine' 时的修改指令
    imageUrls?: string[]; // 若网关 qwen4-max 开启视觉能力，传入产品截图
    responseSchema?: Record<string, unknown>;
  }): AsyncIterable<{ delta: string; usage?: { promptTokens: number; completionTokens: number } }>;

  /** 宣发配图 / 封面图生成（P1：待网关开通生图模型后启用） */
  generateImage?(input: {
    userId: string;
    model?: string;
    prompt: string;
    aspectRatio?: '16:9' | '1:1' | '9:16';
    referenceImageUrl?: string;
  }): Promise<{ imageBuffer: Buffer; mimeType: string }>;

  /** 异步视频生成提交与状态查询（P1：待网关开通视频模型后启用） */
  submitVideoGeneration?(input: {
    userId: string;
    model?: string;
    prompt: string;
    referenceImageUrl?: string;
    durationSec?: number;
  }): Promise<{ externalTaskId: string }>;

  pollVideoGeneration?(externalTaskId: string): Promise<{
    status: 'pending' | 'processing' | 'succeeded' | 'failed';
    videoUrl?: string;
    error?: string;
  }>;
}
```

### 5.3 AI 迭代微调上下文策略（Snapshot-based Refinement）

工作台**不累计无限增长的多轮对话历史**，而是通过双模式与固定长度快照保持高质量与低 Token 成本：
- **全新重新生成 (`mode = "fresh"`)**：丢弃历史生成稿，仅构造 `[system(模版规则), user(产品资料 + 截图)]`，追求全新表达。
- **基于当前稿微调 (`mode = "refine"`)**：构造恒定 4 段式 `messages[]`（无论修改多少次，上下文大小保持恒定）：
  1. `system`：模版格式、平台约束与事实严谨性要求；
  2. `user`：原始产品文档与截图上下文（保证修改不偏离产品真实功能）；
  3. `assistant`：工作台当前最新成稿快照（优先读取用户手工编辑后的版本，可选仅传单个 `targetPlatform`）；
  4. `user`：本次修改指令（如“精简至 180 字以内，开头更有悬念”）。
- 每次产出均写入 `WfGenerationRun` 并通过 `parentRunId` 关联上一版本，支持前端随时切换对比历史版本。

### 5.4 Vercel Serverless 流式生成稳定性设计 (`apps/web/src/app/api/workflow/generate/route.ts`)

为防止大模型思考时间较长或输出篇幅较大时触发 Vercel Serverless 超时或中间链路断连，P0 生成接口遵循以下规范：
1. **运行时与超时上限**：显式声明 `export const runtime = 'nodejs'`（避免 Edge Runtime 25 秒首字硬限制）与 `export const maxDuration = 300`（需在 Vercel 控制台确认项目已开启 **Fluid Compute**，Hobby 版最高 300s，Pro 版最高 800s）。
2. **立即建连 + SSE 心跳保活**：API 校验完登录态与额度后，**不等上游吐出第一个 Token**，立即返回 `200 text/event-stream` 并推送 `event: status`（`{"stage":"thinking"}`）；等待首字及传输间隙每 10 秒发送 SSE 注释心跳 `: ping\n\n`，防止代理或浏览器超时断开。
3. **级联中止与部分失败保护**：将 `request.signal` 透传至请求 AI Gateway 的 `fetch` 调用，用户关闭页面时立即中止上游推理以节省 Token；流异常中断时将 `WfGenerationRun` 标记为 `failed` 并记录错误信息。
4. **极端情况兜底方案**：若部署环境无法开启 Fluid Compute（受限于 10s/60s 上限），可切换为“Vercel 仅签发 5 分钟短效 JWT → 浏览器直连 Cloudflare Workers AI Gateway SSE → 生成完成后回传结果入库 Supabase”。

---

## 6. 独立剥离与演进方案 (Detachment Strategy)

1. **当前阶段（独立目录 + 随 Portal 合并部署）**：
   - 所有业务内聚于 `workflow/`，`apps/web` 仅保留 `/workflow` 与 `/api/workflow/*` 薄挂载。
   - 共用 Vercel 部署、NextAuth Session 与同一 PostgreSQL 实例（`workflow` schema）。
2. **阶段 2（独立部署，同仓多应用）**：
   - 为 `workflow/` 套上独立的 `Next.js` 启动入口，在 Vercel 新建独立项目绑定子域名 `workflow.yourdomain.com`，并迁移 `workflow` schema 至独立数据库 `WF_DATABASE_URL`。
3. **阶段 3（独立仓库与独立用户体系）**：
   - 将 `workflow/` 迁出为独立 Git 仓库，替换 `AuthPort`（切换为独立 Auth / OAuth 登录）并移除原 Portal 内的薄挂载路由，完成彻底独立。

---

## 7. 环境变量清单（Vercel 配置规划）

在 Portal 现有的 Vercel 项目环境变量中追加以下配置：

```bash
# 权限准入控制（默认对所有已登录用户开放）
WF_ALLOWED_ROLES="admin,editor,viewer"

# 已上线 AI Gateway 配置（服务端签名密钥，严禁复用 AUTH_SECRET）
WF_AI_GATEWAY_JWT_SECRET="your-shared-secret-at-least-32-chars"
```

> 注 1：**AI Gateway Base URL、JWT Issuer、JWT Audience 以及文本 / 图像 / 视频三个模型均不再通过环境变量指定**，统一由管理员在后台 `/admin/workflow` 配置并持久化至数据库 `wf_settings` 表。  
> 注 2：R2 存储直接复用现有 `R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`、`R2_BUCKET_NAME`、`R2_PUBLIC_URL`（仅需确认 R2 Bucket 已配置允许当前 Portal 域名的 **CORS `PUT` 规则** 以支持浏览器直传）。
