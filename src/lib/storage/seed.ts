import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DATA_PATHS } from '../env';
import { atomicWriteFile, atomicWriteJson } from './atomic';
import {
  createMcpToken,
  DEFAULT_SYSTEM_PROMPT,
  getMcpConfig,
  isAdminInitialized,
  normalizeGuestName,
} from './config-repo';
import { serializePostMarkdown } from './posts-repo';
import { DEFAULT_SKILL_TEMPLATES as SEED_SKILLS } from './default-skills';
import type { GuestsData, PostInteraction } from './types';

const execFileAsync = promisify(execFile);

/**
 * Generates warm rice-paper & pine-ink placeholder SVG/JPEG or copies Stitch prototype images
 * if present locally, plus synthesizes a soft ambient rain audio clip & mist lake video clip via ffmpeg.
 */
async function ensureSeedMediaAssets(): Promise<void> {
  const media202612 = path.join(DATA_PATHS.mediaDir, '2026', '12');
  const media202611 = path.join(DATA_PATHS.mediaDir, '2026', '11');
  await fs.mkdir(media202612, { recursive: true });
  await fs.mkdir(media202611, { recursive: true });

  const imageNames = [
    'image_1.png',
    'image_2.png',
    'image_3.png',
    'image_4.png',
    'image_5.png',
    'image_6.png',
    'image_7.png',
  ];

  for (let i = 0; i < imageNames.length; i++) {
    const name = imageNames[i];
    const dest = path.join(media202612, name);
    try {
      await fs.access(dest);
      continue;
    } catch {
      // Generate calm pine-wash PNG via ffmpeg
    }

    const hues = ['0xEAE6DF', '0xDCE3DC', '0xE6E1D8', '0xD7E0D9', '0xE2DFD7', '0xE8E4DC', '0xD4DDD8'];
    const color = hues[i % hues.length];
    const isPortrait = i === 1;
    const size = isPortrait ? '900x1200' : '1280x960';
    await execFileAsync(
      'ffmpeg',
      ['-y', '-f', 'lavfi', '-i', `color=c=${color}:s=${size}:d=1`, '-frames:v', '1', dest],
      { timeout: 10000 }
    ).catch(async () => {
      // Minimal 1x1 PNG fallback if ffmpeg missing
      const png1x1 = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
        'base64'
      );
      await atomicWriteFile(dest, png1x1);
    });
  }

  // Synthesize gentle night-rain ambient audio (18s soft pink-noise rain) so audio player works out of the box!
  const audioDest = path.join(media202611, 'night-rain.m4a');
  try {
    await fs.access(audioDest);
  } catch {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'anoisesrc=color=pink:r=24000:a=0.045:d=18,lowpass=f=1200,afade=t=in:ss=0:d=1.5,afade=t=out:st=16:d=2',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        '-movflags',
        '+faststart',
        audioDest,
      ],
      { timeout: 20000 }
    ).catch(() => {});
  }

  // Synthesize a short 6s calm lake-mist video from image_7.png with subtle slow zoom + faststart!
  const videoDest = path.join(media202611, 'morning-lake.mp4');
  const image7Path = path.join(media202612, 'image_7.png');
  try {
    await fs.access(videoDest);
  } catch {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-loop',
        '1',
        '-i',
        image7Path,
        '-f',
        'lavfi',
        '-i',
        'anoisesrc=color=brown:r=22050:a=0.025:d=6,lowpass=f=600',
        '-t',
        '6',
        '-vf',
        'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,format=yuv420p',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '26',
        '-c:a',
        'aac',
        '-b:a',
        '64k',
        '-shortest',
        '-movflags',
        '+faststart',
        videoDest,
      ],
      { timeout: 30000 }
    ).catch(() => {});
  }
}

