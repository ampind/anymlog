/// <reference path="../.astro/types.d.ts" />
import type { SiteConfig } from './lib/storage/site-config-repo';
import type { ThemeDefinition } from './lib/storage/themes-repo';

declare namespace App {
  interface Locals {
    accessMode: 'whitelist' | 'passcode' | 'open';
    allowSearchIndexing: boolean;
    openDirectToTimeline: boolean;
    guestName: string | null;
    displayGuestName: string | null;
    canComment: boolean;
    showLogout: boolean;
    isAdmin: boolean;
    studioPath: string;
    siteConfig: SiteConfig;
    activeTheme: ThemeDefinition;
    previewThemeId: string | null;
    rewrittenFromCustomStudio?: boolean;
  }
}
