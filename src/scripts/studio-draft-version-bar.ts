import { persistDraftPatch } from './studio-draft-editor';

export interface DraftVersionBarController {
  sync: (draftVersions: Record<string, any>, activeVersion: string) => void;
}

function sortVersions(keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const na = Number(a.replace(/^v/i, '')) || 0;
    const nb = Number(b.replace(/^v/i, '')) || 0;
    return na - nb;
  });
}

export function createDraftVersionBar(opts: {
  singleVerEl: HTMLElement | null;
  selectEl: HTMLSelectElement | null;
  bannerEl: HTMLElement | null;
  bannerLabelEl: HTMLElement | null;
  restoreBtn: HTMLButtonElement | null;
  getDraftVersions: () => Record<string, any>;
  getActiveVersion: () => string;
  getSessionId: () => string;
  flushBeforeSwitch: () => Promise<boolean>;
  onOpenVersion: (version: string) => void;
  onRestored: (latestVersion: string, restoredFrom: string) => void;
}): DraftVersionBarController {
  let latestVersion = '';

  function sync(draftVersions: Record<string, any>, activeVersion: string): void {
    const versions = sortVersions(Object.keys(draftVersions || {}));
    latestVersion = versions[versions.length - 1] || activeVersion;
    const hasHistory = versions.length > 1;
    const viewingOld = hasHistory && activeVersion !== latestVersion;

    if (opts.singleVerEl) {
      opts.singleVerEl.hidden = hasHistory;
      opts.singleVerEl.textContent = activeVersion || 'v1';
    }

    if (opts.selectEl) {
      opts.selectEl.hidden = !hasHistory;
      if (hasHistory) {
        opts.selectEl.innerHTML = versions
          .map((ver) => {
            const label = ver === latestVersion ? `${ver}（最新）` : ver;
            return `<option value="${ver}"${ver === activeVersion ? ' selected' : ''}>${label}</option>`;
          })
          .join('');
      }
    }

    if (opts.bannerEl) {
      opts.bannerEl.hidden = !viewingOld;
    }
    if (opts.bannerLabelEl && viewingOld) {
      opts.bannerLabelEl.textContent = `正在预览历史版本 ${activeVersion}`;
    }
  }

  opts.selectEl?.addEventListener('change', async () => {
    const targetVer = opts.selectEl?.value;
    if (!targetVer || targetVer === opts.getActiveVersion()) return;
    await opts.flushBeforeSwitch();
    opts.onOpenVersion(targetVer);
  });

  opts.restoreBtn?.addEventListener('click', async () => {
    const versions = opts.getDraftVersions();
    const viewingVer = opts.getActiveVersion();
    const sourceDraft = versions[viewingVer];
    if (!sourceDraft || !latestVersion || viewingVer === latestVersion) return;
    if (opts.restoreBtn) opts.restoreBtn.disabled = true;
    try {
      const res = await persistDraftPatch(opts.getSessionId(), latestVersion, {
        title: sourceDraft.title ?? '',
        excerpt: sourceDraft.excerpt ?? '',
        markdown: sourceDraft.markdown ?? '',
        tags: Array.isArray(sourceDraft.tags) ? sourceDraft.tags : ['日常'],
        related: Array.isArray(sourceDraft.related) ? sourceDraft.related : [],
        media: Array.isArray(sourceDraft.media) ? sourceDraft.media : [],
        visibility: sourceDraft.visibility === 'private' ? 'private' : 'public',
      });
      if (res.ok && res.draft) {
        versions[latestVersion] = res.draft;
        opts.onOpenVersion(latestVersion);
        opts.onRestored(latestVersion, viewingVer);
      }
    } finally {
      if (opts.restoreBtn) opts.restoreBtn.disabled = false;
    }
  });

  return { sync };
}
