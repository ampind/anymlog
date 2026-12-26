import type { DraftSessionData, PostMediaItem } from '../storage/types';

/**
 * Collect cumulative media across a draft session in chronological order.
 * Covers multi-turn co-creation where the user uploads images/attachments in an earlier turn
 * before the Agent emits the first draft (so `previousDraft` does not exist yet).
 */
export function collectSessionEffectiveMedia(
  session: DraftSessionData,
  newMedia?: PostMediaItem[]
): PostMediaItem[] {
  const previousDraft = session.latestVersion ? session.drafts[session.latestVersion] : undefined;
  const bySrc = new Map<string, PostMediaItem>();

  for (const m of previousDraft?.media || []) {
    if (m?.src) bySrc.set(m.src, m);
  }
  for (const msg of session.messages || []) {
    if (msg.role !== 'user' || !Array.isArray(msg.media)) continue;
    for (const m of msg.media) {
      if (m?.src && !bySrc.has(m.src)) {
        bySrc.set(m.src, m);
      }
    }
  }
  for (const m of newMedia || []) {
    if (m?.src && !bySrc.has(m.src)) {
      bySrc.set(m.src, m);
    }
  }

  return Array.from(bySrc.values());
}
