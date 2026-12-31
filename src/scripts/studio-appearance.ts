import type { SiteConfig } from '../lib/storage/site-config-repo';
import type { SiteTimelineLayoutSetting, ThemeDefinition } from '../lib/storage/themes-repo';
import { showStudioToast } from './studio-save-feedback';
import { initStudioSiteInfo } from './studio-site-info';

interface InitialAppearancePayload {
  site: SiteConfig;
  themes: ThemeDefinition[];
  aiPrompt?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rgbCss(triple: string): string {
  return `rgb(${triple})`;
}

function renderFallbackThumbnail(theme: ThemeDefinition): string {
  const bg = rgbCss(theme.tokens.surface);
  const card = rgbCss(theme.tokens.surfaceContainerLowest);
  const border = rgbCss(theme.tokens.outlineVariant);
  const ink = rgbCss(theme.tokens.onSurface);
  const primary = rgbCss(theme.tokens.primary);
  const accent = rgbCss(theme.tokens.accent);

  return `
    <div class="w-full h-full p-3.5 flex flex-col justify-between" style="background:${bg};">
      <div class="flex items-center gap-1.5">
        <span class="w-4 h-4 rounded-sm inline-flex items-center justify-center text-[9px] font-semibold" style="background:${accent};color:#fff;">A</span>
        <span class="text-[11px] font-medium" style="color:${ink};">AnyMlog</span>
      </div>
      <div class="rounded border p-2.5 flex flex-col gap-1.5" style="background:${card};border-color:${border};">
        <div class="h-2 w-2/3 rounded-sm" style="background:${ink};opacity:0.85;"></div>
        <div class="h-1.5 w-full rounded-sm" style="background:${ink};opacity:0.25;"></div>
        <div class="flex items-center justify-between pt-1">
          <span class="h-1.5 w-12 rounded-sm" style="background:${ink};opacity:0.2;"></span>
          <span class="h-3 px-1.5 rounded-full text-[8px] inline-flex items-center" style="background:${primary};color:#fff;">#随记</span>
        </div>
      </div>
    </div>
  `;
}

export function initStudioAppearance(): void {
  const root = document.getElementById('view-appearance');
  if (!root) return;

  let state: InitialAppearancePayload;
  try {
    state = JSON.parse(root.dataset.initialAppearance || '{}') as InitialAppearancePayload;
  } catch {
    return;
  }
  if (!state.site || !Array.isArray(state.themes)) return;

  const galleryGrid = document.getElementById('theme-gallery-grid');
  const countLabel = document.getElementById('theme-count-label');
  const feedbackEl = document.getElementById('appearance-feedback');
  const importInput = document.getElementById('theme-import-input') as HTMLInputElement | null;
  const specDialog = document.getElementById('theme-spec-dialog') as HTMLDialogElement | null;

  let feedbackTimer: number | null = null;
  function showFeedback(msg: string, isError = false) {
    if (feedbackEl) {
      feedbackEl.textContent = msg;
      feedbackEl.className = `font-body text-[12px] ${isError ? 'text-accent' : 'text-primary'}`;
      if (feedbackTimer) window.clearTimeout(feedbackTimer);
      feedbackTimer = window.setTimeout(() => {
        if (feedbackEl.textContent === msg) feedbackEl.textContent = '';
      }, 3600);
    }
    showStudioToast(msg, { type: isError ? 'error' : 'success' });
  }

  function syncLayoutCards() {
    const activeLayout = state.site.timelineLayout || 'theme-default';
    root.querySelectorAll<HTMLButtonElement>('[data-layout-option]').forEach((btn) => {
      const isSelected = btn.dataset.layoutOption === activeLayout;
      btn.setAttribute('aria-checked', String(isSelected));
      btn.classList.toggle('border-primary', isSelected);
      btn.classList.toggle('ring-1', isSelected);
      btn.classList.toggle('ring-primary/30', isSelected);
      btn.classList.toggle('border-outline-variant', !isSelected);
      const dot = btn.querySelector('.layout-radio-dot');
      const inner = btn.querySelector('.layout-radio-dot-inner');
      dot?.classList.toggle('border-primary', isSelected);
      dot?.classList.toggle('border-outline-variant', !isSelected);
      inner?.classList.toggle('hidden', !isSelected);
    });
  }

  async function selectTimelineLayout(nextLayout: SiteTimelineLayoutSetting) {
    if (state.site.timelineLayout === nextLayout) return;
    const prev = state.site.timelineLayout;
    state.site.timelineLayout = nextLayout;
    syncLayoutCards();
    try {
      const res = await fetch('/api/studio/site', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timelineLayout: nextLayout }),
      });
      const data = (await res.json()) as { ok?: boolean; site?: SiteConfig; error?: string };
      if (!res.ok || !data.ok || !data.site) {
        throw new Error(data.error || '保存电脑端页面结构失败');
      }
      state.site = data.site;
      syncLayoutCards();
      showFeedback('电脑端页面结构已更新');
    } catch (err) {
      state.site.timelineLayout = prev;
      syncLayoutCards();
      showFeedback((err as Error).message || '保存失败', true);
    }
  }

  async function activateTheme(id: string) {
    if (state.site.activeThemeId === id) return;
    try {
      const res = await fetch(`/api/studio/themes/${encodeURIComponent(id)}/activate`, {
        method: 'POST',
      });
      const data = (await res.json()) as { ok?: boolean; site?: SiteConfig; error?: string };
      if (!res.ok || !data.ok || !data.site) {
        throw new Error(data.error || '切换模板失败');
      }
      state.site = data.site;
      renderGallery();
      showFeedback('已切换外观模板，正在同步主色…');
      window.setTimeout(() => window.location.reload(), 450);
    } catch (err) {
      showFeedback((err as Error).message || '切换模板失败', true);
    }
  }

  async function deleteTheme(id: string, name: string) {
    if (!window.confirm(`确定删除自定义主题「${name}」吗？此操作不可撤销。`)) return;
    try {
      const res = await fetch(`/api/studio/themes/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = (await res.json()) as {
        ok?: boolean;
        activeThemeId?: string;
        themes?: ThemeDefinition[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '删除失败');
      }
      if (data.themes) state.themes = data.themes;
      if (data.activeThemeId) state.site.activeThemeId = data.activeThemeId;
      renderGallery();
      showFeedback(`已删除主题「${name}」`);
    } catch (err) {
      showFeedback((err as Error).message || '删除主题失败', true);
    }
  }

  function renderGallery() {
    if (!galleryGrid) return;
    if (countLabel) {
      countLabel.textContent = `共 ${state.themes.length} 套可用模板`;
    }

    galleryGrid.innerHTML = state.themes
      .map((theme) => {
        const isActive = theme.id === state.site.activeThemeId;
        const badgeScope = theme.builtIn ? '内置' : '自定义';
        const badgeScheme = theme.colorScheme === 'dark' ? '深色' : '浅色';
        const thumbHtml = theme.previewUrl
          ? `<img src="${escapeHtml(theme.previewUrl)}" alt="${escapeHtml(theme.name)}" class="w-full h-full object-cover block" loading="lazy" />`
          : renderFallbackThumbnail(theme);

        return `
          <article
            role="radio"
            aria-checked="${isActive}"
            data-theme-card="${escapeHtml(theme.id)}"
            tabindex="0"
            class="theme-radio-card group cursor-pointer rounded-md border overflow-hidden flex flex-col bg-surface-container-lowest transition-colors ${
              isActive
                ? 'border-primary ring-1 ring-primary/30'
                : 'border-outline-variant hover:border-primary/60'
            }"
          >
            <div class="relative aspect-[16/10] w-full overflow-hidden border-b border-outline-variant/60 bg-surface-container-low">
              ${thumbHtml}
              ${
                isActive
                  ? '<span class="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-primary text-on-primary font-body text-[11px] font-medium">当前使用</span>'
                  : ''
              }
            </div>
            <div class="p-gutter-md flex flex-col gap-1.5 flex-1">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="font-headline text-title-md text-on-surface truncate">${escapeHtml(theme.name)}</span>
                  <span class="px-1.5 py-0.5 rounded bg-surface-container-low border border-outline-variant/60 font-body text-[10px] text-on-surface-variant shrink-0">${badgeScope} · ${badgeScheme}</span>
                </div>
                <span class="w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
                  isActive ? 'border-primary' : 'border-outline-variant'
                }">
                  ${isActive ? '<span class="w-2 h-2 rounded-full bg-primary"></span>' : ''}
                </span>
              </div>
              <p class="font-body text-[12px] text-on-surface-variant line-clamp-2 leading-relaxed">
                ${escapeHtml(theme.description)}
              </p>
            </div>
            <div class="px-gutter-md py-2.5 border-t border-outline-variant/50 flex items-center justify-between gap-2 font-body text-[12px]">
              <div class="flex items-center gap-3">
                <a
                  href="/timeline?previewTheme=${encodeURIComponent(theme.id)}"
                  target="_blank"
                  rel="noopener"
                  data-theme-action="preview"
                  class="text-on-surface-variant hover:text-primary transition-colors"
                >预览</a>
                <span class="text-outline-variant">|</span>
                <a
                  href="/api/studio/themes/${encodeURIComponent(theme.id)}/export"
                  download
                  data-theme-action="export"
                  class="text-on-surface-variant hover:text-primary transition-colors"
                >导出 .zip</a>
                ${
                  !theme.builtIn
                    ? `<span class="text-outline-variant">|</span>
                       <button
                         type="button"
                         data-theme-action="delete"
                         data-theme-id="${escapeHtml(theme.id)}"
                         data-theme-name="${escapeHtml(theme.name)}"
                         class="text-accent hover:underline"
                       >删除</button>`
                    : ''
                }
              </div>
              <span class="font-mono text-[11px] text-outline">v${escapeHtml(theme.version || '1.0.0')}</span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  // Layout radio click
  root.querySelectorAll<HTMLButtonElement>('[data-layout-option]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const opt = btn.dataset.layoutOption as SiteTimelineLayoutSetting | undefined;
      if (opt) void selectTimelineLayout(opt);
    });
  });

  // Theme card radio & action delegation
  galleryGrid?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const actionEl = target.closest<HTMLElement>('[data-theme-action]');
    if (actionEl) {
      const action = actionEl.dataset.themeAction;
      if (action === 'delete') {
        e.preventDefault();
        e.stopPropagation();
        const id = actionEl.dataset.themeId || '';
        const name = actionEl.dataset.themeName || id;
        if (id) void deleteTheme(id, name);
      }
      return;
    }
    const card = target.closest<HTMLElement>('[data-theme-card]');
    const id = card?.dataset.themeCard;
    if (id) void activateTheme(id);
  });

  // Import .zip / .json theme pack
  document.getElementById('btn-import-theme')?.addEventListener('click', () => {
    importInput?.click();
  });

  importInput?.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await fetch('/api/studio/themes', {
        method: 'POST',
        body: fd,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        theme?: ThemeDefinition;
        themes?: ThemeDefinition[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.theme) {
        throw new Error(data.error || '导入主题包失败');
      }
      if (data.themes) state.themes = data.themes;
      renderGallery();
      showFeedback(`已导入主题「${data.theme.name}」，点击卡片即可启用`);
    } catch (err) {
      showFeedback((err as Error).message || '导入主题包失败', true);
    }
  });

  // Spec modal & copy AI prompt
  const openSpec = () => specDialog?.showModal();
  document.getElementById('btn-open-theme-spec')?.addEventListener('click', openSpec);
  document.getElementById('btn-open-theme-spec-mobile')?.addEventListener('click', openSpec);
  document.getElementById('btn-close-theme-spec')?.addEventListener('click', () => specDialog?.close());
  specDialog?.addEventListener('click', (e) => {
    if (e.target === specDialog) specDialog.close();
  });

  const copyAiPrompt = async () => {
    const text = state.aiPrompt || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showFeedback('已复制 AI 定制提示词，可连同导出的 .zip 一起发给 AI');
    } catch {
      showFeedback('复制失败，请手动复制规范内容', true);
    }
  };
  document.getElementById('btn-copy-ai-prompt')?.addEventListener('click', () => void copyAiPrompt());
  document.getElementById('btn-copy-ai-prompt-modal')?.addEventListener('click', () => void copyAiPrompt());

  syncLayoutCards();
  renderGallery();
  initStudioSiteInfo(state.site);
}