export async function ensureSeedData(): Promise<void> {
  await fs.mkdir(DATA_PATHS.configDir, { recursive: true });
  await fs.mkdir(DATA_PATHS.skillsDir, { recursive: true });
  await fs.mkdir(DATA_PATHS.postsDir, { recursive: true });
  await fs.mkdir(DATA_PATHS.interactionsDir, { recursive: true });
  await fs.mkdir(DATA_PATHS.draftsDir, { recursive: true });
  await fs.mkdir(DATA_PATHS.mediaDir, { recursive: true });

  await isAdminInitialized();

  // Ensure SYSTEM.md exists
  try {
    await fs.access(DATA_PATHS.systemPromptFile);
  } catch {
    await atomicWriteFile(DATA_PATHS.systemPromptFile, DEFAULT_SYSTEM_PROMPT + '\n');
  }

  // Ensure default skills if skills directory is empty
  const existingSkills = (await fs.readdir(DATA_PATHS.skillsDir)).filter((f) => f.endsWith('.md'));
  if (existingSkills.length === 0) {
    for (const sk of SEED_SKILLS) {
      await atomicWriteFile(path.join(DATA_PATHS.skillsDir, `${sk.slug}.md`), sk.content);
    }
  }

  // Check if initial seed marker already exists
  try {
    await fs.access(DATA_PATHS.seedMarkerFile);
    return;
  } catch {
    // First boot initialization
  }

  const seedDemo =
    process.env.SEED_DEMO_DATA === '1' ||
    (process.env.SEED_DEMO_DATA !== '0' && process.env.NODE_ENV !== 'production');

  if (!seedDemo) {
    try { await fs.access(DATA_PATHS.guestsFile); } catch {
      await atomicWriteJson(DATA_PATHS.guestsFile, { whitelist: [], pendingKnocks: [], bannedIps: [] });
    }
    try { await fs.access(DATA_PATHS.mcpConfigFile); } catch {
      await atomicWriteJson(DATA_PATHS.mcpConfigFile, { enabled: false, tokens: [], recentCalls: [] });
    }
    await atomicWriteFile(DATA_PATHS.seedMarkerFile, new Date().toISOString() + '\n');
    return;
  }

  await ensureSeedMediaAssets();

  // Seed Guests Whitelist & Pending Knocks matching Stitch prototype (dev/test/demo only)
  const guestsSeed: GuestsData = {
    whitelist: [
      { name: '周牧', normalized: normalizeGuestName('周牧'), addedAt: '2024-03-10T10:00:00+08:00', source: 'seed' },
      { name: '林清', normalized: normalizeGuestName('林清'), addedAt: '2024-05-22T14:20:00+08:00', source: 'seed' },
      { name: '沈微', normalized: normalizeGuestName('沈微'), addedAt: '2025-01-08T09:15:00+08:00', source: 'seed' },
      { name: '苏墨', normalized: normalizeGuestName('苏墨'), addedAt: '2025-11-19T18:30:00+08:00', source: 'seed' },
      { name: 'Alex', normalized: normalizeGuestName('Alex'), addedAt: '2026-02-14T11:00:00+08:00', source: 'seed' },
    ],
    pendingKnocks: [
      { id: 'knk_seed_1', name: '老陈', normalized: normalizeGuestName('老陈'), knockedAt: '2026-12-19T14:15:00+08:00', count: 2, region: '浙江 · 杭州', ip: '115.236.48.12' },
      { id: 'knk_seed_2', name: '陆远', normalized: normalizeGuestName('陆远'), knockedAt: '2026-12-18T20:42:00+08:00', count: 1, region: '上海', ip: '101.86.114.95' },
    ],
    bannedIps: [],
  };
  await atomicWriteJson(DATA_PATHS.guestsFile, guestsSeed);

  // Seed default MCP client tokens if none exist
  const mcpCfg = await getMcpConfig();
  if (mcpCfg.tokens.length === 0) {
    await createMcpToken('Antigravity');
    await createMcpToken('Claude');
    await createMcpToken('WorkBuddy');
  }

  // Seed 6 canonical posts across prototype months & forms
  const seedPosts = [
    {
      fileName: '2026-12-18-winter-bookshelf.md',
      id: '20261218-bookshelf',
      slug: 'winter-bookshelf',
      skill: 'moment',
      createdAt: '2026-12-18T21:40:00+08:00',
      tags: ['日常', '读书'],
      media: [{ type: 'image' as const, src: '/media/2026/12/image_1.png', alt: '木质书桌上的陶杯、翻开的线装书与午后松影', width: 1200, height: 900 }],
      markdown:
        '冬至前几日最适合整理旧书架。翻出十年前买的一本散文集，扉页上还夹着当年在杭州植物园捡的银杏叶，叶脉依然清晰。煮了半壶陈年普洱，窗外松影落到纸面上，一下午就这么安静地过去了。',
      interaction: {
        slug: 'winter-bookshelf',
        likes: ['周牧', '林清', '沈微', '苏墨', 'Alex'],
        dislikes: [],
        comments: [
          { id: 'cmt_seed_1', author: '周牧', content: '那年植物园的秋色我也记得，转眼十年了，改日去你书斋讨杯茶喝。', createdAt: '2026-12-18T22:05:00+08:00' },
          { id: 'cmt_seed_2', author: '林清', content: '这只建水陶杯的釉色真润，光线也刚刚好。', createdAt: '2026-12-19T09:12:00+08:00' },
        ],
      } satisfies PostInteraction,
    },
    {
      fileName: '2026-12-16-north-window-frost.md',
      id: '20261216-window',
      slug: 'north-window-frost',
      skill: 'moment',
      visibility: 'private' as const,
      createdAt: '2026-12-16T09:30:00+08:00',
      tags: ['日常', '茶事'],
      media: [
        {
          type: 'image' as const,
          src: '/media/2026/12/image_2.png',
          alt: '木格窗外的清晨翠竹',
          width: 900,
          height: 1200,
        },
        {
          type: 'image' as const,
          src: '/media/2026/12/image_3.png',
          alt: '独立旧书店木架一角',
          width: 1200,
          height: 900,
        },
        {
          type: 'image' as const,
          src: '/media/2026/12/image_4.png',
          alt: '老石阶上的青苔与落松针',
          width: 1200,
          height: 900,
        },
      ],
      markdown:
        '早起推开北窗，竹叶上还挂着一层薄霜。顺手拍下窗台、旧书架和墙角刚冒头的青苔，冬日里的绿意总是格外耐看。',
      interaction: {
        slug: 'north-window-frost',
        likes: ['林清', '周牧', '苏墨'],
        dislikes: [],
        comments: [
          {
            id: 'cmt_seed_3',
            author: '苏墨',
            content: '这扇木格窗的景致真好，冬天晒太阳正合适。',
            createdAt: '2026-12-16T11:20:00+08:00',
          },
        ],
      } satisfies PostInteraction,
    },
    {
      fileName: '2026-12-15-south-city-rain-walk.md',
      id: '20261215-walk',
      slug: 'south-city-rain-walk',
      skill: 'gallery',
      createdAt: '2026-12-15T17:12:00+08:00',
      tags: ['光影', '行路'],
      media: [
        { type: 'image' as const, src: '/media/2026/12/image_5.png', alt: '雨后江南青石板小巷', width: 1200, height: 900 },
        { type: 'image' as const, src: '/media/2026/12/image_2.png', alt: '木格窗外的清晨翠竹', width: 900, height: 1200 },
        { type: 'image' as const, src: '/media/2026/12/image_3.png', alt: '独立旧书店木架一角', width: 1200, height: 900 },
        { type: 'image' as const, src: '/media/2026/12/image_4.png', alt: '老石阶上的青苔与落松针', width: 1200, height: 900 },
        { type: 'image' as const, src: '/media/2026/12/image_1.png', alt: '归来后的书桌热茶', width: 1200, height: 900 },
        { type: 'image' as const, src: '/media/2026/12/image_6.png', alt: '冬日书房内景与手记本', width: 1200, height: 900 },
      ],
      markdown:
        '周六去城南走了一圈。刚下过一场细雨，石板路和苔藓都吸饱了水汽，拐角那家不张扬的旧书店亮着一盏暖灯，巷子深处几乎听不见车声。',
      interaction: {
        slug: 'south-city-rain-walk',
        likes: ['Alex', '周牧', '沈微', '林清'],
        dislikes: [],
        comments: [
          {
            id: 'cmt_seed_4',
            author: 'Alex',
            content: '第三张那家旧书店是不是还在大井巷口？周末我也想去翻翻画册。',
            createdAt: '2026-12-15T19:40:00+08:00',
          },
        ],
      } satisfies PostInteraction,
    },
    {
      fileName: '2026-12-12-jiangnan-winter-rain.md',
      id: '20261212-article',
      slug: 'jiangnan-winter-rain',
      skill: 'article',
      createdAt: '2026-12-12T14:20:00+08:00',
      tags: ['读书', '行路'],
      title: '江南冬雨与旧书店的三小时',
      excerpt:
        '雨打在青石板上的声音比城市里任何白噪音都让人安心。在巷尾那家没有招牌的旧书店里，我翻到一本八十年代的《江南草木图鉴》，书页间夹着前任主人用钢笔写下的小字批注，像一场跨越四十年的隔空对话……',
      location: '写于杭州书斋',
      readTimeMinutes: 8,
      media: [
        {
          type: 'image' as const,
          src: '/media/2026/12/image_6.png',
          alt: '冬日书房内景与手记本',
          width: 1200,
          height: 900,
        },
      ],
      markdown: `十二月的雨总是不紧不慢，不像夏雨那样急切地要证明什么，只是细密地落下来，把青石板和老屋瓦片浸成深沉的墨色。上午原本打算去西溪边走走，刚出巷口便遇上绵绵冬雨，索性拐进大井巷尾那家没有招牌的旧书店。

店里只点了一盏暖黄色的台灯，空气里有旧纸张、木头书架与潮湿雨水混合的安静气味。店主是个话不多的老人，只顾着在柜台后用毛笔抄录新收来的书目，见有人进来，只微微点头致意，便继续低头写字。这种互不打扰的分寸感，在如今的街道上已经越来越少见了。

> 「读书原不是为了赶路，倒像是下雨天躲进一处屋檐，听听水声，顺便翻几页别人的日子。」

我在最靠窗的木架底层，翻到一本八十年代出版的《江南草木图鉴》。书脊有些松动，纸页却保存得极好。翻到中间一页时，发现前任主人用蓝黑钢笔在空白处写了两行小字：*「癸亥年春分，同阿兄游孤山，梅已半谢，唯松柏苍然。」*

<figure>
  <img src="/media/2026/12/image_3.png" alt="巷尾旧书店木架与泛黄书页一角" />
  <figcaption>巷尾旧书店的木架一角，窗外雨声细密</figcaption>
</figure>

其中另一本散文集的扉页上写着：「一九八七年腊月，购于杭州清河坊，夜雪初霁。」字迹清瘦，墨色微淡。想来当年买书的人，或许也曾在一个相似的冬日傍晚，捧着热茶读过这几页文字。离开旧书店时雨已经停了，巷口路灯刚亮起，湿漉漉的石板路映着暖黄的光，手里拎着牛皮纸袋，忽然觉得这一年的忙碌都落了地。`,
      interaction: {
        slug: 'jiangnan-winter-rain',
        likes: ['周牧', '林清', '沈微', '苏墨', 'Alex'],
        dislikes: ['松先生'],
        comments: [
          {
            id: 'cmt_seed_5',
            author: '周牧',
            content: '清河坊那几家旧书铺如今大多不在了，难得还能淘到八十年代的印本。',
            createdAt: '2026-12-12T18:10:00+08:00',
          },
          {
            id: 'cmt_seed_6',
            author: '沈微',
            content: '读到“夜雪初霁”那句，一下子有了画面感。',
            createdAt: '2026-12-13T10:05:00+08:00',
          },
        ],
      } satisfies PostInteraction,
    },
    {
      fileName: '2026-11-30-winter-night-rain-audio.md',
      id: '20261130-audio',
      slug: 'winter-night-rain-audio',
      skill: 'audio',
      createdAt: '2026-11-30T23:15:00+08:00',
      tags: ['随想', '日常'],
      title: '冬夜檐雨与口述随想',
      media: [
        {
          type: 'audio' as const,
          src: '/media/2026/11/night-rain.m4a',
          title: '冬夜檐雨与口述随想',
          duration: 18,
          peaks: [
            30, 48, 68, 42, 82, 55, 34, 74, 90, 60, 38, 52, 85, 64, 44, 28, 70, 92, 58, 36, 76, 62,
            40, 84, 50, 32, 66, 88, 46, 72, 54, 30, 78, 60, 42, 86, 52, 36, 68, 48, 74, 40, 56, 28,
          ],
        },
      ],
      markdown:
        '夜里十一点雨又密了起来。把台灯调暗，录了一段窗外檐水滴落青石的动静，顺便口述几句白日里没来得及写完的念头。',
      interaction: {
        slug: 'winter-night-rain-audio',
        likes: ['沈微', '林清', '周牧'],
        dislikes: [],
        comments: [
          {
            id: 'cmt_seed_7',
            author: '沈微',
            content: '雨滴落在青石上的声音真静，听着像回到了江南的冬夜。',
            createdAt: '2026-12-01T08:40:00+08:00',
          },
        ],
      } satisfies PostInteraction,
    },
    {
      fileName: '2026-11-28-morning-lake-mist.md',
      id: '20261128-video',
      slug: 'morning-lake-mist',
      skill: 'video',
      createdAt: '2026-11-28T07:05:00+08:00',
      tags: ['光影', '随想', '器物'],
      media: [
        {
          type: 'video' as const,
          src: '/media/2026/11/morning-lake.mp4',
          poster: '/media/2026/12/image_7.png',
          alt: '清晨薄雾中的山湖与木船',
          duration: 6,
          width: 1280,
          height: 720,
        },
      ],
      markdown:
        '清晨六点半的湖面，雾气还没散尽，远处的木船几乎融进水天里。录了片刻清晨的风声与橹声。',
      interaction: {
        slug: 'morning-lake-mist',
        likes: ['周牧', '林清', '苏墨', 'Alex'],
        dislikes: [],
        comments: [],
      } satisfies PostInteraction,
    },
  ];

  const existingPosts = (await fs.readdir(DATA_PATHS.postsDir)).filter((f) => f.endsWith('.md'));
  if (existingPosts.length === 0) {
    for (const post of seedPosts) {
      const mdContent = serializePostMarkdown({
        id: post.id,
        slug: post.slug,
        skill: post.skill,
        visibility: (post as any).visibility,
        createdAt: post.createdAt,
        updatedAt: post.createdAt,
        tags: post.tags,
        title: post.title,
        excerpt: post.excerpt,
        location: post.location,
        readTimeMinutes: post.readTimeMinutes,
        media: post.media,
        markdown: post.markdown,
      });
      await atomicWriteFile(path.join(DATA_PATHS.postsDir, post.fileName), mdContent);
      await atomicWriteJson(
        path.join(DATA_PATHS.interactionsDir, `${post.slug}.json`),
        post.interaction
      );
    }
  }

  await atomicWriteFile(DATA_PATHS.seedMarkerFile, new Date().toISOString() + '\n');
}
