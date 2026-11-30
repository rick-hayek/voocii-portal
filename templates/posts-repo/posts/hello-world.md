---
title: 使用独立 Git 仓库自动发布博客文章
slug: auto-publish-posts-from-github
status: published
category: tech
tags:
  - GitHub Actions
  - Portal
  - Automation
publishedAt: 2026-11-29
excerpt: 通过独立 Markdown 仓库配合 GitHub Actions，实现 git push 后自动同步文章与图片到 Portal 数据库。
---

这篇文章演示了如何在独立文章仓库中编写带 Frontmatter 的 Markdown 文章。

## 特性概览

- **增量同步**：根据 `git diff` 仅同步本次新增、修改或删除的文章。
- **图片自动托管**：正文或 `coverImage` 中引用的本地相对路径图片会自动上传到 `/api/v1/upload`。
- **安全删除**：从 Git 移除文章时，默认只将其远程状态改为 `draft`，避免误删历史评论。

![OIDC 核心关系图](oidc-core.svg)