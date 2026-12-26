import { SUPPORTED_LOCALES, type SiteLocale } from '../i18n';

/**
 * Canonical built-in content classification Skill templates (`data/skills/*.md`).
 * Shared by initial seed bootstrap, locale migration, and Studio's single/factory reset actions.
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

const DEFAULT_SKILL_TEMPLATES_ZH_TW: DefaultSkillTemplate[] = [
  {
    slug: 'moment',
    content: `---
name: 短圖文
slug: moment
subtitle: 無框流式
description: 日常隨想、單圖或 2-3 圖拼圖、200 字以內記錄
display:
  container: stream
  font: sans
  media: photo-grid
  fold: fold-5-4
---

# 潤飾規約
- 保留生活原味與克制白描，字數控制在 200 字以內。
- 不加標題，結尾自然收束，避免過度抒情。
- 自動匹配 1–2 個既有常用標籤（如 #日常 #讀書）。

# 頁面展示與輸出範本
\`\`\`markdown
{{polished_body}}
\`\`\`
`,
  },
  {
    slug: 'gallery',
    content: `---
name: 多圖光影
slug: gallery
subtitle: 4:3 畫冊網格
description: 包含 4 張及以上攝影圖片，側重光影、散步或風物記錄
display:
  container: stream
  font: sans
  media: photo-grid-4-3
  fold: fold-5-4
---

# 潤飾規約
- 以一兩句凝練導語點出時間、天氣與散步地點。
- 避免逐圖解說，突出畫面留白與靜氣。

# 頁面展示與輸出範本
\`\`\`markdown
{{opening_note}}
\`\`\`
`,
  },
  {
    slug: 'audio',
    content: `---
name: 語音記錄
slug: audio
subtitle: 水墨聲波箋
description: 附帶音訊檔案或現場錄音，適合夜雨、口述隨想
display:
  container: stream
  font: sans
  media: audio-wave
  fold: always-open
---

# 潤飾規約
- 提煉簡短音訊標題（10 字以內），內文僅用 2–3 句交代錄製時分與心境。

# 頁面展示與輸出範本
\`\`\`markdown
{{ambient_intro}}
\`\`\`
`,
  },
  {
    slug: 'video',
    content: `---
name: 影像影片
slug: video
subtitle: 16:9 靜默畫幅
description: 附帶短片片段，記錄湖面、雨雪或窗外動靜
display:
  container: stream
  font: sans
  media: video-16-9
  fold: always-open
---

# 潤飾規約
- 用極簡白描交代畫面氛圍與聲音線索，不超過 80 字。

# 頁面展示與輸出範本
\`\`\`markdown
{{clip_caption}}
\`\`\`
`,
  },
  {
    slug: 'article',
    content: `---
name: 深度長文
slug: article
subtitle: 淺底細框裝裱
description: 超過 600 字的遊記、書評或隨筆，需生成標題與閱讀時長
display:
  container: framed
  font: serif
  media: cover-top
  fold: fold-excerpt
  badge: "長文章 · 約 {readTime} 分鐘閱讀"
---

# 潤飾規約
- 擬定雅緻標題（15 字以內），生成約 120 字摘要用於列表頁摺疊展示。
- 內文保留完整段落節奏、小標題與引用區塊。

# 頁面展示與輸出範本
\`\`\`markdown
{{body}}
\`\`\`
`,
  },
  {
    slug: 'book-note',
    content: `---
name: 讀書摘錄
slug: book-note
subtitle: 左豎線引語箋
description: 摘錄書籍原文並附帶一兩句個人批註
display:
  container: quote
  font: serif
  media: text-only
  fold: always-open
  badge: "讀書摘錄 · {source}"
---

# 潤飾規約
- 首段精準保留原書引文，嚴禁竄改原句，並在末尾標註書名與作者。
- 個人批註部分控制在 80 字以內，沉靜克制，與原文形成呼應。

# 頁面展示與輸出範本
\`\`\`markdown
> {{quote_text}}
> —— 《{{book_title}}》{{author}}

{{personal_note}}
\`\`\`
`,
  },
];

const DEFAULT_SKILL_TEMPLATES_EN: DefaultSkillTemplate[] = [
  {
    slug: 'moment',
    content: `---
name: Moment
slug: moment
subtitle: Borderless Stream
description: Everyday thoughts, 1–3 photos, concise notes under 150 words
display:
  container: stream
  font: sans
  media: photo-grid
  fold: fold-5-4
---

# Writing Guidelines
- Keep the authentic, understated tone of daily life; stay concise (under ~150 words).
- Omit inline headings and end naturally without melodrama.
- Match 1–2 existing tags (e.g., #daily, #reading).

# Output Template
\`\`\`markdown
{{polished_body}}
\`\`\`
`,
  },
  {
    slug: 'gallery',
    content: `---
name: Photo Gallery
slug: gallery
subtitle: 4:3 Album Grid
description: 4 or more photos focusing on light, walks, and quiet scenes
display:
  container: stream
  font: sans
  media: photo-grid-4-3
  fold: fold-5-4
---

# Writing Guidelines
- Open with 1–2 crisp sentences noting the time, weather, and place.
- Avoid captioning each image one by one; let the photos breathe.

# Output Template
\`\`\`markdown
{{opening_note}}
\`\`\`
`,
  },
  {
    slug: 'audio',
    content: `---
name: Audio Note
slug: audio
subtitle: Waveform Card
description: Voice memos or ambient recordings such as rain or spoken reflections
display:
  container: stream
  font: sans
  media: audio-wave
  fold: always-open
---

# Writing Guidelines
- Craft a concise audio title and write 2–3 sentences setting the time and mood.

# Output Template
\`\`\`markdown
{{ambient_intro}}
\`\`\`
`,
  },
  {
    slug: 'video',
    content: `---
name: Video Clip
slug: video
subtitle: 16:9 Quiet Frame
description: Short video clips capturing scenery, weather, or quiet moments
display:
  container: stream
  font: sans
  media: video-16-9
  fold: always-open
---

# Writing Guidelines
- Describe the scene's atmosphere and ambient sound in 1–2 restrained sentences.

# Output Template
\`\`\`markdown
{{clip_caption}}
\`\`\`
`,
  },
  {
    slug: 'article',
    content: `---
name: Long-form Essay
slug: article
subtitle: Framed Editorial Card
description: Essays, travelogues, or reviews over 400 words with title and reading time
display:
  container: framed
  font: serif
  media: cover-top
  fold: fold-excerpt
  badge: "Essay · ~{readTime} min read"
---

# Writing Guidelines
- Write a clear, understated title and a concise ~2-sentence excerpt for the timeline card.
- Preserve thoughtful paragraph pacing, section headings, and blockquotes.

# Output Template
\`\`\`markdown
{{body}}
\`\`\`
`,
  },
  {
    slug: 'book-note',
    content: `---
name: Book Note
slug: book-note
subtitle: Left-Rule Quote Card
description: Excerpt from a book paired with a brief personal reflection
display:
  container: quote
  font: serif
  media: text-only
  fold: always-open
  badge: "Book Note · {source}"
---

# Writing Guidelines
- Keep the quoted passage verbatim with book title and author attribution.
- Add a brief, quiet personal note (under ~60 words) that echoes the excerpt.

# Output Template
\`\`\`markdown
> {{quote_text}}
> — *{{book_title}}*, {{author}}

{{personal_note}}
\`\`\`
`,
  },
];

export const BUILTIN_SKILL_SLUGS: string[] = DEFAULT_SKILL_TEMPLATES.map((s) => s.slug);

export function getDefaultSkillTemplates(locale: SiteLocale = 'zh-CN'): DefaultSkillTemplate[] {
  if (locale === 'en') return DEFAULT_SKILL_TEMPLATES_EN;
  if (locale === 'zh-TW') return DEFAULT_SKILL_TEMPLATES_ZH_TW;
  return DEFAULT_SKILL_TEMPLATES;
}

export function getDefaultSkillTemplate(
  slug: string,
  locale: SiteLocale = 'zh-CN'
): DefaultSkillTemplate | undefined {
  return getDefaultSkillTemplates(locale).find((s) => s.slug === slug);
}

function normalizeText(raw: string): string {
  return String(raw || '').replace(/\r\n/g, '\n').trim();
}

export function isBuiltinDefaultSkillContent(slug: string, rawContent: string): boolean {
  const target = normalizeText(rawContent);
  if (!target) return false;
  return SUPPORTED_LOCALES.some((loc) => {
    const tpl = getDefaultSkillTemplate(slug, loc);
    return tpl ? normalizeText(tpl.content) === target : false;
  });
}
