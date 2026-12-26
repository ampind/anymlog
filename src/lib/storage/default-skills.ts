/**
 * Canonical built-in content classification Skill templates (`data/skills/*.md`).
 * Shared by initial seed bootstrap and Studio's single/factory reset actions.
 */

export interface DefaultSkillTemplate {
  slug: string;
  content: string;
}

export const DEFAULT_SKILL_TEMPLATES: DefaultSkillTemplate[] = [
  {
    slug: 'moment',
    content: `---
name: 短图文
slug: moment
subtitle: 无框流式
description: 日常随想、单图或 2-3 图拼图、200 字以内记录
display:
  container: stream
  font: sans
  media: photo-grid
  fold: fold-5-4
---

# 润色规约
- 保留生活原味与克制白描，字数控制在 200 字以内。
- 不加标题，结尾自然收束，避免过度抒情。
- 自动匹配 1–2 个既有常用标签（如 #日常 #读书）。

# 页面展示与输出模板
\`\`\`markdown
{{polished_body}}
\`\`\`
`,
  },
  {
    slug: 'gallery',
    content: `---
name: 多图光影
slug: gallery
subtitle: 4:3 画册网格
description: 包含 4 张及以上摄影图片，侧重光影、散步或风物记录
display:
  container: stream
  font: sans
  media: photo-grid-4-3
  fold: fold-5-4
---

# 润色规约
- 以一两句凝练导语点出时间、天气与散步地点。
- 避免逐图解说，突出画面留白与静气。

# 页面展示与输出模板
\`\`\`markdown
{{opening_note}}
\`\`\`
`,
  },
  {
    slug: 'audio',
    content: `---
name: 语音记录
slug: audio
subtitle: 水墨声波笺
description: 附带音频文件或现场录音，适合夜雨、口述随想
display:
  container: stream
  font: sans
  media: audio-wave
  fold: always-open
---

# 润色规约
- 提炼简短音频标题（10 字以内），正文仅用 2–3 句交代录制时分与心境。

# 页面展示与输出模板
\`\`\`markdown
{{ambient_intro}}
\`\`\`
`,
  },
  {
    slug: 'video',
    content: `---
name: 影像视频
slug: video
subtitle: 16:9 静默画幅
description: 附带短视频片段，记录湖面、雨雪或窗外动静
display:
  container: stream
  font: sans
  media: video-16-9
  fold: always-open
---

# 润色规约
- 用极简白描交代画面氛围与声音线索，不超过 80 字。

# 页面展示与输出模板
\`\`\`markdown
{{clip_caption}}
\`\`\`
`,
  },
  {
    slug: 'article',
    content: `---
name: 深度长文
slug: article
subtitle: 浅底细框装裱
description: 超过 600 字的游记、书评或随笔，需生成标题与阅读时长
display:
  container: framed
  font: serif
  media: cover-top
  fold: fold-excerpt
  badge: "长文章 · 约 {readTime} 分钟阅读"
---

# 润色规约
- 拟定雅致标题（15 字以内），生成约 120 字摘要用于列表页折叠展示。
- 正文保留完整段落节奏、小标题与引用块。

# 页面展示与输出模板
\`\`\`markdown
{{body}}
\`\`\`
`,
  },
  {
    slug: 'book-note',
    content: `---
name: 读书摘录
slug: book-note
subtitle: 左竖线引语笺
description: 摘录书籍原文并附带一两句个人批注
display:
  container: quote
  font: serif
  media: text-only
  fold: always-open
  badge: "读书摘录 · {source}"
---

# 润色规约
- 首段精准保留原书引文，严禁篡改原句，并在末尾标注书名与作者。
- 个人批注部分控制在 80 字以内，沉静克制，与原文形成呼应。

# 页面展示与输出模板
\`\`\`markdown
> {{quote_text}}
> —— 《{{book_title}}》{{author}}

{{personal_note}}
\`\`\`
`,
  },
];

export const BUILTIN_SKILL_SLUGS: string[] = DEFAULT_SKILL_TEMPLATES.map((s) => s.slug);

export function getDefaultSkillTemplate(slug: string): DefaultSkillTemplate | undefined {
  return DEFAULT_SKILL_TEMPLATES.find((s) => s.slug === slug);
}
