import { initMobileViewportEngine } from './mobile-viewport';

const PRIMARY_MOBILE_TABS = new Set([
  'view-publish',
  'view-posts',
  'view-guests',
  'view-mobile-more',
]);

const MOBILE_VIEW_TITLES: Record<string, string> = {
  'view-publish': 'AI 创作',
  'view-posts': '内容管理',
  'view-guests': '访客与准入',
  'view-mobile-more': '更多',
  'view-dashboard': '数据概览',
  'view-system-prompt': '全局提示词',
  'view-skills': '内容分类 Skill',
  'view-llm': 'LLM 设置',
  'view-mcp': 'MCP 管理',
  'view-headless-api': 'Headless API',
  'view-site-info': '站点信息',
  'view-appearance': '模板设置',
  'view-studio-path': '后台管理地址',
  'view-password': '密码更新',
  'view-backup': '数据备份与恢复',
};

export function initStudioMobileApp(options: {
  switchView: (viewId: string) => void;
  onLogout: () => Promise<void>;
}) {
  initMobileViewportEngine();

  const backBtn = document.getElementById('btn-mobile-subpage-back');
  const brandEl = document.getElementById('mobile-header-brand');
  const titleEl = document.getElementById('mobile-header-title');
  const publishActionsEl = document.getElementById('mobile-header-publish-actions');
  const tabBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('#studio-mobile-tabbar [data-mobile-tab]')
  );
  const subviewBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('#view-mobile-more [data-mobile-subview]')
  );
  const mobileLogoutBtn = document.getElementById('btn-mobile-more-logout');
  const mobileDraftsBtn = document.getElementById('btn-mobile-drafts-trigger');
  const mobileDraftsLabel = document.getElementById('mobile-drafts-label');
  const mobileNewChatBtn = document.getElementById('btn-mobile-new-chat-trigger');
  const mainScrollEl = document.getElementById('studio-main-workspace');

  // Bind 4 bottom tabs
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.mobileTab;
      if (target) options.switchView(target);
    });
  });

  // Bind "More" sub-pages
  subviewBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.mobileSubView || btn.dataset.mobileSubview;
      if (target) options.switchView(target);
    });
  });

  // Back button from subpage -> returns to More tab
  backBtn?.addEventListener('click', () => {
    options.switchView('view-mobile-more');
  });

  mobileLogoutBtn?.addEventListener('click', () => {
    void options.onLogout();
  });

  // Bridge mobile top-bar publish buttons to existing DraftSessionsDropdown controls
  mobileDraftsBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const popover = document.getElementById('draft-sessions-popover');
    const desktopTrigger = document.getElementById('btn-draft-sessions');
    if (desktopTrigger) {
      desktopTrigger.click();
    } else if (popover) {
      popover.hidden = !popover.hidden;
    }
  });

  mobileNewChatBtn?.addEventListener('click', () => {
    const desktopNewBtn = document.getElementById('btn-new-chat');
    desktopNewBtn?.click();
  });

  // Tap dimmed backdrop behind mobile preview bottom sheet to close it
  document.getElementById('publish-preview-backdrop')?.addEventListener('click', () => {
    document.getElementById('btn-close-drawer')?.click();
  });

  // Sync draft count text from desktop dropdown button into mobile header button
  const desktopCountEl = document.getElementById('draft-sessions-count');
  function syncDraftCountLabel() {
    if (!mobileDraftsLabel) return;
    const raw = (desktopCountEl?.textContent || '').replace(/[()]/g, '').trim();
    const num = Number(raw);
    mobileDraftsLabel.textContent = Number.isFinite(num) && num > 0 ? `草稿箱 ${num}` : '草稿箱';
  }
  syncDraftCountLabel();
  if (desktopCountEl) {
    const obs = new MutationObserver(syncDraftCountLabel);
    obs.observe(desktopCountEl, { childList: true, characterData: true, subtree: true });
  }

  // Sync pending knocks badge from sidebar badge to mobile bottom tab badge
  const sidebarBadge = document.getElementById('sidebar-pending-badge');
  const mobileBadge = document.getElementById('mobile-pending-badge');
  if (sidebarBadge && mobileBadge) {
    const syncPending = () => {
      const txt = (sidebarBadge.textContent || '').trim();
      const count = Number(txt);
      mobileBadge.textContent = txt;
      mobileBadge.hidden = sidebarBadge.hidden || !Number.isFinite(count) || count <= 0;
    };
    syncPending();
    const obs = new MutationObserver(syncPending);
    obs.observe(sidebarBadge, { attributes: true, childList: true, characterData: true, subtree: true });
  }

  function syncMobileView(viewId: string) {
    const isPrimary = PRIMARY_MOBILE_TABS.has(viewId);
    const activeBottomTab = isPrimary ? viewId : 'view-mobile-more';

    if (titleEl) {
      titleEl.textContent = MOBILE_VIEW_TITLES[viewId] || '后台';
    }
    if (backBtn) {
      backBtn.hidden = isPrimary;
    }
    if (brandEl) {
      // On subpage, hide seal icon so back button + title stay clean and centered-left
      const sealNode = brandEl.firstElementChild as HTMLElement | null;
      if (sealNode && sealNode !== titleEl) {
        sealNode.hidden = !isPrimary;
      }
    }
    if (publishActionsEl) {
      publishActionsEl.hidden = viewId !== 'view-publish';
    }

    tabBtns.forEach((btn) => {
      const active = btn.dataset.mobileTab === activeBottomTab;
      btn.setAttribute('aria-current', active ? 'page' : 'false');
      btn.classList.toggle('text-primary', active);
      btn.classList.toggle('font-semibold', active);
      btn.classList.toggle('text-[#686E6A]', !active);
      btn.classList.toggle('font-normal', !active);
    });

    // Lock scroll container behavior: publish view scrolls internally inside chat stream; others scroll main workspace
    if (mainScrollEl) {
      mainScrollEl.dataset.activeView = viewId;
      mainScrollEl.scrollTop = 0;
    }
  }

  // If viewport crosses lg breakpoint while on mobile-only view-mobile-more, fall back cleanly to view-dashboard
  window.addEventListener(
    'resize',
    () => {
      if (window.innerWidth >= 1024 && mainScrollEl?.dataset.activeView === 'view-mobile-more') {
        options.switchView('view-dashboard');
      }
    },
    { passive: true }
  );

  return {
    syncMobileView,
    getDefaultMobileView(hasExplicitTab: boolean, fallbackView: string): string {
      if (!hasExplicitTab && window.innerWidth < 1024) {
        return 'view-publish';
      }
      return fallbackView;
    },
  };
}
