import { renderUserBubbleMediaHtml } from './studio-publish-helpers';
import { renderAgentMarkdownHtml } from './studio-chat-markdown';

export const ACTIVE_SESSION_KEY = 'mr_song_studio_active_session';
export function getDefaultChatPlaceholder(): string {
  const loc = typeof window !== 'undefined' ? (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ : 'zh-CN';
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
  if (isMobile) {
    if (loc === 'en') return 'Share a thought, link, or photo…';
    if (loc === 'zh-TW') return '聊聊想法、貼連結或傳圖…';
    return '聊聊想法、发链接或传图…';
  }
  if (loc === 'en') return 'Chat with the assistant, paste screenshots, or drop files (max 20MB)...';
  if (loc === 'zh-TW') return '和助手聊聊想法、直接貼上截圖，或拖入附件（最大 20MB）...';
  return '和助手聊聊想法、直接粘贴截图，或拖入附件（最大 20MB）...';
}
export const DEFAULT_CHAT_PLACEHOLDER = '和助手聊聊想法、直接粘贴截图，或拖入附件（最大 20MB）...';
export const PUBLISHED_CHAT_PLACEHOLDER = '继续输入即可开启一篇新随想…';

export interface DraftPublishedMetaClient {
  slug: string;
  url: string;
  title?: string;
  visibility: 'public' | 'private';
  isUpdate?: boolean;
  publishedAt: string;
}

export interface DraftSessionSummaryClient {
  sessionId: string;
  title: string;
  messageCount: number;
  latestVersion: string | null;
  skill: string | null;
  visibility: 'public' | 'private';
  isEditing: boolean;
  updatedAt: string;
}

export interface ChatTurnMessageClient {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  media?: Array<any>;
  draftVersion?: string;
  skillUsed?: string;
  publishedPost?: DraftPublishedMetaClient;
  createdAt: string;
}

export interface DraftSessionClient {
  sessionId: string;
  editingSlug?: string | null;
  messages: ChatTurnMessageClient[];
  drafts: Record<string, any>;
  latestVersion?: string | null;
  published?: DraftPublishedMetaClient | null;
  updatedAt: string;
}

export function createSessionId(): string {
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function getSavedSessionId(): string {
  try {
    return (window.localStorage.getItem(ACTIVE_SESSION_KEY) || '').trim();
  } catch (err) {
    console.warn('localStorage read failed:', err);
    return '';
  }
}

export function saveActiveSessionId(sessionId: string): void {
  try {
    window.localStorage.setItem(ACTIVE_SESSION_KEY, sessionId);
  } catch (err) {
    console.warn('localStorage write failed:', err);
  }
}

export function clearSavedSessionId(): void {
  try {
    window.localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch (err) {
    console.warn('localStorage remove failed:', err);
  }
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  const d = new Date(ts);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (diffSec < 172800 && d.getDate() !== now.getDate()) {
    return `昨天 ${hh}:${mm}`;
  }
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

function dsl(zhCn: string, zhTw: string, en: string): string {
  const loc = typeof window !== 'undefined' ? (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ : 'zh-CN';
  if (loc === 'en') return en;
  if (loc === 'zh-TW') return zhTw;
  return zhCn;
}

export function getWelcomeBubbleHtml(isReset = false): string {
  const text = isReset
    ? dsl(
        '已开启新对话，请随时发送随想草稿或上传媒体素材。',
        '已開啟新對話，請隨時發送隨想草稿或上傳媒體素材。',
        'Started a new chat. Send your notes, links, or drop media attachments anytime.'
      )
    : dsl(
        '今天想记下些什么？直接发几句随想、拖入照片/音视频，或点下方麦克风口述一段录音皆可。我会为您自动匹配合适的 <span class="text-primary font-medium">Skill</span> 与既有 <span class="text-primary font-medium">#标签</span> 并生成预览卡片。',
        '今天想記下些什麼？直接發幾句隨想、拖入照片/影音，或點下方麥克風口述一段錄音皆可。我會為您自動配對合適的 <span class="text-primary font-medium">Skill</span> 與既有 <span class="text-primary font-medium">#標籤</span> 並產生預覽卡片。',
        'What is on your mind today? Send rough notes, drop photos/audio/video, or record a voice note — I will match the right <span class="text-primary font-medium">Skill</span> &amp; <span class="text-primary font-medium">#tags</span> and draft a live preview card.'
      );
  return `<div class="flex flex-col items-start gap-gutter-xs"><span class="font-body text-label-md text-primary">${dsl('AI 助手', 'AI 助手', 'AI Assistant')}</span><div class="max-w-xl bg-surface-container-low rounded-lg p-gutter-md flex flex-col gap-gutter-sm"><p class="font-body text-body-md text-on-surface leading-relaxed">${text}</p></div></div>`;
}

export function createDraftCardButton(
  d: any,
  onOpenDraft: (version: string) => void
): HTMLButtonElement {
  const isPriv = d.visibility === 'private';
  const draftBtn = document.createElement('button');
  draftBtn.type = 'button';
  draftBtn.className =
    'btn-open-draft w-full text-left bg-surface-container-lowest hover:border-primary/60 border border-outline-variant rounded-[6px] px-3.5 py-2.5 transition-colors flex items-center justify-between gap-gutter-sm';
  const labelTitle = (d.title || '').trim() || (d.markdown || '').replace(/\s+/g, ' ').slice(0, 20) + '…';
  const skillBadge = isPriv ? dsl('私密草稿', '私密草稿', 'Private Draft') : d.skillLabel || d.skill || dsl('草稿', '草稿', 'Draft');
  const badgeCls = isPriv
    ? 'px-1.5 py-0.5 rounded bg-tertiary-container text-accent font-body text-[11px] shrink-0'
    : 'px-1.5 py-0.5 rounded bg-surface-container-low text-on-surface-variant font-body text-[11px] shrink-0';
  const tagsHtml = (d.tags || [])
    .slice(0, 3)
    .map((t: string) => `#${escapeHtml(t)}`)
    .join(' ');
  draftBtn.innerHTML = `<span class="flex flex-col gap-1 min-w-0 flex-1"><span class="flex items-center gap-1.5 min-w-0"><span class="${badgeCls}">${escapeHtml(skillBadge)}</span><span class="font-body text-[12px] text-on-surface-variant truncate">${tagsHtml}</span></span><span class="font-headline text-[14px] text-on-surface truncate">${escapeHtml(labelTitle)}</span></span><span class="font-body text-label-md text-primary shrink-0">${dsl('预览与发布 ›', '預覽與發布 ›', 'Preview & Publish ›')}</span>`;
  draftBtn.addEventListener('click', () => onOpenDraft(d.version));
  return draftBtn;
}

export function createPublishedReceiptRow(msg: ChatTurnMessageClient): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'flex flex-col items-start gap-gutter-xs w-full';
  const meta = msg.publishedPost;
  const isPrivate = meta?.visibility === 'private';
  const cardCls = isPrivate
    ? 'w-full max-w-xl rounded-[6px] bg-tertiary-container/45 border border-accent/30 px-3.5 py-3 flex flex-col gap-2'
    : 'w-full max-w-xl rounded-[6px] bg-secondary-container/35 border border-primary/25 px-3.5 py-3 flex flex-col gap-2';
  const badgeCls = isPrivate
    ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded bg-accent text-on-primary font-body text-[11px] font-medium shrink-0'
    : 'inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary text-on-primary font-body text-[11px] font-medium shrink-0';
  const badgeText = meta?.isUpdate
    ? dsl('✓ 已更新', '✓ 已更新', '✓ Updated')
    : isPrivate
      ? dsl('已私密归档', '已私密歸檔', 'Saved Privately')
      : dsl('✓ 已发布', '✓ 已發布', '✓ Published');
  const titleText = (meta?.title || '').trim() || meta?.slug || dsl('已发布记录', '已發布記錄', 'Published Post');
  const linkHtml = meta?.url
    ? `<a href="${escapeHtml(meta.url)}" target="_blank" rel="noopener" class="font-body text-label-md text-primary font-medium underline underline-offset-2 shrink-0">${dsl('查看文章 ↗', '查看文章 ↗', 'View Post ↗')}</a>`
    : '';
  row.innerHTML = `<span class="font-body text-label-md text-primary">${dsl('AI 助手', 'AI 助手', 'AI Assistant')}</span><div class="${cardCls}"><div class="flex flex-wrap items-center gap-2"><span class="${badgeCls}">${badgeText}</span><span class="font-body text-[13px] text-on-surface-variant">${escapeHtml(msg.text)}</span></div><div class="flex items-center justify-between gap-gutter-sm pt-0.5"><span class="font-headline text-[14px] text-on-surface truncate min-w-0">${escapeHtml(titleText)}</span>${linkHtml}</div></div>`;
  return row;
}

export function renderSessionHistoryToStream(
  chatStream: HTMLElement,
  session: DraftSessionClient,
  draftVersions: Record<string, any>,
  onOpenDraft: (version: string) => void
): void {
  Object.keys(draftVersions).forEach((k) => delete draftVersions[k]);
  Object.entries(session.drafts || {}).forEach(([ver, draft]) => {
    draftVersions[ver] = draft;
  });

  chatStream.replaceChildren();
  if (!session.messages || session.messages.length === 0) {
    chatStream.innerHTML = getWelcomeBubbleHtml(false);
    return;
  }

  for (const m of session.messages) {
    if (m.role === 'user') {
      const userRow = document.createElement('div');
      userRow.className = 'flex flex-col items-end gap-gutter-xs';
      const mediaHtml = renderUserBubbleMediaHtml(m.media || []);
      userRow.innerHTML = `<span class="font-body text-label-md text-on-surface-variant">${dsl('我', '我', 'Me')}</span><div class="max-w-xl bg-secondary-container text-on-secondary-container selection:bg-primary selection:text-on-primary rounded-lg p-gutter-md flex flex-col gap-gutter-sm">${mediaHtml}<p class="font-body text-body-md leading-relaxed whitespace-pre-wrap selection:bg-primary selection:text-on-primary"></p></div>`;
      const p = userRow.querySelector('p');
      if (p) p.textContent = m.text || dsl('（发送了媒体素材）', '（傳送了媒體素材）', '(Media attached)');
      chatStream.appendChild(userRow);
      continue;
    }

    if (m.publishedPost) {
      chatStream.appendChild(createPublishedReceiptRow(m));
      continue;
    }

    const agentRow = document.createElement('div');
    agentRow.className = 'flex flex-col items-start gap-gutter-xs';
    agentRow.innerHTML = `<span class="font-body text-label-md text-primary">${dsl('AI 助手', 'AI 助手', 'AI Assistant')}</span><div class="agent-card max-w-xl bg-surface-container-low rounded-lg p-gutter-md flex flex-col gap-gutter-md"><div class="agent-text agent-markdown font-body text-body-md text-on-surface leading-relaxed"></div></div>`;
    const textEl = agentRow.querySelector('.agent-text');
    const cardEl = agentRow.querySelector('.agent-card');
    if (textEl) textEl.innerHTML = renderAgentMarkdownHtml(m.text || '');
    if (m.draftVersion && draftVersions[m.draftVersion] && cardEl) {
      cardEl.appendChild(createDraftCardButton(draftVersions[m.draftVersion], onOpenDraft));
    }
    chatStream.appendChild(agentRow);
  }
  chatStream.scrollTo({ top: chatStream.scrollHeight });
}

export async function animateClearChatStream(chatStream: HTMLElement): Promise<void> {
  const children = Array.from(chatStream.children) as HTMLElement[];
  if (children.length === 0) return;
  children.forEach((el) => {
    el.style.transition = 'opacity 220ms ease, transform 220ms ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(-18px)';
  });
  await new Promise((resolve) => window.setTimeout(resolve, 230));
  chatStream.replaceChildren();
}

export interface DraftSessionsController {
  getSessionId: () => string;
  isPublished: () => boolean;
  hasUnpublished: () => boolean;
  setStreaming: (streaming: boolean) => void;
  refreshList: () => Promise<void>;
  restoreInitialSession: () => Promise<void>;
  markPublishedUI: (receiptMessage: ChatTurnMessageClient) => Promise<void>;
  transitionFromPublishedForNewPost: () => Promise<string>;
  startFreshChat: () => Promise<void>;
  discardCurrentSession: () => Promise<boolean>;
  handlePostDeleted: (slug: string) => Promise<void>;
}

export function initDraftSessionsController(opts: {
  chatStream: HTMLElement;
  chatInput: HTMLInputElement | HTMLTextAreaElement | null;
  previewDrawer: HTMLElement | null;
  draftVersions: Record<string, any>;
  getSkillLabel: (slug: string | null) => string;
  onOpenDraft: (version: string) => void;
  onResetLocalState: () => void;
}): DraftSessionsController {
  const triggerBtn = document.getElementById('btn-draft-sessions') as HTMLButtonElement | null;
  const triggerDot = document.getElementById('draft-sessions-dot');
  const triggerCount = document.getElementById('draft-sessions-count');
  const popover = document.getElementById('draft-sessions-popover');
  const listEl = document.getElementById('draft-sessions-list');
  const clearAllBtn = document.getElementById('btn-clear-draft-sessions') as HTMLButtonElement | null;

  let currentSessionId = getSavedSessionId() || createSessionId();
  let currentPublished = false;
  let currentPublishedSlug: string | null = null;
  let isStreaming = false;
  let sessionsCache: DraftSessionSummaryClient[] = [];

  const discardHeaderBtn = document.getElementById('btn-discard-draft') as HTMLButtonElement | null;

  function hasUnpublished(): boolean {
    if (currentPublished) return false;
    return (
      sessionsCache.some((s) => s.sessionId === currentSessionId) ||
      Object.keys(opts.draftVersions).length > 0
    );
  }

  function syncPlaceholderAndDot() {
    if (opts.chatInput) {
      opts.chatInput.placeholder = currentPublished
        ? PUBLISHED_CHAT_PLACEHOLDER
        : getDefaultChatPlaceholder();
    }
    const isSavedUnpublished = sessionsCache.some((s) => s.sessionId === currentSessionId);
    const canDiscard = hasUnpublished();
    if (triggerDot) {
      triggerDot.hidden = !isSavedUnpublished;
    }
    if (triggerCount) {
      triggerCount.textContent = sessionsCache.length > 0 ? `(${sessionsCache.length})` : '';
    }
    if (clearAllBtn) {
      clearAllBtn.hidden = sessionsCache.length === 0;
    }
    if (discardHeaderBtn) discardHeaderBtn.hidden = !canDiscard;
  }

  function closePopover() {
    if (!popover || !triggerBtn) return;
    popover.hidden = true;
    triggerBtn.setAttribute('aria-expanded', 'false');
    triggerBtn.classList.remove('border-primary', 'text-primary');
  }

  async function deleteRemoteQuietly(sessionId: string): Promise<void> {
    if (!sessionId) return;
    try {
      await fetch(`/api/studio/agent/chat?sessionId=${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
      });
    } catch (err) {
      console.warn('Delete draft session failed:', err);
    }
  }

  function renderPopoverList() {
    if (!listEl) return;
    listEl.replaceChildren();
    if (sessionsCache.length === 0) {
      listEl.innerHTML = `<div class="py-gutter-xl px-gutter-md text-center font-body text-body-sm text-on-surface-variant">暂无未完成的草稿会话</div>`;
      syncPlaceholderAndDot();
      return;
    }

    sessionsCache.forEach((item) => {
      const isActive = item.sessionId === currentSessionId && !currentPublished;
      const row = document.createElement('div');
      row.className = `group px-gutter-md py-gutter-sm flex items-start justify-between gap-gutter-sm hover:bg-surface-container-low transition-colors cursor-pointer ${
        isActive ? 'bg-surface-container-low/60' : ''
      }`;

      const badges: string[] = [];
      if (isActive) {
        badges.push(
          `<span class="inline-flex items-center gap-1 font-body text-[11px] text-primary shrink-0"><span class="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true"></span>当前</span>`
        );
      } else if (item.latestVersion) {
        const skillName = opts.getSkillLabel(item.skill);
        badges.push(
          `<span class="px-1.5 py-0.5 rounded-sm bg-surface-container font-mono text-[11px] text-on-surface-variant shrink-0">${escapeHtml(item.latestVersion)} · ${escapeHtml(skillName)}</span>`
        );
      } else {
        badges.push(
          `<span class="px-1.5 py-0.5 rounded-sm bg-surface-container font-body text-[11px] text-on-surface-variant shrink-0">对话中</span>`
        );
      }
      if (item.isEditing) {
        badges.push(
          `<span class="px-1.5 py-0.5 rounded-sm bg-surface-container font-body text-[11px] text-on-surface-variant shrink-0">改稿</span>`
        );
      }
      if (item.visibility === 'private') {
        badges.push(
          `<span class="px-1.5 py-0.5 rounded-sm border border-accent/40 font-body text-[11px] text-accent shrink-0">私密</span>`
        );
      }

      row.innerHTML = `
        <div class="flex flex-col gap-0.5 min-w-0 flex-1">
          <div class="flex items-center gap-gutter-xs min-w-0">
            <span class="font-body text-body-sm font-medium text-on-surface truncate">${escapeHtml(item.title)}</span>
            ${badges.join('')}
          </div>
          <span class="font-mono text-[11px] text-on-surface-variant tabular-nums">${item.messageCount} 条对话 · ${escapeHtml(formatRelativeTime(item.updatedAt))}</span>
        </div>
        <button type="button" title="删除此草稿会话" aria-label="删除此草稿会话" class="btn-del-draft-session opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-on-surface-variant hover:text-accent transition-all shrink-0">
          <span class="material-symbols-outlined text-[16px]" aria-hidden="true">delete</span>
        </button>
      `;

      row.addEventListener('click', async () => {
        if (isStreaming) return;
        closePopover();
        if (item.sessionId === currentSessionId && !currentPublished) return;
        await switchToSession(item.sessionId);
      });

      row.querySelector('.btn-del-draft-session')?.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        if (isStreaming) return;
        await deleteRemoteQuietly(item.sessionId);
        if (item.sessionId === currentSessionId) {
          clearSavedSessionId();
          currentSessionId = createSessionId();
          currentPublished = false;
          opts.onResetLocalState();
          if (opts.previewDrawer) { opts.previewDrawer.classList.remove('is-open'); opts.previewDrawer.hidden = true; }
          opts.chatStream.innerHTML = getWelcomeBubbleHtml(true);
        }
        await refreshList();
      });

      listEl.appendChild(row);
    });
    syncPlaceholderAndDot();
  }

  async function refreshList(): Promise<void> {
    try {
      const res = await fetch('/api/studio/agent/chat?list=1');
      if (!res.ok) return;
      const data = await res.json();
      if (data.ok && Array.isArray(data.sessions)) {
        sessionsCache = data.sessions;
        renderPopoverList();
      }
    } catch (err) {
      console.warn('Load draft sessions list failed:', err);
    }
  }

  async function switchToSession(targetId: string): Promise<void> {
    // If leaving a published session, remove it from server cleanly
    if (currentPublished && currentSessionId && currentSessionId !== targetId) {
      void deleteRemoteQuietly(currentSessionId);
    }
    try {
      const res = await fetch(`/api/studio/agent/chat?sessionId=${encodeURIComponent(targetId)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (!data.ok || !data.exists || !data.session) {
        await refreshList();
        return;
      }
      const session = data.session as DraftSessionClient;
      currentSessionId = session.sessionId;
      currentPublished = Boolean(session.published);
      currentPublishedSlug = session.published?.slug || null;
      saveActiveSessionId(currentSessionId);
      opts.onResetLocalState();
      if (opts.previewDrawer) { opts.previewDrawer.classList.remove('is-open'); opts.previewDrawer.hidden = true; }
      renderSessionHistoryToStream(opts.chatStream, session, opts.draftVersions, opts.onOpenDraft);
      syncPlaceholderAndDot();
      renderPopoverList();
    } catch (err) {
      console.warn('Switch draft session failed:', err);
    }
  }

  async function restoreInitialSession(): Promise<void> {
    const savedId = getSavedSessionId();
    if (savedId) {
      try {
        const res = await fetch(`/api/studio/agent/chat?sessionId=${encodeURIComponent(savedId)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.ok && data.exists && data.session && (data.session.messages?.length || 0) > 0) {
            const session = data.session as DraftSessionClient;
            currentSessionId = session.sessionId;
            currentPublished = Boolean(session.published);
            currentPublishedSlug = session.published?.slug || null;
            if (opts.previewDrawer) { opts.previewDrawer.classList.remove('is-open'); opts.previewDrawer.hidden = true; }
            renderSessionHistoryToStream(
              opts.chatStream,
              session,
              opts.draftVersions,
              opts.onOpenDraft
            );
          } else {
            clearSavedSessionId();
            currentSessionId = createSessionId();
            currentPublished = false;
          }
        }
      } catch (err) {
        console.warn('Restore draft session failed:', err);
      }
    }
    await refreshList();
  }

  async function markPublishedUI(receiptMessage: ChatTurnMessageClient): Promise<void> {
    currentPublished = true;
    currentPublishedSlug = receiptMessage.publishedPost?.slug || null;
    saveActiveSessionId(currentSessionId);
    opts.chatStream.appendChild(createPublishedReceiptRow(receiptMessage));
    opts.chatStream.scrollTo({ top: opts.chatStream.scrollHeight, behavior: 'smooth' });
    syncPlaceholderAndDot();
    await refreshList();
  }

  async function transitionFromPublishedForNewPost(): Promise<string> {
    const oldPublishedId = currentSessionId;
    if (opts.previewDrawer) { opts.previewDrawer.classList.remove('is-open'); opts.previewDrawer.hidden = true; }
    await animateClearChatStream(opts.chatStream);
    currentSessionId = createSessionId();
    currentPublished = false;
    currentPublishedSlug = null;
    saveActiveSessionId(currentSessionId);
    opts.onResetLocalState();
    syncPlaceholderAndDot();
    void deleteRemoteQuietly(oldPublishedId);
    return currentSessionId;
  }

  async function startFreshChat(): Promise<void> {
    if (isStreaming) return;
    closePopover();
    if (currentPublished && currentSessionId) {
      void deleteRemoteQuietly(currentSessionId);
    }
    currentSessionId = createSessionId();
    currentPublished = false;
    currentPublishedSlug = null;
    clearSavedSessionId();
    opts.onResetLocalState();
    if (opts.previewDrawer) { opts.previewDrawer.classList.remove('is-open'); opts.previewDrawer.hidden = true; }
    opts.chatStream.innerHTML = getWelcomeBubbleHtml(true);
    syncPlaceholderAndDot();
    await refreshList();
    opts.chatInput?.focus();
  }

  async function discardCurrentSession(): Promise<boolean> {
    if (isStreaming) return false;
    closePopover();
    const targetId = currentSessionId;
    const hadContent = hasUnpublished();
    if (targetId && !currentPublished) {
      await deleteRemoteQuietly(targetId);
    }
    currentSessionId = createSessionId();
    currentPublished = false;
    currentPublishedSlug = null;
    clearSavedSessionId();
    opts.onResetLocalState();
    if (opts.previewDrawer) { opts.previewDrawer.classList.remove('is-open'); opts.previewDrawer.hidden = true; }
    opts.chatStream.innerHTML = getWelcomeBubbleHtml(true);
    syncPlaceholderAndDot();
    await refreshList();
    opts.chatInput?.focus();
    return hadContent;
  }

  async function handlePostDeleted(slug: string): Promise<void> {
    if (!slug) return;
    if (currentPublishedSlug === slug) {
      await startFreshChat();
    }
  }

  triggerBtn?.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    if (!popover) return;
    const willOpen = popover.hidden;
    if (willOpen) {
      await refreshList();
      popover.hidden = false;
      triggerBtn.setAttribute('aria-expanded', 'true');
      triggerBtn.classList.add('border-primary', 'text-primary');
    } else {
      closePopover();
    }
  });

  clearAllBtn?.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    if (isStreaming) return;
    if (!window.confirm('确认清空所有未发布的草稿会话？此操作不可撤销（已发布文章不受影响）。')) {
      return;
    }
    try {
      await fetch('/api/studio/agent/chat?clearAll=1', { method: 'DELETE' });
      if (!currentPublished) {
        clearSavedSessionId();
        currentSessionId = createSessionId();
        opts.onResetLocalState();
        if (opts.previewDrawer) { opts.previewDrawer.classList.remove('is-open'); opts.previewDrawer.hidden = true; }
        opts.chatStream.innerHTML = getWelcomeBubbleHtml(true);
      }
      await refreshList();
      closePopover();
    } catch (err) {
      console.warn('Clear all draft sessions failed:', err);
    }
  });

  document.addEventListener('click', (ev) => {
    if (!popover || popover.hidden) return;
    const target = ev.target as Node;
    if (!popover.contains(target) && !triggerBtn?.contains(target)) {
      closePopover();
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && popover && !popover.hidden) {
      closePopover();
    }
  });

  return {
    getSessionId: () => currentSessionId,
    isPublished: () => currentPublished,
    hasUnpublished,
    setStreaming: (streaming: boolean) => {
      isStreaming = streaming;
      if (triggerBtn) triggerBtn.disabled = streaming;
    },
    refreshList,
    restoreInitialSession,
    markPublishedUI,
    transitionFromPublishedForNewPost,
    startFreshChat,
    discardCurrentSession,
    handlePostDeleted,
  };
}
