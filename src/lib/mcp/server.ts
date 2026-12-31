import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { getPublicSiteUrl } from '../env';
import { fetchSafeRemoteBuffer } from '../agent/fetch-tools';
import { MAX_ATTACHMENT_BYTES } from '../media/attachments';
import { saveAndProcessMediaBuffer } from '../media/ingest';
import { getSystemPrompt, recordMcpCallLog } from '../storage/config-repo';
import { indexEngine } from '../storage/index-engine';
import { createPostOnDisk, updatePostOnDisk } from '../storage/posts-repo';
import type { PostMediaItem } from '../storage/types';

export interface McpCallerContext {
  clientName: string;
  tokenId?: string;
  requestUrl: URL;
}

const safeMediaUrlSchema = z
  .string()
  .refine(
    (s) => s.startsWith('/media/') || /^https?:\/\//i.test(s),
    '媒体地址必须为站内 /media/ 路径或合法 http(s) 链接'
  );

const mediaItemSchema = z.object({
  type: z.enum(['image', 'audio', 'video']),
  src: safeMediaUrlSchema,
  alt: z.string().optional(),
  title: z.string().optional(),
  poster: safeMediaUrlSchema.optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  duration: z.number().optional(),
  peaks: z.array(z.number()).optional(),
});

export function buildStudioMcpServer(caller: McpCallerContext): McpServer {
  const server = new McpServer({
    name: 'mr-song-studio',
    version: '0.1.32',
  });

  async function withAudit<T>(
    toolName: string,
    summaryFn: () => string,
    runner: () => Promise<T>
  ): Promise<T> {
    const start = performance.now();
    try {
      const result = await runner();
      await recordMcpCallLog({
        clientName: caller.clientName,
        tokenId: caller.tokenId,
        toolName,
        status: 'ok',
        durationMs: Math.round(performance.now() - start),
        summary: summaryFn(),
      });
      return result;
    } catch (err: unknown) {
      await recordMcpCallLog({
        clientName: caller.clientName,
        tokenId: caller.tokenId,
        toolName,
        status: 'error',
        durationMs: Math.round(performance.now() - start),
        summary: (err as Error)?.message?.slice(0, 80) || 'error',
      });
      throw err;
    }
  }

  // Resource 1: Global SYSTEM.md
  server.registerResource(
    'system-prompt',
    'mrsong://config/system-prompt',
    {
      title: '博客全局提示词 (SYSTEM.md)',
      description: '博客创作顶层文风基调、语言禁忌词清单与标签命名总原则',
      mimeType: 'text/markdown',
    },
    async (uri) => {
      const text = await getSystemPrompt();
      return {
        contents: [{ uri: uri.href, mimeType: 'text/markdown', text }],
      };
    }
  );

  // Resource 2: Dynamic Skill Markdown files
  server.registerResource(
    'skill-definition',
    new ResourceTemplate('mrsong://skills/{slug}', {
      list: async () => {
        const skills = await indexEngine.getSkills();
        return {
          resources: skills.map((s) => ({
            uri: `mrsong://skills/${s.slug}`,
            name: `${s.slug}.md (${s.name})`,
            description: s.description,
            mimeType: 'text/markdown',
          })),
        };
      },
    }),
    {
      title: '博客内容 Skill 规约文件',
      description: '包含 YAML 展示 Schema 与 AI 润色规约的 SKILL.md 源码',
      mimeType: 'text/markdown',
    },
    async (uri, variables) => {
      const slug = String(variables.slug || '');
      const skill = await indexEngine.getSkillBySlug(slug);
      if (!skill) {
        throw new Error(`未找到 slug 为 ${slug} 的 Skill`);
      }
      return {
        contents: [{ uri: uri.href, mimeType: 'text/markdown', text: skill.rawContent }],
      };
    }
  );

  // Tool 1: get_system_guide (SYSTEM.md + skills overview + active tags)
  server.registerTool(
    'get_system_guide',
    {
      title: '读取博客全局提示词与创作总览',
      description:
        '发布内容前推荐首先调用：一次性获取 SYSTEM.md 顶层文风总纲、全部可用 Skill 列表摘要与既有活跃 #标签库',
      inputSchema: {},
    },
    async () =>
      withAudit(
        'get_system_guide',
        () => '读取 SYSTEM.md 与规约总览',
        async () => {
          const [sysPrompt, skills, tags] = await Promise.all([
            getSystemPrompt(),
            indexEngine.getSkills(),
            indexEngine.getActiveTags(),
          ]);
          const payload = {
            systemPrompt: sysPrompt,
            skills: skills.map((s) => ({
              slug: s.slug,
              name: s.name,
              description: s.description,
              display: s.display,
            })),
            activeTags: tags,
          };
          return {
            content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
          };
        }
      )
  );

  // Tool 2: list_skills
  server.registerTool(
    'list_skills',
    {
      title: '读取内容 Skill 规约与展示格式配置',
      description:
        '读取 data/skills/*.md 中的完整 AI 润色规约与页面展示 Schema（传入 slug 可仅读取单个 Skill）',
      inputSchema: {
        slug: z.string().optional().describe('可选：指定 Skill 的 slug（如 moment, gallery, audio, video, article, book-note）'),
      },
    },
    async ({ slug }) =>
      withAudit(
        'list_skills',
        () => (slug ? `读取 ${slug}.md` : '读取全部 Skills'),
        async () => {
          if (slug) {
            const sk = await indexEngine.getSkillBySlug(slug);
            if (!sk) {
              return {
                isError: true,
                content: [{ type: 'text', text: `未找到 slug 为 "${slug}" 的 Skill` }],
              };
            }
            return { content: [{ type: 'text', text: sk.rawContent }] };
          }
          const skills = await indexEngine.getSkills();
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  skills.map((s) => ({
                    slug: s.slug,
                    name: s.name,
                    subtitle: s.subtitle,
                    description: s.description,
                    display: s.display,
                    instructions: s.instructions,
                  })),
                  null,
                  2
                ),
              },
            ],
          };
        }
      )
  );

  // Tool 3: list_tags
  server.registerTool(
    'list_tags',
    {
      title: '读取既有标签库与最新活跃计数',
      description: '按最近更新内容时间倒序返回全部既有 #标签 及篇数计数，发文时请优先从中复用',
      inputSchema: {
        limit: z.number().int().min(1).max(200).optional().describe('返回标签数量上限，默认 50'),
      },
    },
    async ({ limit }) =>
      withAudit(
        'list_tags',
        () => '读取活跃标签库',
        async () => {
          const tags = await indexEngine.getActiveTags();
          return {
            content: [{ type: 'text', text: JSON.stringify(tags.slice(0, limit || 50), null, 2) }],
          };
        }
      )
  );

  // Tool 4: upload_media
  server.registerTool(
    'upload_media',
    {
      title: '上传图片、视频或音频素材',
      description:
        '上传 Base64 编码或远程 URL 的图片/音频/视频至博客受保护媒体库（自动执行 ffmpeg 视频封面截取+faststart 或音频 44 柱声波峰值提取），返回可直接传给 publish_post.media 的对象',
      inputSchema: {
        filename: z.string().describe('原始文件名，例如 tea-desk.jpg 或 rain.m4a'),
        mimeType: z.string().describe('MIME 类型，如 image/jpeg, audio/mp4, video/mp4'),
        base64Data: z
          .string()
          .optional()
          .describe('文件的纯 Base64 字符串（或 data:...;base64,... URL），与 sourceUrl 二选一'),
        sourceUrl: z
          .string()
          .url()
          .optional()
          .describe('可公开拉取的源文件 HTTP(S) URL，与 base64Data 二选一'),
        title: z.string().optional().describe('可选：音频标题'),
        alt: z.string().optional().describe('可选：图片/视频无障碍描述或图注'),
      },
    },
    async ({ filename, mimeType, base64Data, sourceUrl, title, alt }) =>
      withAudit(
        'upload_media',
        () => `上传素材 ${filename}`,
        async () => {
          let buffer: Buffer;
          if (base64Data) {
            const stripped = base64Data.replace(/^data:[^;]+;base64,/, '');
            buffer = Buffer.from(stripped, 'base64');
          } else if (sourceUrl) {
            buffer = await fetchSafeRemoteBuffer(sourceUrl, {
              maxBytes: MAX_ATTACHMENT_BYTES,
              timeoutMs: 30_000,
            });
          } else {
            throw new Error('必须提供 base64Data 或 sourceUrl 之一');
          }

          const mediaItem = await saveAndProcessMediaBuffer({
            buffer,
            originalName: filename,
            mimeType,
            title,
            alt,
          });
          return {
            content: [{ type: 'text', text: JSON.stringify(mediaItem, null, 2) }],
          };
        }
      )
  );

  // Tool 5: publish_post
  server.registerTool(
    'publish_post',
    {
      title: '向网站列表发布新内容',
      description:
        '按指定 Skill 与标签将润色好的内容直接原子写入 data/posts/*.md 并实时呈现在列表页上（请先通过 get_system_guide 或 list_skills 确认 SYSTEM.md 与对应 Skill 规约）',
      inputSchema: {
        skill: z.string().describe('目标 Skill slug（如 moment, gallery, audio, video, article, book-note）'),
        visibility: z
          .enum(['public', 'private'])
          .optional()
          .describe('可见性：默认 "public"（公开可见）；若作者要求仅自己可见/设为私密，则传 "private"'),
        markdown: z.string().describe('符合博客文风规约的 Markdown 正文'),
        tags: z.array(z.string()).min(1).describe('1~3 个标签数组（如 ["日常", "读书"]）'),
        title: z.string().optional().describe('深度长文标题或音频标题'),
        excerpt: z.string().optional().describe('深度长文的列表页折叠摘要'),
        location: z.string().optional().describe('可选落款，如“写于杭州”'),
        quoteSource: z.string().optional().describe('读书摘录出处，如“《江南草木图鉴》”'),
        media: z.array(mediaItemSchema).optional().describe('由 upload_media 返回的媒体数组'),
        createdAt: z.string().optional().describe('可选 ISO 8601 发布时间，默认当前时间'),
        slug: z.string().optional().describe('可选自定义 URL slug'),
      },
    },
    async (args) =>
      withAudit(
        'publish_post',
        () => `发布 [${args.skill}] ${args.title || args.markdown.slice(0, 18)}`,
        async () => {
          const created = await createPostOnDisk({
            slug: args.slug,
            skill: args.skill,
            visibility: args.visibility,
            markdown: args.markdown,
            tags: args.tags,
            title: args.title,
            excerpt: args.excerpt,
            location: args.location,
            quoteSource: args.quoteSource,
            media: args.media as PostMediaItem[] | undefined,
            createdAt: args.createdAt,
          });
          await indexEngine.rebuildAll();
          const siteBase = getPublicSiteUrl(caller.requestUrl);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    ok: true,
                    slug: created.slug,
                    visibility: created.visibility,
                    fileName: created.fileName,
                    url: `${siteBase}/post/${created.slug}`,
                    timelineUrl: `${siteBase}/timeline`,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }
      )
  );

  // Tool 6: list_posts
  server.registerTool(
    'list_posts',
    {
      title: '检索已发布内容列表',
      description: '按关键词、Skill 或标签查询博客已发布的内容列表（便于获取 slug 后使用 update_post 修订）',
      inputSchema: {
        query: z.string().optional().describe('搜索关键词'),
        skill: z.string().optional().describe('按 Skill slug 过滤'),
        tag: z.string().optional().describe('按标签名过滤'),
        limit: z.number().int().min(1).max(100).optional().describe('返回条数上限，默认 20'),
      },
    },
    async ({ query, skill, tag, limit }) =>
      withAudit(
        'list_posts',
        () => `检索内容 (${query || skill || tag || '最新'})`,
        async () => {
          const list = query
            ? await indexEngine.searchPosts(query, { includePrivate: true })
            : await indexEngine.getAllPostsHydrated({ skill, tag, includePrivate: true });
          const summary = list.slice(0, limit || 20).map(({ post, interaction }) => ({
            slug: post.slug,
            skill: post.skill,
            visibility: post.visibility,
            title: post.title || null,
            excerpt: post.plainText.slice(0, 80),
            tags: post.tags,
            createdAt: post.createdAt,
            likes: interaction.likes.length,
            dislikes: interaction.dislikes.length,
            comments: interaction.comments.length,
          }));
          return {
            content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }],
          };
        }
      )
  );

  // Tool 7: update_post
  server.registerTool(
    'update_post',
    {
      title: '修改已发布条目',
      description: '根据 slug 修改已发布内容的正文、标题、摘要、标签、媒体或所属 Skill 归类',
      inputSchema: {
        slug: z.string().describe('目标文章的 slug'),
        visibility: z
          .enum(['public', 'private'])
          .optional()
          .describe('切换可见性："public"（公开可见）或 "private"（仅作者本人可见）'),
        markdown: z.string().optional().describe('新 Markdown 正文'),
        title: z.string().optional().describe('新标题'),
        excerpt: z.string().optional().describe('新摘要'),
        location: z.string().optional().describe('新落款地点'),
        quoteSource: z.string().optional().describe('新摘录出处'),
        tags: z.array(z.string()).optional().describe('新标签数组'),
        skill: z.string().optional().describe('新 Skill slug'),
        media: z.array(mediaItemSchema).optional().describe('更新后的媒体数组'),
      },
    },
    async ({ slug, ...patch }) =>
      withAudit(
        'update_post',
        () => `修订内容 ${slug}`,
        async () => {
          const updated = await updatePostOnDisk(slug, patch as any);
          await indexEngine.rebuildAll();
          const siteBase = getPublicSiteUrl(caller.requestUrl);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    ok: true,
                    slug: updated.slug,
                    updatedAt: updated.updatedAt,
                    url: `${siteBase}/post/${updated.slug}`,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }
      )
  );

  return server;
}

export async function handleMcpHttpRequest(
  request: Request,
  caller: McpCallerContext
): Promise<Response> {
  // Stateless WebStandardStreamableHTTPServerTransport per request:
  // rock-solid across container restarts, Nginx Proxy Manager, Claude, Antigravity & WorkBuddy
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  const server = buildStudioMcpServer(caller);
  await server.connect(transport);
  return transport.handleRequest(request);
}
