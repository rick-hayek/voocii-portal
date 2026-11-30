# Portal 独立博客文章仓库模板

这是一个可直接作为**独立 GitHub 仓库**使用的博客内容模板。将 Markdown 文章写好并 `git push` 到 `main` 分支后，GitHub Actions 会自动调用 Portal 的 REST API v1，将文章同步到 PostgreSQL 数据库，同时自动触发 MeiliSearch 搜索索引更新和 Next.js 页面缓存刷新。

---

## 目录结构

```text
.
├── .github/workflows/sync-posts.yml   # GitHub Actions 自动同步工作流
├── posts/                             # 存放 .md / .mdx 文章（支持按分类建子目录）
│   └── hello-world.md                 # 示例文章
├── archive/                           # （可选）历史文章纯存档目录，不会触发同步
├── assets/                            # 存放文章配图（或直接在文章同目录放置图片）
├── scripts/sync-posts.mjs             # 零依赖 Node.js 同步脚本
├── .env.example                       # 本地调试环境变量示例
└── README.md
```

---

## 快速上手（3 步完成配置）

### 1. 创建独立 GitHub 仓库并导入本模板

在 GitHub 上新建一个仓库（可以是 **Private 私有仓库**，如 `portal-posts`），然后将本目录内容复制进去并推送：

```bash
mkdir portal-posts && cd portal-posts
cp -R /path/to/portal/templates/posts-repo/. .
git init -b main
git add .
git commit -m "chore: init blog posts repo"
git remote add origin git@github.com:<your-username>/portal-posts.git
git push -u origin main
```

### 2. 在 Portal 服务端确认 `ADMIN_API_KEY`

确保你的 Portal 线上环境（如 Vercel Environment Variables）已设置 `ADMIN_API_KEY`，并且数据库中至少有一个 `role = 'admin'` 的用户。

### 3. 在 GitHub 文章仓库配置 Secrets

打开文章仓库的 **Settings -> Secrets and variables -> Actions**：

1. **Repository secrets**（必填）：
   - `PORTAL_URL`：Portal 站点地址，例如 `https://voocii.com`（末尾不要带 `/`）
   - `ADMIN_API_KEY`：与 Portal 服务端一致的 `ADMIN_API_KEY`
2. **Repository variables**（可选）：
   - `DELETE_MODE`：当文章从 Git 中被删除时的远程处理方式
     - `draft`（**默认值，推荐**）：自动将远程文章改为草稿，保留历史评论
     - `delete`：直接调用 `DELETE` 接口物理删除文章（会级联删除评论）
     - `ignore`：忽略 Git 删除操作，保持远程文章不变

---

## 文章 Frontmatter 规范

每篇文章建议在顶部使用 YAML Frontmatter（也支持不写 `title` 而自动读取正文第一个 `# 一级标题`）：

```yaml
---
title: 文章标题
slug: custom-url-slug          # 可选；省略时根据文件名自动生成（会自动去掉 YYYYMMDD- 日期前缀）
status: published              # published | draft（默认 published；也可写 draft: true）
category: tech                 # 可选；支持分类 ID、slug、中文名或英文名（如 "技术" / "Tech" / "tech"）
tags:                          # 可选；支持标签名或 slug，不存在的标签会自动创建
  - Next.js
  - Architecture
publishedAt: 2026-11-29        # 可选；支持 YYYY-MM-DD 或 ISO-8601 时间字符串
coverImage: ./cover.png        # 可选；支持公网 URL 或仓库内相对路径（会自动上传）
excerpt: 文章摘要...            # 可选；也兼容 description / summary 字段
keepHeading: false             # 可选；Portal 页面已渲染 title 为 <h1>，默认会剥离正文首行重复的 # 标题
---
```

---

## 本地调试与手动全量同步

脚本零第三方依赖（仅需 Node.js >= 20）：

```bash
cp .env.example .env
# 编辑 .env 填入 PORTAL_URL 和 ADMIN_API_KEY

# 1. Dry-run 演练全量扫描（不写入线上）
node scripts/sync-posts.mjs --all --dry-run

# 2. 同步单篇文章
node scripts/sync-posts.mjs --file posts/hello-world.md

# 3. 真实全量同步所有文章
node scripts/sync-posts.mjs --all
```

在 GitHub 仓库的 **Actions -> Sync Blog Posts to Portal -> Run workflow** 中，也可以随时手动勾选 `sync_all` 或 `dry_run` 触发一次同步。

---

## 历史文章归档与跳过同步

如果仓库中需要存放“线上已存在、暂时或永久不需要再自动上传”的历史文章，可以根据场景选择以下两种方式：

### 1. 仅跳过导入时的这一次推送（`[skip ci]`）

适合“历史文章想放进 `posts/` 统一管理、未来编辑时仍希望同步，但初次导入不要批量上传”的场景。

GitHub Actions 原生支持在 commit 信息中加入 `[skip ci]`（或 `[ci skip]`）跳过本次触发：

```bash
git add .
git commit -m "chore: import historical posts [skip ci]"
git push
```

- **注意事项**：
  - 导入历史文章请**单独提交并 push**，不要在同一次提交里夹带需要立即发布的新文章。
  - 后续正常 push 新文章时，增量 `git diff` 只会识别新改动，不会重复上传这批历史文章；但如果你以后修改了某篇历史文章，或手动运行 `sync_all` 全量同步，它们仍会被同步到线上。

### 2. 纯存档、永远不参与自动同步（`archive/` 目录）

适合“只作为 Git 备份存档、**绝对不要**被脚本扫描或覆盖线上数据库”的文章：

- 在仓库根目录新建 `archive/` 目录（与 `posts/` 同级），将历史文章放入其中即可。
- 由于工作流（`paths: "posts/**"`）和脚本（`POSTS_DIR=posts`）只监控并扫描 `posts/`，放在 `archive/` 下的文章无论 push 还是手动执行 `sync_all` 全量同步都不会被处理。
