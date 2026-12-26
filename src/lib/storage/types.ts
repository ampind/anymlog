export type SkillContainerStyle = 'stream' | 'framed' | 'quote';
export type SkillFontStyle = 'sans' | 'serif';
export type SkillMediaStyle =
  | 'text-only'
  | 'photo-grid'
  | 'photo-grid-4-3'
  | 'audio-wave'
  | 'video-16-9'
  | 'cover-top';
export type SkillFoldStyle = 'always-open' | 'fold-5-4' | 'fold-excerpt';

export interface SkillDisplayConfig {
  container: SkillContainerStyle;
  font: SkillFontStyle;
  media: SkillMediaStyle;
  fold: SkillFoldStyle;
  badge?: string;
}

export interface SkillDefinition {
  name: string;
  slug: string;
  subtitle: string;
  description: string;
  display: SkillDisplayConfig;
  instructions: string;
  rawContent: string;
}

export type FilePreviewKind = 'docx' | 'pdf' | 'markdown' | 'code' | 'csv' | 'text';

export interface PostMediaItem {
  type: 'image' | 'audio' | 'video' | 'file';
  src: string;
  thumbSrc?: string;
  alt?: string;
  title?: string;
  poster?: string;
  width?: number;
  height?: number;
  duration?: number;
  peaks?: number[];
  // File attachment metadata (when type === 'file')
  name?: string;
  ext?: string;
  sizeBytes?: number;
  mimeType?: string;
  previewable?: boolean;
  previewKind?: FilePreviewKind;
  previewHtml?: string;
  previewLines?: string[];
  agentSummary?: string;
}

export type PostVisibility = 'public' | 'private';

export interface LinkPreviewCard {
  url: string;
  title: string;
  description?: string;
  siteName?: string;
  image?: string;
}

export interface PostItem {
  id: string;
  slug: string;
  fileName: string;
  skill: string;
  visibility: PostVisibility;
  createdAt: string;
  updatedAt: string;
  yearMonth: string; // e.g. "2026-12"
  tags: string[];
  title?: string;
  excerpt?: string;
  location?: string;
  readTimeMinutes?: number;
  quoteSource?: string;
  related?: string[];
  linkCards?: LinkPreviewCard[];
  media: PostMediaItem[];
  markdown: string;
  plainText: string;
  rawFileContent: string;
}

export interface CommentItem {
  id: string;
  author: string;
  isAdmin?: boolean;
  parentId?: string | null;
  replyTo?: string | null;
  content: string;
  createdAt: string;
}

export interface PostInteraction {
  slug: string;
  likes: string[];
  dislikes: string[];
  comments: CommentItem[];
}

export interface GuestWhitelistEntry {
  name: string;
  normalized: string;
  addedAt: string;
  source: 'manual' | 'approved' | 'seed';
}

export interface PendingKnockEntry {
  id: string;
  name: string;
  normalized: string;
  knockedAt: string;
  count: number;
  ip?: string;
  region?: string;
}

export type AccessMode = 'whitelist' | 'passcode' | 'open';

export interface AccessControlState {
  mode: AccessMode;
  allowSearchIndexing: boolean;
  openDirectToTimeline: boolean;
  passcodeVersion: number;
  passcodeUpdatedAt: string;
  updatedAt: string;
}

export interface AccessControlAdminView extends AccessControlState {
  passcode: string;
}

export interface BannedIpEntry {
  ip: string;
  region?: string;
  reasonName?: string;
  triggerReason?: string;
  bannedAt: string;
}

export interface GuestsData {
  whitelist: GuestWhitelistEntry[];
  pendingKnocks: PendingKnockEntry[];
  bannedIps?: BannedIpEntry[];
}

export type LLMProviderPreset =
  | 'google gemini'
  | 'openrouter'
  | 'openai'
  | 'deepseek'
  | 'minimax_cn'
  | 'minimax'
  | 'qwen'
  | 'qwen_cn'
  | 'kimi'
  | 'kimi_cn'
  | 'glm'
  | 'glm_cn'
  | 'custom_openai'
  | 'custom_anthropic';

export type ContextLengthTier = '32K' | '64K' | '128K' | '256K' | '1024K';

export type WebSearchProvider = 'Tavily' | '博查 Bocha' | 'Exa' | 'Serper' | 'Brave Search';

export interface LLMProviderProfilePublic {
  baseUrl: string;
  hasApiKey: boolean;
  maskedApiKey: string;
  modelName: string;
  contextLength: ContextLengthTier;
}

export interface LLMSettingsPublic {
  provider: LLMProviderPreset;
  baseUrl: string;
  hasApiKey: boolean;
  maskedApiKey: string;
  modelName: string;
  contextLength: ContextLengthTier;
  providerProfiles: Record<LLMProviderPreset, LLMProviderProfilePublic>;
  multimodal: {
    image: boolean;
    video: boolean;
    audio: boolean;
  };
  webSearch: {
    enabled: boolean;
    provider: WebSearchProvider;
    hasApiKey: boolean;
    maskedApiKey: string;
  };
}

export interface LLMSettingsDecrypted extends LLMSettingsPublic {
  apiKey: string;
  providerApiKeys: Record<LLMProviderPreset, string>;
  webSearchApiKey: string;
}

export interface McpTokenRecord {
  id: string;
  clientName: string;
  tokenPrefix: string;
  tokenHash: string;
  encryptedToken: {
    iv: string;
    tag: string;
    ciphertext: string;
  };
  createdAt: string;
  lastUsedAt?: string | null;
}

export interface McpCallLogEntry {
  id: string;
  timestamp: string;
  clientName: string;
  toolName: string;
  status: 'ok' | 'error';
  durationMs: number;
  summary?: string;
}

export interface McpConfigData {
  enabled: boolean;
  tokens: McpTokenRecord[];
  recentCalls: McpCallLogEntry[];
}

export interface DraftVersion {
  version: string; // e.g. "v1", "v2"
  skill: string;
  visibility: PostVisibility;
  title?: string;
  excerpt?: string;
  location?: string;
  quoteSource?: string;
  tags: string[];
  related?: string[];
  linkCards?: LinkPreviewCard[];
  media: PostMediaItem[];
  markdown: string;
  rawMarkdownFile: string;
  createdAt: string;
}

export interface DraftPublishedMeta {
  slug: string;
  url: string;
  title?: string;
  visibility: PostVisibility;
  isUpdate?: boolean;
  publishedAt: string;
}

export interface ChatTurnMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  media?: PostMediaItem[];
  draftVersion?: string;
  skillUsed?: string;
  searchQueries?: string[];
  publishedPost?: DraftPublishedMeta;
  createdAt: string;
}

export interface DraftSessionData {
  sessionId: string;
  editingSlug?: string | null;
  messages: ChatTurnMessage[];
  drafts: Record<string, DraftVersion>;
  initialAiMarkdown?: string;
  latestVersion?: string | null;
  published?: DraftPublishedMeta | null;
  updatedAt: string;
}

export interface DraftSessionSummary {
  sessionId: string;
  title: string;
  messageCount: number;
  latestVersion: string | null;
  skill: string | null;
  visibility: PostVisibility;
  isEditing: boolean;
  updatedAt: string;
}
