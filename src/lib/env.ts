import path from 'node:path';

export function getDataDir(): string {
  return path.resolve(process.cwd(), process.env.DATA_DIR || './data');
}

export function getStudioPath(): string {
  const raw = (process.env.STUDIO_PATH || '/studio').trim();
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  return normalized.endsWith('/') && normalized.length > 1
    ? normalized.slice(0, -1)
    : normalized;
}

let configuredSiteUrl = '';

export function setConfiguredSiteUrl(url: string): void {
  configuredSiteUrl = String(url || '').trim().replace(/\/+$/, '');
}

export function getPublicSiteUrl(requestUrl?: URL): string {
  if (configuredSiteUrl && /^https?:\/\//i.test(configuredSiteUrl)) {
    return configuredSiteUrl;
  }
  if (process.env.PUBLIC_SITE_URL) {
    return process.env.PUBLIC_SITE_URL.replace(/\/+$/, '');
  }
  if (requestUrl) {
    return `${requestUrl.protocol}//${requestUrl.host}`;
  }
  return 'https://blog.example.com';
}

export const DATA_PATHS = {
  get root() {
    return getDataDir();
  },
  get configDir() {
    return path.join(getDataDir(), 'config');
  },
  get postsDir() {
    return path.join(getDataDir(), 'posts');
  },
  get skillsDir() {
    return path.join(getDataDir(), 'skills');
  },
  get interactionsDir() {
    return path.join(getDataDir(), 'interactions');
  },
  get draftsDir() {
    return path.join(getDataDir(), 'drafts');
  },
  get mediaDir() {
    return path.join(getDataDir(), 'media');
  },
  get systemPromptFile() {
    return path.join(getDataDir(), 'config', 'SYSTEM.md');
  },
  get adminFile() {
    return path.join(getDataDir(), 'config', 'admin.json');
  },
  get guestsFile() {
    return path.join(getDataDir(), 'config', 'guests.json');
  },
  get accessConfigFile() {
    return path.join(getDataDir(), 'config', 'access.enc.json');
  },
  get llmConfigFile() {
    return path.join(getDataDir(), 'config', 'llm.enc.json');
  },
  get mcpConfigFile() {
    return path.join(getDataDir(), 'config', 'mcp.json');
  },
  get headlessApiConfigFile() {
    return path.join(getDataDir(), 'config', 'headless-api.json');
  },
  get backupConfigFile() {
    return path.join(getDataDir(), 'config', 'backup.enc.json');
  },
  get backupManifestFile() {
    return path.join(getDataDir(), 'config', '.backup-manifest.json');
  },
  get siteConfigFile() {
    return path.join(getDataDir(), 'config', 'site.json');
  },
  get themesDir() {
    return path.join(getDataDir(), 'themes');
  },
  get seedMarkerFile() {
    return path.join(getDataDir(), 'config', '.seeded');
  },
};
