/**
 * Centralized context-window & output-token budget calculator for all LLM calls and
 * content-ingestion tools (web fetch, attachment summaries, style reflection).
 *
 * Ensures reasoning/thinking models always have ample CoT headroom without exceeding
 * mainstream OpenAI-compatible / Anthropic / Gemini gateway single-turn max_tokens limits.
 */
import type { LLMSettingsDecrypted } from '../storage/types';

export type LLMTaskKind = 'chat' | 'inline-edit' | 'style-reflection' | 'ping';

const CONTEXT_TIER_MAP: Record<LLMSettingsDecrypted['contextLength'], number> = {
  '32K': 32768,
  '64K': 65536,
  '128K': 131072,
  '256K': 262144,
  '1024K': 1048576,
};

export function parseContextTokens(tier: LLMSettingsDecrypted['contextLength']): number {
  return CONTEXT_TIER_MAP[tier] || 131072;
}

/**
 * Computes a safe, CoT-friendly maxTokens output budget derived from the configured context window.
 * Caps at 16384 for mainstream provider/gateway compatibility while guaranteeing generous thinking headroom.
 */
export function computeTaskMaxTokens(
  contextWindow: number,
  task: LLMTaskKind,
  hintChars = 0
): number {
  const cw = Math.max(8192, Math.floor(contextWindow || 131072));
  if (task === 'ping') {
    return 1024;
  }
  if (task === 'chat') {
    return cw >= 131072 ? 16384 : 8192;
  }
  if (task === 'style-reflection') {
    return cw >= 131072 ? 8192 : 4096;
  }
  // inline-edit: scale with selection length while preserving CoT room
  const ceiling = cw >= 131072 ? 8192 : 4096;
  return Math.min(ceiling, Math.max(4096, Math.ceil(Math.max(0, hintChars) * 6)));
}

/**
 * Computes the extracted plain-text character budget for `fetch_url` based on context window.
 */
export function computeWebFetchMaxChars(contextWindow: number): number {
  const cw = Math.max(8192, Math.floor(contextWindow || 131072));
  if (cw >= 1048576) return 80_000;
  if (cw >= 262144) return 60_000;
  if (cw >= 131072) return 40_000;
  if (cw >= 65536) return 24_000;
  return 16_000;
}

/**
 * Computes how much attachment summary text to inject into the Agent prompt per file.
 */
export function computeAttachmentSummaryChars(contextWindow: number): number {
  const cw = Math.max(8192, Math.floor(contextWindow || 131072));
  if (cw >= 131072) return 12_000;
  if (cw >= 65536) return 8_000;
  return 4_000;
}

/**
 * Computes per-draft character budget for background style reflection comparison.
 */
export function computeStyleReflectionInputChars(contextWindow: number): number {
  const cw = Math.max(8192, Math.floor(contextWindow || 131072));
  if (cw >= 131072) return 8_000;
  if (cw >= 65536) return 5_000;
  return 3_000;
}
