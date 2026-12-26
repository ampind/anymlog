import { DEFAULT_PROSE_STYLE, normalizeProseStyle, type ProseStyleConfig } from '../lib/prose-config';
import { createDirtyButtonGuard, runSaveButtonAction, showStudioToast } from './studio-save-feedback';

const OPT_ACTIVE = 'border-primary bg-secondary-container/45 text-primary font-medium';
const OPT_IDLE = 'border-outline-variant bg-surface text-on-surface-variant hover:border-primary/60 hover:text-on-surface';

function hexToRgbTriplet(hex: string): string | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

const THEME_PROSE_FALLBACKS: Record<
  string,
  { markHex: string; underlineHex: string; darkMarkHex: string; darkUnderlineHex: string; darkAccentHex: string }
> = {
  'song-ink': {
    markHex: '#F6E58D',
    underlineHex: '#D4A843',
    darkMarkHex: '#A9CFB9',
    darkUnderlineHex: '#DEC488',
    darkAccentHex: '#A9CFB9',
  },
  'minimal-white': {
    markHex: '#FFF066',
    underlineHex: '#E5B800',
    darkMarkHex: '#A9CFB9',
    darkUnderlineHex: '#DEC488',
    darkAccentHex: '#D4E3D8',
  },
  'midnight-ink': {
    markHex: '#3D5A4B',
    underlineHex: '#7FB3D5',
    darkMarkHex: '#93C5FD',
    darkUnderlineHex: '#E2C275',
    darkAccentHex: '#93C5FD',
  },
  'warm-editorial': {
    markHex: '#F4D58D',
    underlineHex: '#B84A39',
    darkMarkHex: '#E2C285',
    darkUnderlineHex: '#E59C8C',
    darkAccentHex: '#E2C285',
  },
};

