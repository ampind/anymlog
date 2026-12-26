import chokidar, { type FSWatcher } from 'chokidar';
import { DATA_PATHS } from '../env';
import { loadAllInteractionsFromDisk } from './interactions-repo';
import { loadAllPostsFromDisk } from './posts-repo';
import { ensureSeedData } from './seed';
import { DEFAULT_DISPLAY_CONFIG, loadAllSkillsFromDisk } from './skills-repo';
import type { PostInteraction, PostItem, SkillDefinition } from './types';

export interface ActiveTagStat {
  tag: string;
  count: number;
  latestPostAt: string;
}

export interface MonthArchiveStat {
  yearMonth: string; // e.g. "2026-12"
  label: string; // e.g. "2026年12月"
  dividerLabel: string; // e.g. "2026 · 12"
  count: number;
}

export interface HydratedPostView {
  post: PostItem;
  skillDef: SkillDefinition;
  interaction: PostInteraction;
}

class MemoryIndexEngine {
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private rebuildRunning: Promise<void> | null = null;
  private rebuildQueued = false;
  private watcher: FSWatcher | null = null;
  private reloadTimer: NodeJS.Timeout | null = null;

  private posts: PostItem[] = [];
  private postsBySlug = new Map<string, PostItem>();
  private backlinksBySlug = new Map<string, Set<string>>();
  private publicMediaSrcs = new Set<string>();
  private privateMediaSrcs = new Set<string>();
  private skills: SkillDefinition[] = [];
  private skillsBySlug = new Map<string, SkillDefinition>();
  private interactionsBySlug = new Map<string, PostInteraction>();
  private activeTags: ActiveTagStat[] = [];
  private monthArchives: MonthArchiveStat[] = [];

