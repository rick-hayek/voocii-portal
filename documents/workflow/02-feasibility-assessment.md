# 产品宣发工作流 Web App — 可行性与技术难度评估报告

> **评估基准**：基于 `voocii-portal` 当前仓库架构（Next.js 16 + Turborepo + PostgreSQL/Prisma + NextAuth v5 + Cloudflare R2）、**Vercel 合并部署** 及 **已上线 AI Gateway** 条件  
> **更新日期**：2026-11-25

---

## 1. 总体评估结论

策略调整为“**AI 内容生成为核心 + 人工辅助导出优先**”后，项目的风险结构发生根本性改善：

| 评估维度 | 调整前（强依赖平台 API 直发） | 调整后（AI 生成 + 人工导出） | 关键说明 |
| :--- | :---: | :---: | :--- |
| **整体技术可行性** | 高（但受外部政策制约） | **极高** | 摆脱了 X 计费门槛与 YouTube 漫长审核阻塞，全部关键链路（NextAuth、R2、AI Gateway、PostgreSQL）均为自有可控基础设施。 |
| **P0 总体开发难度** | 中高（3.5 / 5） | **中低（2.0 / 5）** | 主要工程集中在工作台 UI、Prompt/模版引擎、AI Gateway 对接与 R2 直传，无重型第三方平台兼容性坑。 |
| **P0 开发周期估算** | 2 ~ 3 周 + 平台审核等待 | **1 ~ 1.5 周即可上线可用** | 上线速度提升一倍，可快速验证宣发内容生成效果并持续迭代模版与多模态能力。 |
| **独立可剥离性** | 高 | **高** | `workflow/` 独立目录 + `apps/web` 薄挂载，随时可套壳独立部署。 |

---

## 2. 现有资产复用与环境约束评估

| 现有组件 | 现状核查 | 复用与改造方案 |
| :--- | :--- | :--- |
| **AI Gateway（外部已上线）** | 部署于 Cloudflare Workers，兼容 **OpenAI API 格式**（`/v1/chat/completions`），支持 `JWT_SECRET`（HS256）校验与 `/v1/user/quota` 额度查询；当前已开通 **`qwen4-max`** 模型。 | **即插即用（BFF 代签模式）**：Portal 服务端校验 NextAuth Session 后，使用独立的 `WF_AI_GATEWAY_JWT_SECRET` 通过 `jose` 签发短效 JWT（`sub: user.id`，`role` 映射为 `user/vip/admin`），代理请求 `/v1/chat/completions`（`model: "qwen4-max"`）并透传 SSE。 |
| **Monorepo 与 Vercel** | `pnpm-workspace.yaml` + `apps/web/next.config.ts`。 | **合并部署**：根目录新增 `workflow/` 加入 workspace 与 `transpilePackages`，通过 `apps/web` 薄路由挂载 `/workflow`，随 Portal 一次构建上线 Vercel。 |
| **认证鉴权 (NextAuth v5)** | `apps/web/src/auth.ts` 使用 JWE 加密 Cookie，与网关所需的标准 `HS256` JWS 不同。 | **服务端二次签发桥接**：NextAuth 负责用户登录（GitHub/邮箱），服务端再用 `WF_AI_GATEWAY_JWT_SECRET` 为当前登录用户签发网关 JWT；**严禁复用 `AUTH_SECRET`**，天然衔接未来 Portal 充值（`POST /v1/admin/recharge`）。 |
| **对象存储 (Cloudflare R2)** | `packages/api/src/utils/r2.ts` 使用 `@aws-sdk/client-s3`。 | **改为前端直传**：绕过 Vercel **4.5MB 请求体硬上限**，用户上传的产品截图/大视频由浏览器直传 R2；AI 生成的图片/视频也由服务端转存至 R2 长期保存。 |
| **数据库 (PostgreSQL)** | `packages/db/prisma/schema.prisma`。 | **Schema 隔离**：在独立 `workflow` schema（或 `wf_*` 表）存储模版、宣发项目、素材索引与每次 AI 生成版本，不侵入 Portal 原有表。 |

