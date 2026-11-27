# 产品宣发工作流 Web App — 规划文档索引

本目录包含在 `voocii-portal` 项目中新增**AI 驱动的产品宣发内容生成与分发工作流 Web App** 的完整前期规划文档。

> **已确认战略与技术路线（2026-11-25 修订）**：
> - **核心定位**：**AI 产品宣发内容生成工作台**——用户输入产品文档、介绍、截图、照片或演示视频，选择预设模版（纯文字 / 图文 / 视频，产品首发 / 版本更新等）或自定义需求，调用**已上线的 AI Gateway**（兼容 OpenAI API，当前默认接入 `qwen4-max`）生成高质量、多平台适配的宣发内容与脚本。
> - **用户与额度体系**：**对所有登录用户开放**，对接 AI Gateway 额度查询与 Token 耗量记录，并为后续 Portal 增加在线充值功能预留 `QuotaPort` 扩展位。
> - **发布策略（次级需求）**：首期采用**人工辅助导出模式**（一键复制各平台适配文案、下载/打包宣发素材包、手动标记发布外链归档），彻底绕开社交平台 API 审核、配额与付费壁垒；架构上保留 `PlatformPublisher` 扩展位，后续按需升级自动 API 发布。
> - **部署与挂载形态**：独立工作区目录 `workflow/`（`@portal/workflow`）+ `apps/web` 薄路由挂载（`/workflow`、`/api/workflow/*`），随 Portal **合并部署于 Vercel**，保留零痛剥离为独立 Web App 的架构边界。

## 文档清单

1. **[01-requirements.md](file:///Users/rick/src/portal/documents/workflow/01-requirements.md) — 产品需求文档 (PRD)**
   - 明确 AI 内容生成核心流程、登录权限控制、输入素材管理、双维度预设模版体系（形式 × 场景）、AI Gateway 多模态生成能力，以及次级的平台适配与人工辅助导出需求。
2. **[02-feasibility-assessment.md](file:///Users/rick/src/portal/documents/workflow/02-feasibility-assessment.md) — 可行性与技术难度评估报告**
   - 评估新战略下的技术可行性与实施周期（去除平台 API 强耦合后，**P0 MVP 预计仅需 1 ~ 1.5 周**）。
   - 重点分析 AI Gateway 接入（流式文案、多模态识图、异步图像/视频生成）、Vercel 4.5MB 直传绕过方案、人工辅助导出机制以及未来平滑剥离成本。
3. **[03-architecture-design.md](file:///Users/rick/src/portal/documents/workflow/03-architecture-design.md) — 初步架构设计文档**
   - 给出 `workflow/` 独立目录 + `apps/web` 薄挂载层结构、**AI Gateway 适配器（`AIGatewayPort` / 自签名 JWT）**、模版引擎、快照式微调上下文策略、独立数据库 ER 模型，以及三步独立剥离演进路径。
4. **[implementation-plan.md](file:///Users/rick/src/portal/documents/workflow/04-implementation-plan.md) — 实施计划与进度追踪**
   - 拆解 Phase 0 ~ Phase 3 里程碑与可勾选的任务清单（Checklist），用于后续开发执行阶段实时跟踪各阶段目标与完成度。
