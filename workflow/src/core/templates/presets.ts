export type WorkflowFormatType = 'text' | 'text_image' | 'text_video';
export type WorkflowScenarioType = 'launch' | 'release_update' | 'feature' | 'custom';

export interface SystemWorkflowTemplateDefinition {
  slug: string;
  name: string;
  description: string;
  formatType: WorkflowFormatType;
  scenarioType: Exclude<WorkflowScenarioType, 'custom'>;
  systemPrompt: string;
  inputSchema: {
    requiresMedia: boolean;
    mediaHint: string;
    recommendedFields: string[];
  };
  outputSchema: {
    platforms: string[];
    sections: string[];
  };
  sortOrder: number;
}

export const SYSTEM_WORKFLOW_TEMPLATES: readonly SystemWorkflowTemplateDefinition[] = [
  {
    slug: 'text-launch',
    name: '纯文字 · 产品首发公告',
    description: '面向新品首发的纯文本宣发组合，突出核心痛点、产品价值与明确行动号召（CTA）。',
    formatType: 'text',
    scenarioType: 'launch',
    systemPrompt:
      '你是一名资深产品宣发总监。请严格基于提供的产品事实撰写产品首发宣发内容：开篇直击目标用户痛点，清晰阐述核心解决方案与差异化优势，并以克制有力的 CTA 收尾。严禁虚构未提及的功能、性能指标或客户背书。',
    inputSchema: {
      requiresMedia: false,
      mediaHint: '纯文字模式无需媒体文件，建议提供完整产品介绍与官网/试用链接。',
      recommendedFields: ['productName', 'productContext', 'customInstructions'],
    },
    outputSchema: {
      platforms: ['x', 'linkedin', 'markdown'],
      sections: ['mainCopy', 'xPost', 'xThread', 'linkedinPost', 'hashtags'],
    },
    sortOrder: 10,
  },
  {
    slug: 'text-release_update',
    name: '纯文字 · 版本更新日志',
    description:
      '将版本更新条目提炼为结构化 Release Notes 与社交平台升级播报，兼顾开发者与终端用户。',
    formatType: 'text',
    scenarioType: 'release_update',
    systemPrompt:
      '你是一名技术产品运营专家。请基于提供的版本更新日志生成发布公告：按「核心新特性 / 体验优化 / 升级建议」结构提炼亮点，突出本次迭代为用户带来的实际收益，同时适配短帖与长文发布格式。',
    inputSchema: {
      requiresMedia: false,
      mediaHint: '建议粘贴本次版本的 Changelog、版本号与关键改进点。',
      recommendedFields: ['productName', 'productContext'],
    },
    outputSchema: {
      platforms: ['x', 'linkedin', 'markdown'],
      sections: ['releaseSummary', 'xThread', 'changelogMarkdown', 'hashtags'],
    },
    sortOrder: 20,
  },
  {
    slug: 'text-feature',
    name: '纯文字 · 单点功能亮点',
    description: '聚焦单一核心能力或工作流场景，用极客简洁风格讲清「为什么好用」与使用方式。',
    formatType: 'text',
    scenarioType: 'feature',
    systemPrompt:
      '你是一名擅长技术叙事的产品专家。请围绕单一核心功能撰写高信息密度文案：采用「典型痛点场景 → 功能实现方式 → 可验证结果」三段式，避免空洞形容词与夸张营销话术。',
    inputSchema: {
      requiresMedia: false,
      mediaHint: '建议重点描述该功能的输入、输出及适用场景。',
      recommendedFields: ['productName', 'productContext'],
    },
    outputSchema: {
      platforms: ['x', 'linkedin', 'markdown'],
      sections: ['hook', 'xPost', 'deepDiveMarkdown', 'hashtags'],
    },
    sortOrder: 30,
  },
  {
    slug: 'text_image-launch',
    name: '图文 · 产品首发种草',
    description: '结合产品截图/海报撰写图文首发文案，并同步产出配图视觉说明与封面文案建议。',
    formatType: 'text_image',
    scenarioType: 'launch',
    systemPrompt:
      '你是一名多模态数字内容策划。请结合产品资料与上传的产品截图/视觉素材，为产品首发撰写图文宣发方案：正文与画面形成互补，并给出每张配图的展示重点、构图建议与封面主标题。',
    inputSchema: {
      requiresMedia: true,
      mediaHint: '建议上传 1~4 张产品界面截图或宣传图（PNG/JPG/WebP）。',
      recommendedFields: ['productName', 'productContext', 'assets'],
    },
    outputSchema: {
      platforms: ['x', 'xiaohongshu', 'linkedin', 'markdown'],
      sections: ['mainCopy', 'xPost', 'xiaohongshuNote', 'imagePrompts', 'coverHeadline'],
    },
    sortOrder: 40,
  },
  {
    slug: 'text_image-release_update',
    name: '图文 · 版本新界面对比',
    description: '依托版本更新截图呈现功能前后变化，适用于 X 图文贴、小红书与更新博客配文。',
    formatType: 'text_image',
    scenarioType: 'release_update',
    systemPrompt:
      '你是一名产品视觉运营编辑。请结合新版界面截图与更新说明，突出视觉与交互层面的升级亮点，生成适配社交图文平台的分段文案与配图标注建议，帮助用户一眼看懂新版变化。',
    inputSchema: {
      requiresMedia: true,
      mediaHint: '建议上传新版核心界面截图或功能对比图。',
      recommendedFields: ['productName', 'productContext', 'assets'],
    },
    outputSchema: {
      platforms: ['x', 'xiaohongshu', 'markdown'],
      sections: ['mainCopy', 'xPost', 'xiaohongshuNote', 'imageCallouts'],
    },
    sortOrder: 50,
  },
  {
    slug: 'text_image-feature',
    name: '图文 · 功能截图深度解读',
    description: '围绕产品截图逐层拆解操作路径与细节设计，适合功能教程卡片与社交种草贴。',
    formatType: 'text_image',
    scenarioType: 'feature',
    systemPrompt:
      '你是一名资深产品体验设计师兼内容创作者。请基于产品截图与功能说明，拆解界面上的关键设计细节与使用步骤，输出既可直接发布社交图文、又适合作为配图卡片文案的结构化内容。',
    inputSchema: {
      requiresMedia: true,
      mediaHint: '建议上传展示该功能操作过程的清晰截图。',
      recommendedFields: ['productName', 'productContext', 'assets'],
    },
    outputSchema: {
      platforms: ['x', 'xiaohongshu', 'linkedin', 'markdown'],
      sections: ['mainCopy', 'xThread', 'xiaohongshuNote', 'imagePrompts'],
    },
    sortOrder: 60,
  },
  {
    slug: 'text_video-launch',
    name: '视频配文 · 产品首发演示',
    description:
      '生成 YouTube 宣发全套元数据（多备选标题/时间戳描述/Tags）+ 首发演示视频口播分镜脚本。',
    formatType: 'text_video',
    scenarioType: 'launch',
    systemPrompt:
      '你是一名科技产品视频导演与 YouTube 增长顾问。请基于产品资料与演示视频信息，输出：1) 3 个高点击率且不夸大的视频标题（≤ 100 字符）；2) 含章节时间戳占位符与链接区的 YouTube 描述；3) 推荐 Tags；4) 含画面、旁白与节奏的短视频分镜脚本；5) 配套 X 推文。',
    inputSchema: {
      requiresMedia: true,
      mediaHint: '建议上传产品首发演示视频（MP4/MOV）及可选视频封面图。',
      recommendedFields: ['productName', 'productContext', 'assets'],
    },
    outputSchema: {
      platforms: ['youtube', 'x', 'markdown'],
      sections: ['youtubeTitles', 'youtubeDescription', 'youtubeTags', 'videoScript', 'xPost'],
    },
    sortOrder: 70,
  },
  {
    slug: 'text_video-release_update',
    name: '视频配文 · 版本更新速览',
    description: '面向版本迭代演示视频的 YouTube 包装文案与 60 秒更新亮点口播脚本。',
    formatType: 'text_video',
    scenarioType: 'release_update',
    systemPrompt:
      '你是一名产品发布视频策划。请围绕本次版本更新内容，撰写紧凑的 60 秒视频口播脚本与 YouTube 发布套件（标题、更新要点描述、章节时间戳与标签），让老用户快速了解升级原因。',
    inputSchema: {
      requiresMedia: true,
      mediaHint: '建议上传新版本功能演示录屏视频。',
      recommendedFields: ['productName', 'productContext', 'assets'],
    },
    outputSchema: {
      platforms: ['youtube', 'x', 'markdown'],
      sections: ['youtubeTitles', 'youtubeDescription', 'youtubeTags', 'videoScript', 'xPost'],
    },
    sortOrder: 80,
  },
  {
    slug: 'text_video-feature',
    name: '视频配文 · 功能实操教程',
    description: '针对单点功能实录视频生成教程型标题、步骤时间戳、Tags 与画外音引导词。',
    formatType: 'text_video',
    scenarioType: 'feature',
    systemPrompt:
      '你是一名开发者关系与视频教程制作人。请结合功能演示视频与产品说明，生成清晰易懂的功能实操视频配套文案：包含步骤化 YouTube 描述、关键画面旁白口播稿、封面文案建议以及转发推文。',
    inputSchema: {
      requiresMedia: true,
      mediaHint: '建议上传该功能的实操演示录屏视频。',
      recommendedFields: ['productName', 'productContext', 'assets'],
    },
    outputSchema: {
      platforms: ['youtube', 'x', 'markdown'],
      sections: ['youtubeTitles', 'youtubeDescription', 'youtubeTags', 'videoScript', 'coverCopy'],
    },
    sortOrder: 90,
  },
] as const;
