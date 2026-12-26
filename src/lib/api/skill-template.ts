export function buildUniversalAgentSkillMarkdown(params: {
  siteName: string;
  siteUrl: string;
}): string {
  const cleanUrl = params.siteUrl.replace(/\/+$/, '');
  const siteName = params.siteName || 'anymlog';

  return `---
name: mr-song-publish
description: >-
  向「${siteName}」(${cleanUrl}) 发布图文、音频、视频、文件附件与深度长文。
  支持多图原文件直传（multipart/form-data，不占上下文 token）、驱动站内 AI Agent 多轮共创改稿、
  单次极速发帖（autoPublish），以及外部 Agent 直接成稿发布。
  适用于 Orca、Claude Code、Codex、Cursor、OpenCode、Antigravity 等所有具备终端 curl 能力的 Agent。
---

# 「${siteName}」Headless API 发布指南

## 0. 环境变量准备

调用前先确认环境中已配置以下两个变量（禁止将真实密钥写入代码仓库）：

\`\`\`bash
export MR_SONG_URL="${cleanUrl}"
export MR_SONG_API_TOKEN="msapi_你的独立令牌"
\`\`\`

> 若未配置，请向用户索要站点地址与后台「智能与连接 → Headless API」签发的 \`msapi_\` 令牌。

---

## 1. 上传本地原图 / 音视频 / 附件（0 Token 直传）

只要用户提供了本地文件（单图、多图、视频、音频、PDF/Markdown/代码等，单文件 ≤ 20MB），**必须优先用 \`multipart/form-data\` 上传原文件**，拿到返回的 \`media[]\` 数组后再发给后续接口：

\`\`\`bash
curl -sS -X POST "$MR_SONG_URL/api/v1/media" \\
  -H "Authorization: Bearer $MR_SONG_API_TOKEN" \\
  -F "files=@/path/to/photo1.jpg" \\
  -F "files=@/path/to/photo2.jpg"
\`\`\`

响应示例：\`{"ok":true,"media":[{"type":"image","src":"/media/2026/12/xxx.jpg",...}]}\`

---

## 2. 两条创作与发布路径（按场景任选其一）

### 路径 A：调用站内 Agent 多轮共创改稿（推荐，自动套用站内文风/标签/关联阅读）

1. **发起或续聊草稿**（保持同一个 \`sessionId\` 即可多轮修改；草稿实时同步至网页后台草稿箱）：

\`\`\`bash
curl -sS -X POST "$MR_SONG_URL/api/v1/agent/chat" \\
  -H "Authorization: Bearer $MR_SONG_API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "sessionId": "sess_orca_001",
    "message": "帮我把这两张茶桌照片配一段克制的日常记录，先出草稿给我看",
    "media": [/* 粘贴 /api/v1/media 返回的 media 数组 */]
  }'
\`\`\`

- 把返回结果中的 \`replyText\` 与 \`draft\`（标题、体裁、标签、正文）展示给用户确认；
- 若用户提出修改意见，沿用同一个 \`sessionId\` 再次 \`POST /api/v1/agent/chat\` 即可多轮改稿。

2. **用户确认后正式发布**（支持覆盖 \`visibility\`: \`"public"\` 或 \`"private"\`）：

\`\`\`bash
curl -sS -X POST "$MR_SONG_URL/api/v1/drafts/sess_orca_001/publish" \\
  -H "Authorization: Bearer $MR_SONG_API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"visibility": "public"}'
\`\`\`

3. **单次极速发帖（跳过二次确认）**：当用户明确要求“直接发出去 / 不用再确认”时，在 \`POST /api/v1/agent/chat\` 中传入 \`"autoPublish": true\`（可选 \`"visibility": "private"\`），接口会一步完成润色并原子落盘，直接返回 \`publishedPost.url\`。

---

### 路径 B：由当前外部 Agent 自主撰写并一步直发

1. 先拉取站点文风总纲（\`SYSTEM.md\`）、全部 Skill 规约与既有标签（避免重复造近义词标签）：

\`\`\`bash
curl -sS "$MR_SONG_URL/api/v1/context" \\
  -H "Authorization: Bearer $MR_SONG_API_TOKEN"
\`\`\`

2. 按规约写完并与用户确认后，直接发布新帖（新建绝不覆盖既有同 slug 旧帖）：

> **站内正文 Markdown 排版规范**：支持三级行内强调（一般重点 \`**加粗**\`、关键论点 \`++下划线++\`、核心金句 \`==半高荧光笔高亮==\` 且每篇克制 1～3 处）、\`##\` 杂志自动编号卡（\`01 / 02 / 03\`）、\`###\` / \`####\` 标题、有序/无序/任务列表、\`> [!TIP]\` / \`> [!WARNING]\` 批注卡、代码/Prompt 框、\`<details>\` 折叠块、三线表与 \`[^1]\` 脚注。

\`\`\`bash
curl -sS -X POST "$MR_SONG_URL/api/v1/posts" \\
  -H "Authorization: Bearer $MR_SONG_API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "skill": "moment",
    "visibility": "public",
    "title": "冬日窗边一盏茶",
    "markdown": "正文 Markdown 内容...",
    "tags": ["日常", "茶事"],
    "media": [/* 可选：/api/v1/media 返回的数组 */]
  }'
\`\`\`

---

## 3. 检索与修订已发布内容

- 检索列表：\`GET $MR_SONG_URL/api/v1/posts?q=关键词&limit=20\`
- 修订条目：\`PATCH $MR_SONG_URL/api/v1/posts/<slug>\`（支持更新 \`markdown\`、\`title\`、\`tags\`、\`visibility\`、\`media\` 等）
- 未发布草稿箱：\`GET $MR_SONG_URL/api/v1/drafts\` / \`DELETE $MR_SONG_URL/api/v1/drafts/<sessionId>\`

---

## 4. 行为纪律

1. 未得到用户明确「直接发 / 极速发布」指令前，优先生成草稿展示给用户确认后再调用 \`/publish\` 或 \`/api/v1/posts\`。
2. 若用户提及「私密」「仅自己可见」，务必设置 \`"visibility": "private"\`。
3. 发布成功后，把返回的 \`url\` 直接呈给用户。
`;
}

