export type SlashCommandName = '/raw' | '/new' | '/drop';

export interface SlashCommandItem {
  command: SlashCommandName;
  description: string;
  mode: 'prefix' | 'action';
}

function getSlashLocale(): 'zh-CN' | 'zh-TW' | 'en' {
  const loc = typeof window !== 'undefined' ? (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ : 'zh-CN';
  if (loc === 'en') return 'en';
  if (loc === 'zh-TW') return 'zh-TW';
  return 'zh-CN';
}

export function getStudioSlashCommands(): SlashCommandItem[] {
  const loc = getSlashLocale();
  if (loc === 'en') {
    return [
      { command: '/raw', description: 'Keep original wording: fix typos, paragraphs & formatting only', mode: 'prefix' },
      { command: '/new', description: 'Save current chat to drafts and start a new chat', mode: 'action' },
      { command: '/drop', description: 'Discard current chat and unpublished draft', mode: 'action' },
    ];
  }
  if (loc === 'zh-TW') {
    return [
      { command: '/raw', description: '保留原文：僅修正錯別字、分段與排版標記，不改寫內容', mode: 'prefix' },
      { command: '/new', description: '暫存目前對話，並開啟新對話', mode: 'action' },
      { command: '/drop', description: '丟棄目前對話及草稿，開啟新對話', mode: 'action' },
    ];
  }
  return [
    { command: '/raw', description: '保留原文：仅修正错别字、分段与排版标记，不改写内容', mode: 'prefix' },
    { command: '/new', description: '暂存当前对话，并开启新对话', mode: 'action' },
    { command: '/drop', description: '丢弃当前对话及草稿，开启新对话', mode: 'action' },
  ];
}

export const STUDIO_SLASH_COMMANDS: SlashCommandItem[] = [
  { command: '/raw', description: '保留原文：仅修正错别字、分段与排版标记，不改写内容', mode: 'prefix' },
  { command: '/new', description: '暂存当前对话，并开启新对话', mode: 'action' },
  { command: '/drop', description: '丢弃当前对话及草稿，开启新对话', mode: 'action' },
];

/**
 * Matches only when the user types `/` at the very beginning of the input (e.g. `/`, `/r`, `/raw`, `/n`, `/new`, `/d`, `/drop`).
 * Returns null if `/` appears in the middle of normal text.
 */
export function matchLeadingSlashQuery(rawValue: string): SlashCommandItem[] | null {
  if (!rawValue.startsWith('/')) return null;
  if (!/^\/[a-z]*$/i.test(rawValue)) return null;
  const q = rawValue.toLowerCase();
  const matched = getStudioSlashCommands().filter((item) => item.command.startsWith(q));
  return matched.length > 0 ? matched : null;
}

export function matchExactLeadingSlashCommand(rawValue: string): '/new' | '/drop' | null {
  const trimmed = rawValue.trim();
  if (trimmed === '/new' || trimmed === '/drop') {
    return trimmed;
  }
  return null;
}

export function parseLeadingRawCommand(rawValue: string): { isRaw: boolean; content: string } {
  const match = /^\/raw(?:\s+([\s\S]*))?$/i.exec(rawValue.trim());
  if (!match) return { isRaw: false, content: rawValue };
  return { isRaw: true, content: (match[1] || '').trim() };
}

export function attachStudioSlashCommands(opts: {
  input: HTMLInputElement | HTMLTextAreaElement | null;
  onExecute: (cmd: '/new' | '/drop') => Promise<void> | void;
}): { consumeExactCommand: () => '/new' | '/drop' | null } {
  const input = opts.input;
  if (!input) return { consumeExactCommand: () => null };

  let menuEl: HTMLDivElement | null = null;
  let visibleItems: SlashCommandItem[] = [];
  let activeIndex = 0;

  function ensureMenu(): HTMLDivElement {
    if (menuEl) return menuEl;
    const el = document.createElement('div');
    el.id = 'studio-slash-command-menu';
    el.hidden = true;
    el.setAttribute('role', 'listbox');
    el.setAttribute('aria-label', '快捷命令');
    el.className =
      'app-popover-origin-bottom fixed z-[85] rounded-md border border-outline-variant bg-surface text-on-surface shadow-md p-1.5 flex flex-col gap-0.5';
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-slash-cmd]');
      if (!btn) return;
      const cmd = btn.dataset.slashCmd as SlashCommandName;
      if (cmd) void runCommand(cmd);
    });
    document.body.appendChild(el);
    menuEl = el;
    return el;
  }

  function hideMenu(): void {
    visibleItems = [];
    activeIndex = 0;
    if (menuEl) menuEl.hidden = true;
  }

  async function runCommand(cmd: SlashCommandName): Promise<void> {
    hideMenu();
    if (cmd === '/raw') {
      input!.value = '/raw ';
      input!.dispatchEvent(new Event('input'));
      input!.focus();
      input!.setSelectionRange?.(input!.value.length, input!.value.length);
      return;
    }
    input!.value = '';
    input!.dispatchEvent(new Event('input'));
    await opts.onExecute(cmd);
  }

  function renderMenu(): void {
    const el = ensureMenu();
    if (visibleItems.length === 0) {
      hideMenu();
      return;
    }
    activeIndex = Math.max(0, Math.min(activeIndex, visibleItems.length - 1));
    el.innerHTML = visibleItems
      .map((item, idx) => {
        const isActive = idx === activeIndex;
        return `<button type="button" role="option" aria-selected="${isActive ? 'true' : 'false'}" data-slash-cmd="${item.command}" class="w-full px-2.5 py-2 rounded text-left flex items-center justify-between gap-3 transition-colors ${
          isActive ? 'bg-primary/10 text-primary' : 'hover:bg-surface-container-low text-on-surface'
        }"><span class="font-mono text-[13px] font-medium shrink-0">${item.command}</span><span class="font-body text-[12px] text-on-surface-variant truncate">${item.description}</span></button>`;
      })
      .join('');

    const rect = input!.getBoundingClientRect();
    const width = Math.min(360, Math.max(260, rect.width));
    el.style.width = `${Math.round(width)}px`;
    el.hidden = false;
    const menuRect = el.getBoundingClientRect();
    const top = Math.max(8, rect.top - menuRect.height - 8);
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    el.style.top = `${Math.round(top)}px`;
    el.style.left = `${Math.round(left)}px`;
  }

  input.addEventListener('input', () => {
    const matched = matchLeadingSlashQuery(input.value);
    if (!matched) {
      hideMenu();
      return;
    }
    visibleItems = matched;
    activeIndex = 0;
    renderMenu();
  });

  input.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (visibleItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIndex = (activeIndex + 1) % visibleItems.length;
      renderMenu();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = (activeIndex - 1 + visibleItems.length) % visibleItems.length;
      renderMenu();
      return;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      const target = visibleItems[activeIndex];
      if (target) void runCommand(target.command);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      hideMenu();
    }
  });

  input.addEventListener('blur', () => {
    window.setTimeout(hideMenu, 120);
  });

  return {
    consumeExactCommand: () => {
      const exact = matchExactLeadingSlashCommand(input.value);
      if (exact) {
        hideMenu();
        input.value = '';
      }
      return exact;
    },
  };
}