---

## 3. 分维度技术难点与风险评估

### 3.1 AI Gateway 对接与多模态生成编排（难度：★★☆☆☆ | 风险：低）

- **文本生成与 `qwen4-max` 对接（P0，难度极低）**：
  - AI Gateway 已兼容 OpenAI API 标准，核心路径为 **`/v1/chat/completions`**（`stream: true`），额度查询路径为 **`/v1/user/quota`**；服务端使用 `jose` 签发短效 `HS256` JWT 后以 `Authorization: Bearer <JWT>` 调用网关并透传 SSE 流给前端，指定默认模型为 `qwen4-max`。
  - **角色映射与模型权限校验**：Portal `User.role` 为 `admin | editor | viewer`，而网关校验 `user | vip | admin`；签发 JWT 时需映射为 `admin -> admin`、`editor -> vip`、`viewer -> user`，同时需在网关侧确认 `user` 角色已授予访问 `qwen4-max` 权限（避免触发 `403 model_not_allowed`）。
  - 若 `qwen4-max` 在网关侧开启多模态 `image_url` 支持，可直接携带用户上传的产品截图公网 URL 辅助识图；即使暂走纯文本输入，用户上传的截图/演示视频仍可通过 R2 直传进入宣发工作台预览与导出。
  - **额度查询与未来充值衔接**：首次携带有效 `sub` 请求网关时，网关会自动为该用户初始化 100,000 免费 Token 额度；工作台通过 `/v1/user/quota` 展示余额，遇 `402 insufficient_quota` 友好提示；未来 Portal 上线充值后，服务端直接调用网关 `POST /v1/admin/recharge` 即可为 `User.id` 充值。
  - **Vercel 适配性与长思考保活**：在 Vercel **Fluid Compute** 下，Node.js Runtime 默认/最高支持 `maxDuration = 300` 秒（Pro 版最高 800 秒），足以覆盖 15~60 秒的文案/脚本生成。工程实现需强制声明 `runtime = 'nodejs'` + `maxDuration = 300`，收到请求后**立即返回 SSE 响应头并每 10 秒发送保活心跳**（防止模型深度思考首字延迟高导致断连），同时透传 `req.signal` 在用户离开时及时中止上游请求。若历史 Vercel 项目未开启 Fluid Compute（受限于旧 10s/60s 上限），可启用控制台开关或降级为“服务端仅签发 5 分钟 JWT、前端直连 AI Gateway + 回调落库”。
- **AI 图片生成 / 宣发卡片（P1，待网关开通生图模型）**：
  - 待 AI Gateway 后续开通生图模型后，调用 `/v1/images/generations` 等接口（通常耗时 5~20 秒），返回结果后服务端需**立刻拉取图片二进制或解码 Base64 并上传至 Cloudflare R2**（避免第三方模型返回临时链接过期失效）。
- **AI 视频生成（P1，待网关开通视频模型）**：
  - 视频生成模型通常耗时 **1 ~ 5 分钟**，属于典型的**异步长任务**（提交任务拿 `taskId` → 轮询状态 → 下载转存 R2）。
  - **注意 Vercel 超时限制**：不能在 Vercel 同步等待视频生成完成。P1 上线 AI 视频生成时，推荐以下两种轻量方案二选一：
    1. **前端/接口状态机驱动异步轮询（零额外基建）**：提交接口仅向 AI Gateway 发起生成拿到 `externalTaskId` 立即落库返回（耗时 < 1 秒）；前端轮询 `/api/workflow/generations/[id]`，后端每次单次查询 AI Gateway 状态，检测到 `succeeded` 时触发转存 R2（若生成视频过大，可配合流式上传或 Trigger.dev）。
    2. **Trigger.dev 后台任务（推荐用于大视频转存）**：若 AI 生成的视频体积较大或需要多步串联，交给 Trigger.dev 后台执行轮询与 R2 转存，彻底不受 Vercel 函数时长限制。

