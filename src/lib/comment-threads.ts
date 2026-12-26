import type { CommentItem } from './storage/types';

export interface CommentThread {
  root: CommentItem;
  replies: CommentItem[];
}

/**
 * Groups flat comments into strict 2-level threads (root + flat level-2 replies).
 * - Replies with `parentId` attach to that root (flattening if parentId points to a reply).
 * - Legacy replies with only `replyTo` (no `parentId`) attach to the latest preceding root by that author.
 * - Orphaned replies whose root was deleted gracefully render as top-level roots so no data is hidden.
 */
export function groupCommentsIntoThreads(comments: CommentItem[]): CommentThread[] {
  const threads: CommentThread[] = [];
  const threadByRootId = new Map<string, CommentThread>();
  const rootIdByReplyId = new Map<string, string>();
  const latestRootByAuthor = new Map<string, CommentThread>();

  for (const c of comments || []) {
    let targetThread: CommentThread | undefined;

    if (c.parentId) {
      const resolvedRootId = rootIdByReplyId.get(c.parentId) || c.parentId;
      targetThread = threadByRootId.get(resolvedRootId);
    } else if (c.replyTo) {
      targetThread = latestRootByAuthor.get(c.replyTo);
    }

    if (targetThread) {
      targetThread.replies.push(c);
      rootIdByReplyId.set(c.id, targetThread.root.id);
    } else {
      const thread: CommentThread = { root: c, replies: [] };
      threads.push(thread);
      threadByRootId.set(c.id, thread);
      latestRootByAuthor.set(c.author, thread);
    }
  }

  return threads;
}