export function buildHeadlessCurlExamples(params: {
  siteUrl: string;
  tokenPlaceholder: string;
}): string {
  const cleanUrl = params.siteUrl.replace(/\/+$/, '');
  const token = params.tokenPlaceholder || 'msapi_你的独立令牌';

  return `# 1) 上传原图 / 音频 / 视频（支持多文件，单文件 ≤ 20MB）
curl -sS -X POST "${cleanUrl}/api/v1/media" \\
  -H "Authorization: Bearer ${token}" \\
  -F "files=@./photo.jpg"

# 2) 单次极速发帖（传图+一句话，站内 Agent 润色后直接发布）
curl -sS -X POST "${cleanUrl}/api/v1/agent/chat" \\
  -H "Authorization: Bearer ${token}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "message": "刚泡好一壶白茶，帮我润色并直接发布",
    "autoPublish": true,
    "visibility": "public"
  }'

# 3) 多轮对话打草稿 + 确认发布（可配合 Telegram / 飞书 Bot 或脚本）
curl -sS -X POST "${cleanUrl}/api/v1/agent/chat" \\
  -H "Authorization: Bearer ${token}" \\
  -H "Content-Type: application/json" \\
  -d '{"sessionId": "sess_mobile_01", "message": "先帮我拟一版草稿"}'

curl -sS -X POST "${cleanUrl}/api/v1/drafts/sess_mobile_01/publish" \\
  -H "Authorization: Bearer ${token}" \\
  -H "Content-Type: application/json" \\
  -d '{"visibility": "public"}'

# 4) 在线拉取最新通用 Agent SKILL.md
curl -sS "${cleanUrl}/api/v1/skill.md" \\
  -H "Authorization: Bearer ${token}" -o SKILL.md`;
}