### 3.2 模版引擎与结构化输出质量（难度：★★☆☆☆ | 风险：低）

- **挑战**：用户同时勾选多个平台（如 X.com + YouTube + 小红书）时，如果让模型一次性输出一大段纯文本，前端难以拆解实现“一键分别复制标题、描述、Tags”以及“单平台微调”。
- **解法**：
  - 在 `workflow/src/core` 中设计 **Template + Structured Output（JSON Schema / 分段标记）**：
    - 预设模版定义输入槽位（产品名、核心亮点、目标受众、参考截图）与输出结构（如 YouTube 需要 `titles[]`、`description`、`tags[]`、`script`；X 需要 `posts[]`、`hashtags[]`）；
    - 在保证 SSE 流式体验的同时，支持多平台分 Tab 并行或结构化解析输出，确保每个字段都能**独立编辑与一键复制**。

### 3.3 媒体直传与人工辅助导出（难度：★☆☆☆☆ | 风险：极低）

- **R2 直传**：单图/小文件采用 Presigned `PUT` URL；产品大视频采用 R2 S3 `Multipart Upload` 分片直传，100% 绕过 Vercel 4.5MB 限制。
- **人工辅助导出**：
  - 文案直接调用浏览器 Clipboard API 一键复制；
  - 媒体提供直接下载链接（设置 `Content-Disposition: attachment`）；
  - P1 的 `.zip` 打包可在浏览器端借助轻量库（如 `jszip` / `fflate`）拉取 R2 文件流式打包下载，**不占用 Vercel 服务端内存与带宽**！

### 3.4 未来升级自动发布的演进风险（难度：★★☆☆☆ | 风险：可控）

- 虽然首期采用人工导出，但需求中保留了“后续可能接入社交平台自动发布”。
- **避坑要点**：在当前数据模型中将“平台适配内容 + 导出状态”封装在 `WfPublishTarget` 中，并保留 `PlatformPublisher` 接口规范。未来若想对 X.com（按量付费 Credits 模式）或 YouTube（审核通过后）开启自动直发，只需新增对应 Publisher 实现与 OAuth 绑定模块即可，前期沉淀的模版、素材与宣发项目无需重构。

---

## 4. 实施计划与进度追踪

分阶段里程碑拆解、任务清单及执行进度追踪已剥离至独立文档：
- 👉 **[implementation-plan.md](file:///Users/rick/src/portal/documents/workflow/04-implementation-plan.md)**（涵盖 Phase 0 环境准备、Phase 1 P0 MVP 约 1~1.5 周交付清单、Phase 2 多模态扩展与 Phase 3 演进任务）

---

## 5. 已确认开发基线（Ready for Implementation）

当前需求、架构与外部条件均已明确，可随时进入 Phase 1 编码实施：
1. **目录与部署**：根目录 `workflow/` 独立目录 + `apps/web` 薄路由挂载，随 Portal 合并部署于 Vercel。
2. **权限与额度**：对所有登录用户开放；依托 AI Gateway 额度查询能力，并在工作流侧记录每次生成 Token 消耗，兼容后续 Portal 充值系统。
3. **模型与协议**：对接兼容 OpenAI API 格式的已上线 AI Gateway，模型通过 `WF_AI_GATEWAY_TEXT_MODEL` 配置（开发环境为 `qwen3.8-max-0902`，所有角色可用），P0 跑通文字/脚本/多平台适配与人工导出闭环；生图与生视频模型随网关开通节奏在 P1 增量启用。

> **本地 `.env` 已配置好**：`WF_AI_GATEWAY_BASE_URL`、`WF_AI_GATEWAY_JWT_SECRET`（`WF_AI_GATEWAY_JWT_ISSUER` / `WF_AI_GATEWAY_JWT_AUDIENCE` 留空时代码自动省略对应 Claim），数据库沿用现有 Supabase PostgreSQL。