  async ensureReady(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        await ensureSeedData();
        await this.rebuildAll();
        this.startWatcher();
        this.initialized = true;
      } catch (err) {
        this.initPromise = null;
        throw err;
      }
    })();

    return this.initPromise;
  }

  async rebuildAll(): Promise<void> {
    if (this.rebuildRunning) {
      this.rebuildQueued = true;
      await this.rebuildRunning;
      if (this.rebuildRunning) {
        await this.rebuildRunning;
      }
      return;
    }

    const runLoop = async () => {
      do {
        this.rebuildQueued = false;
        await this.rebuildSnapshot();
      } while (this.rebuildQueued);
    };

    this.rebuildRunning = runLoop().finally(() => {
      this.rebuildRunning = null;
    });

    return this.rebuildRunning;
  }

  private async rebuildSnapshot(): Promise<void> {
    const [posts, skills, interactions] = await Promise.all([
      loadAllPostsFromDisk(),
      loadAllSkillsFromDisk(),
      loadAllInteractionsFromDisk(),
    ]);

    const nextPublicMedia = new Set<string>();
    const nextPrivateMedia = new Set<string>();
    const inlineMediaRe = /\/media\/[^\s)"'<>]+/g;

    for (const post of posts) {
      const targetSet = post.visibility === 'private' ? nextPrivateMedia : nextPublicMedia;
      for (const m of post.media || []) {
        if (m.src) targetSet.add(m.src.split('?')[0]);
        if (m.poster) targetSet.add(m.poster.split('?')[0]);
      }
      const inlineHits = post.markdown.match(inlineMediaRe) || [];
      for (const hit of inlineHits) {
        targetSet.add(hit.split('?')[0]);
      }
    }

    this.posts = posts;
    this.postsBySlug = new Map(posts.map((p) => [p.slug, p]));
    this.publicMediaSrcs = nextPublicMedia;
    this.privateMediaSrcs = nextPrivateMedia;
    this.backlinksBySlug = new Map();
    for (const post of posts) {
      for (const targetSlug of post.related || []) {
        if (!targetSlug || targetSlug === post.slug || !this.postsBySlug.has(targetSlug)) continue;
        let refs = this.backlinksBySlug.get(targetSlug);
        if (!refs) {
          refs = new Set();
          this.backlinksBySlug.set(targetSlug, refs);
        }
        refs.add(post.slug);
      }
    }
    this.skills = skills;
    this.skillsBySlug = new Map(skills.map((s) => [s.slug, s]));
    this.interactionsBySlug = interactions;

    // 1. Active tags sorted by latestPostAt DESC
    const tagMap = new Map<string, { count: number; latestMs: number; latestIso: string }>();
    for (const post of posts) {
      const ms = new Date(post.createdAt).getTime();
      for (const rawTag of post.tags) {
        const tag = rawTag.trim();
        if (!tag) continue;
        const curr = tagMap.get(tag);
        if (!curr) {
          tagMap.set(tag, { count: 1, latestMs: ms, latestIso: post.createdAt });
        } else {
          curr.count += 1;
          if (ms > curr.latestMs) {
            curr.latestMs = ms;
            curr.latestIso = post.createdAt;
          }
        }
      }
    }
    this.activeTags = Array.from(tagMap.entries())
      .map(([tag, stat]) => ({
        tag,
        count: stat.count,
        latestPostAt: stat.latestIso,
      }))
      .sort((a, b) => new Date(b.latestPostAt).getTime() - new Date(a.latestPostAt).getTime());

    // 2. Month archives sorted DESC (only months with posts)
    const monthMap = new Map<string, number>();
    for (const post of posts) {
      monthMap.set(post.yearMonth, (monthMap.get(post.yearMonth) || 0) + 1);
    }
    this.monthArchives = Array.from(monthMap.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([ym, count]) => {
        const [y, m] = ym.split('-');
        return {
          yearMonth: ym,
          label: `${y}年${m}月`,
          dividerLabel: `${y} · ${m}`,
          count,
        };
      });
  }

  private startWatcher(): void {
    if (this.watcher || process.env.DISABLE_FS_WATCH === '1') return;
    try {
      this.watcher = chokidar.watch(
        [DATA_PATHS.postsDir, DATA_PATHS.skillsDir, DATA_PATHS.interactionsDir],
        {
          ignoreInitial: true,
          ignored: /(^|[/\\])\.tmp-/,
          awaitWriteFinish: { stabilityThreshold: 80, pollInterval: 30 },
        }
      );
      const scheduleRebuild = () => {
        if (this.reloadTimer) clearTimeout(this.reloadTimer);
        this.reloadTimer = setTimeout(() => {
          this.rebuildAll().catch(() => {});
        }, 60);
      };
      this.watcher.on('add', scheduleRebuild);
      this.watcher.on('change', scheduleRebuild);
      this.watcher.on('unlink', scheduleRebuild);
    } catch {
      // Ignore watcher failure in restricted test containers
    }
  }

  private resolveSkill(slug: string): SkillDefinition {
    return (
      this.skillsBySlug.get(slug) ||
      this.skillsBySlug.get('moment') || {
        name: slug || '短图文',
        slug: slug || 'moment',
        subtitle: '无框流式',
        description: '',
        display: DEFAULT_DISPLAY_CONFIG,
        instructions: '',
        rawContent: '',
      }
    );
  }

  private resolveInteraction(slug: string): PostInteraction {
    return (
      this.interactionsBySlug.get(slug) || {
        slug,
        likes: [],
        dislikes: [],
        comments: [],
      }
    );
  }

  isRestrictedPrivateMedia(mediaSrc: string): boolean {
    const clean = (mediaSrc || '').split('?')[0];
    if (!clean) return false;
    return this.privateMediaSrcs.has(clean) && !this.publicMediaSrcs.has(clean);
  }

  isPublicPostMedia(mediaSrc: string): boolean {
    const clean = (mediaSrc || '').split('?')[0];
    return Boolean(clean && this.publicMediaSrcs.has(clean));
  }

  async getAllPostsHydrated(filter?: {
    tag?: string;
    skill?: string;
    yearMonth?: string;
    includePrivate?: boolean;
    visibility?: 'all' | 'public' | 'private';
  }): Promise<HydratedPostView[]> {
    await this.ensureReady();
    const allowPrivate = filter?.includePrivate ?? false;
    let list = allowPrivate ? this.posts : this.posts.filter((p) => p.visibility !== 'private');

    if (filter?.visibility && filter.visibility !== 'all') {
      list = list.filter((p) => p.visibility === filter.visibility);
    }
    if (filter?.tag && filter.tag !== 'all') {
      list = list.filter((p) => p.tags.includes(filter.tag!));
    }
    if (filter?.skill && filter.skill !== 'all') {
      list = list.filter((p) => p.skill === filter.skill);
    }
    if (filter?.yearMonth) {
      list = list.filter((p) => p.yearMonth === filter.yearMonth);
    }

    return list.map((post) => ({
      post,
      skillDef: this.resolveSkill(post.skill),
      interaction: this.resolveInteraction(post.slug),
    }));
  }

  async getPostBySlugHydrated(
    slug: string,
    options?: { includePrivate?: boolean }
  ): Promise<HydratedPostView | null> {
    await this.ensureReady();
    const post = this.postsBySlug.get(slug);
    if (!post) return null;
    if (post.visibility === 'private' && !options?.includePrivate) {
      return null;
    }
    return {
      post,
      skillDef: this.resolveSkill(post.skill),
      interaction: this.resolveInteraction(post.slug),
    };
  }

  async getRelatedPosts(
    slug: string,
    options?: { includePrivate?: boolean; limit?: number }
  ): Promise<PostItem[]> {
    await this.ensureReady();
    const current = this.postsBySlug.get(slug);
    if (!current) return [];
    const allowPrivate = options?.includePrivate ?? false;
    const limit = options?.limit ?? 4;

    const candidateSlugs = new Set<string>();
    for (const s of current.related || []) {
      if (s && s !== slug) candidateSlugs.add(s);
    }
    for (const s of this.backlinksBySlug.get(slug) || []) {
      if (s && s !== slug) candidateSlugs.add(s);
    }

    const resolved: PostItem[] = [];
    for (const relSlug of candidateSlugs) {
      const target = this.postsBySlug.get(relSlug);
      if (!target) continue;
      if (target.visibility === 'private' && !allowPrivate) continue;
      resolved.push(target);
    }

    resolved.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return resolved.slice(0, limit);
  }

  async getRelatedPostsHydrated(
    slug: string,
    options?: { includePrivate?: boolean; limit?: number }
  ): Promise<HydratedPostView[]> {
    const posts = await this.getRelatedPosts(slug, options);
    return posts.map((post) => ({
      post,
      skillDef: this.resolveSkill(post.skill),
      interaction: this.resolveInteraction(post.slug),
    }));
  }

  async verifyExistingSlugs(slugs: string[], excludeSlug?: string | null): Promise<{
    kept: string[];
    dropped: string[];
  }> {
    await this.ensureReady();
    const kept: string[] = [];
    const dropped: string[] = [];
    const seen = new Set<string>();
    for (const raw of slugs) {
      const s = String(raw || '').trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      if (s === excludeSlug || !this.postsBySlug.has(s)) {
        dropped.push(s);
      } else {
        kept.push(s);
      }
    }
    return { kept: kept.slice(0, 4), dropped };
  }

  async findCandidateRelatedPosts(
    queryText: string,
    tags: string[] = [],
    options?: { excludeSlug?: string | null; limit?: number }
  ): Promise<PostItem[]> {
    await this.ensureReady();
    const limit = options?.limit ?? 6;
    const excludeSlug = options?.excludeSlug || null;
    const lowerText = queryText.toLowerCase();
    const tagSet = new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean));

    // Extract English words (>=2 chars) + Chinese bigrams for zero-dependency recall
    const tokens = new Set<string>();
    for (const m of lowerText.match(/[a-z0-9]{2,}/g) || []) {
      tokens.add(m);
    }
    for (const run of queryText.match(/[\u4e00-\u9fa5]{2,}/g) || []) {
      for (let i = 0; i < run.length - 1 && tokens.size < 60; i++) {
        tokens.add(run.slice(i, i + 2));
      }
    }

    const scored: Array<{ post: PostItem; score: number }> = [];
    for (const post of this.posts) {
      if (post.slug === excludeSlug) continue;
      let score = 0;
      for (const t of post.tags) {
        if (tagSet.has(t.toLowerCase())) score += 4;
      }
      const titleLower = (post.title || '').toLowerCase();
      const excerptLower = (post.excerpt || '').toLowerCase();
      const bodyLower = post.plainText.toLowerCase();
      for (const tok of tokens) {
        if (titleLower.includes(tok)) score += 3;
        else if (excerptLower.includes(tok)) score += 2;
        else if (bodyLower.includes(tok)) score += 1;
      }
      if (score > 0) scored.push({ post, score });
    }

    scored.sort(
      (a, b) =>
        b.score - a.score ||
        new Date(b.post.createdAt).getTime() - new Date(a.post.createdAt).getTime()
    );
    return scored.slice(0, limit).map((s) => s.post);
  }

  async searchPosts(
    query: string,
    options?: { includePrivate?: boolean }
  ): Promise<HydratedPostView[]> {
    await this.ensureReady();
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const allowPrivate = options?.includePrivate ?? false;
    const baseList = allowPrivate
      ? this.posts
      : this.posts.filter((p) => p.visibility !== 'private');

    const terms = q.split(/\s+/).filter(Boolean);
    const matched = baseList.filter((post) => {
      const haystack = [
        post.title || '',
        post.excerpt || '',
        post.plainText,
        post.location || '',
        post.quoteSource || '',
        post.tags.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });

    return matched.map((post) => ({
      post,
      skillDef: this.resolveSkill(post.skill),
      interaction: this.resolveInteraction(post.slug),
    }));
  }

  async getSkills(): Promise<SkillDefinition[]> {
    await this.ensureReady();
    return this.skills;
  }

  async getSkillBySlug(slug: string): Promise<SkillDefinition | null> {
    await this.ensureReady();
    return this.skillsBySlug.get(slug) || null;
  }

  async getActiveTags(options?: { includePrivate?: boolean }): Promise<ActiveTagStat[]> {
    await this.ensureReady();
    if (options?.includePrivate) {
      return this.activeTags;
    }
    const publicPosts = this.posts.filter((p) => p.visibility !== 'private');
    const tagMap = new Map<string, { count: number; latestMs: number; latestIso: string }>();
    for (const post of publicPosts) {
      const ms = new Date(post.createdAt).getTime();
      for (const rawTag of post.tags) {
        const tag = rawTag.trim();
        if (!tag) continue;
        const curr = tagMap.get(tag);
        if (!curr) {
          tagMap.set(tag, { count: 1, latestMs: ms, latestIso: post.createdAt });
        } else {
          curr.count += 1;
          if (ms > curr.latestMs) {
            curr.latestMs = ms;
            curr.latestIso = post.createdAt;
          }
        }
      }
    }
    return Array.from(tagMap.entries())
      .map(([tag, stat]) => ({ tag, count: stat.count, latestPostAt: stat.latestIso }))
      .sort((a, b) => new Date(b.latestPostAt).getTime() - new Date(a.latestPostAt).getTime());
  }

  async getMonthArchives(options?: { includePrivate?: boolean }): Promise<MonthArchiveStat[]> {
    await this.ensureReady();
    if (options?.includePrivate) {
      return this.monthArchives;
    }
    const publicPosts = this.posts.filter((p) => p.visibility !== 'private');
    const monthMap = new Map<string, number>();
    for (const post of publicPosts) {
      monthMap.set(post.yearMonth, (monthMap.get(post.yearMonth) || 0) + 1);
    }
    return Array.from(monthMap.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([ym, count]) => {
        const [y, m] = ym.split('-');
        return {
          yearMonth: ym,
          label: `${y}年${m}月`,
          dividerLabel: `${y} · ${m}`,
          count,
        };
      });
  }

  async getLatestComments(limit = 10): Promise<
    Array<{
      postSlug: string;
      postTitle: string;
      postSkill: string;
      comment: PostInteraction['comments'][number];
    }>
  > {
    await this.ensureReady();
    const all: Array<{
      postSlug: string;
      postTitle: string;
      postSkill: string;
      comment: PostInteraction['comments'][number];
    }> = [];

    for (const post of this.posts) {
      const inter = this.resolveInteraction(post.slug);
      const label =
        post.title ||
        post.plainText.slice(0, 14) + (post.plainText.length > 14 ? '…' : '') ||
        post.slug;
      for (const c of inter.comments) {
        all.push({
          postSlug: post.slug,
          postTitle: label,
          postSkill: post.skill,
          comment: c,
        });
      }
    }

    all.sort(
      (a, b) => new Date(b.comment.createdAt).getTime() - new Date(a.comment.createdAt).getTime()
    );
    return all.slice(0, limit);
  }
}

export const indexEngine = new MemoryIndexEngine();