export function initStudioProseSettings(options: {
  getSite: () => any;
  setSite: (next: any) => void;
  setFeedback: (msg: string, isError?: boolean) => void;
}): { syncFromSite: () => void } {
  const panel = document.getElementById('app-panel-prose');
  const previewShell = document.getElementById('prose-live-preview-shell');
  const previewEl = document.getElementById('prose-live-preview');
  const hexInput = document.getElementById('prose-highlight-hex') as HTMLInputElement | null;
  const btnSave = document.getElementById('btn-save-prose-style') as HTMLButtonElement | null;
  const btnReset = document.getElementById('btn-reset-prose-style') as HTMLButtonElement | null;
  const btnLight = document.getElementById('btn-prose-preview-light');
  const btnDark = document.getElementById('btn-prose-preview-dark');

  if (!panel || !previewShell || !previewEl) {
    return { syncFromSite: () => {} };
  }

  let draft: ProseStyleConfig = normalizeProseStyle(options.getSite()?.prose, DEFAULT_PROSE_STYLE);
  const saveGuard = createDirtyButtonGuard(btnSave, () => JSON.stringify(draft));

  function getThemeFallback() {
    const themeId = options.getSite()?.activeThemeId || 'song-ink';
    return THEME_PROSE_FALLBACKS[themeId] || THEME_PROSE_FALLBACKS['song-ink'];
  }

  function applyToElement(target: HTMLElement, cfg: ProseStyleConfig) {
    const fb = getThemeFallback();
    const markHex = cfg.highlightColor === 'theme' ? fb.markHex : cfg.highlightColor;
    const markRgb = hexToRgbTriplet(markHex) || '246 229 141';
    const underlineHex = cfg.underlineColor === 'theme' ? fb.underlineHex : cfg.underlineColor;
    const darkMarkHex = cfg.highlightColor === 'theme' ? fb.darkMarkHex : cfg.highlightColor;
    const darkMarkRgb = hexToRgbTriplet(darkMarkHex) || '169 207 185';
    const darkUnderlineHex =
      cfg.underlineColor === 'theme' ? fb.darkUnderlineHex : cfg.underlineColor;
    const listAccentCss =
      cfg.listAccent === 'accent'
        ? 'rgb(var(--theme-accent))'
        : cfg.listAccent === 'ink'
          ? 'rgb(var(--theme-on-surface-variant))'
          : 'rgb(var(--theme-primary))';

    target.dataset.proseHighlight = cfg.highlightStyle;
    target.dataset.proseH2 = cfg.h2Style;
    target.dataset.proseH3 = cfg.h3Style;
    target.dataset.proseOl = cfg.olStyle;
    target.dataset.proseQuote = cfg.quoteStyle;
    target.dataset.proseCallout = cfg.calloutStyle;
    target.dataset.proseCode = cfg.codeStyle;
    target.dataset.proseHr = cfg.hrStyle;
    target.style.setProperty('--prose-mark-rgb', markRgb);
    target.style.setProperty('--prose-underline-color', underlineHex);
    target.style.setProperty('--prose-list-accent', listAccentCss);
    target.style.setProperty('--prose-dark-mark-rgb', darkMarkRgb);
    target.style.setProperty('--prose-dark-underline-color', darkUnderlineHex);
    target.style.setProperty('--prose-dark-accent', fb.darkAccentHex);
  }

  function paintControls() {
    panel!.querySelectorAll<HTMLElement>('[data-prose-group]').forEach((group) => {
      const key = group.dataset.proseGroup as keyof ProseStyleConfig;
      const curVal = String(draft[key] ?? '');
      group.querySelectorAll<HTMLButtonElement>('button[data-val]').forEach((btn) => {
        const active = btn.dataset.val === curVal;
        const isSwatch = btn.classList.contains('prose-swatch-btn');
        btn.className = isSwatch
          ? `prose-swatch-btn h-7 px-2.5 rounded-full border text-[11px] font-body inline-flex items-center gap-1.5 transition-colors ${active ? OPT_ACTIVE : OPT_IDLE}`
          : `prose-opt-btn h-8 px-2 rounded border text-[12px] font-body transition-colors ${active ? OPT_ACTIVE : OPT_IDLE}`;
      });
    });

    if (hexInput) {
      const fb = getThemeFallback();
      hexInput.value = draft.highlightColor === 'theme' ? fb.markHex : draft.highlightColor;
    }

    applyToElement(previewShell!, draft);
    applyToElement(previewEl!, draft);
    saveGuard.sync();
  }

  // Bind option & swatch button clicks
  panel.querySelectorAll<HTMLElement>('[data-prose-group]').forEach((group) => {
    const key = group.dataset.proseGroup as keyof ProseStyleConfig;
    group.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-val]');
      if (!btn || !btn.dataset.val) return;
      draft = normalizeProseStyle({ ...draft, [key]: btn.dataset.val }, draft);
      paintControls();
    });
  });

  // Custom highlight hex input
  hexInput?.addEventListener('input', () => {
    const val = hexInput.value.trim();
    if (/^#[0-9a-f]{6}$/i.test(val)) {
      draft = normalizeProseStyle({ ...draft, highlightColor: val.toUpperCase() }, draft);
      paintControls();
    }
  });

  // Preview surface toggle (Light Rice-Paper vs Dark Folio)
  function setPreviewSurface(mode: 'light' | 'dark') {
    previewShell!.dataset.proseSurface = mode;
    if (mode === 'dark') {
      previewShell!.className = 'p-gutter-lg bg-[#141715] text-[#ECEAE4] transition-colors';
      if (btnDark) btnDark.className = 'px-2.5 py-0.5 rounded-sm bg-primary text-on-primary font-body text-[11px] font-medium transition-colors';
      if (btnLight) btnLight.className = 'px-2.5 py-0.5 rounded-sm bg-transparent text-on-surface-variant font-body text-[11px] transition-colors';
    } else {
      previewShell!.className = 'p-gutter-lg bg-surface text-on-surface transition-colors';
      if (btnLight) btnLight.className = 'px-2.5 py-0.5 rounded-sm bg-secondary-container text-primary font-body text-[11px] font-medium transition-colors';
      if (btnDark) btnDark.className = 'px-2.5 py-0.5 rounded-sm bg-transparent text-on-surface-variant font-body text-[11px] transition-colors';
    }
  }

  btnLight?.addEventListener('click', () => setPreviewSurface('light'));
  btnDark?.addEventListener('click', () => setPreviewSurface('dark'));

  // Save prose style to site.json
  btnSave?.addEventListener('click', async () => {
    await runSaveButtonAction(
      btnSave,
      async () => {
        const res = await fetch('/api/studio/site', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prose: draft }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          return { ok: false, message: data.error || '保存失败' };
        }
        options.setSite(data.site);
        draft = normalizeProseStyle(data.site?.prose, DEFAULT_PROSE_STYLE);
        applyToElement(document.documentElement, draft);
        return { ok: true, message: '正文标签样式已保存' };
      },
      {
        onSuccess: () => {
          saveGuard.markClean();
          paintControls();
        },
      }
    );
  });

  // Reset prose style to active theme defaults
  btnReset?.addEventListener('click', async () => {
    btnReset.disabled = true;
    try {
      const res = await fetch('/api/studio/site', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prose: null }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showStudioToast(data.error || '恢复默认失败', { type: 'error', anchor: btnReset });
        return;
      }
      options.setSite(data.site);
      draft = normalizeProseStyle(null, DEFAULT_PROSE_STYLE);
      applyToElement(document.documentElement, draft);
      saveGuard.markClean();
      paintControls();
      showStudioToast('已恢复当前主题默认正文样式', { type: 'success', anchor: btnReset });
    } catch {
      showStudioToast('网络错误，恢复失败', { type: 'error', anchor: btnReset });
    } finally {
      btnReset.disabled = false;
    }
  });

  paintControls();
  saveGuard.markClean();

  return {
    syncFromSite() {
      draft = normalizeProseStyle(options.getSite()?.prose, DEFAULT_PROSE_STYLE);
      saveGuard.markClean();
      paintControls();
    },
  };
}
