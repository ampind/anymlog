import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_PATHS } from '../env';
import { readJsonIfExists, updateJsonLocked } from './atomic';
import type { CommentItem, PostInteraction } from './types';

function getInteractionPath(slug: string): string {
  const safe = slug.replace(/[^a-z0-9\u4e00-\u9fa5-_]/gi, '-');
  return path.join(DATA_PATHS.interactionsDir, `${safe}.json`);
}

function emptyInteraction(slug: string): PostInteraction {
  return {
    slug,
    likes: [],
    dislikes: [],
    comments: [],
  };
}

export async function getPostInteraction(slug: string): Promise<PostInteraction> {
  await fs.mkdir(DATA_PATHS.interactionsDir, { recursive: true });
  return readJsonIfExists<PostInteraction>(getInteractionPath(slug), emptyInteraction(slug));
}

export async function loadAllInteractionsFromDisk(): Promise<Map<string, PostInteraction>> {
  await fs.mkdir(DATA_PATHS.interactionsDir, { recursive: true });
  const entries = await fs.readdir(DATA_PATHS.interactionsDir, { withFileTypes: true });
  const map = new Map<string, PostInteraction>();

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const slug = path.basename(entry.name, '.json');
    const data = await readJsonIfExists<PostInteraction>(
      path.join(DATA_PATHS.interactionsDir, entry.name),
      emptyInteraction(slug)
    );
    map.set(data.slug || slug, data);
  }
  return map;
}

/**
 * Strictly mutually exclusive Like ("共鸣") vs Dislike ("反对"):
 * - Toggling 'like': if already in likes -> remove; else add to likes AND remove from dislikes.
 * - Toggling 'dislike': if already in dislikes -> remove; else add to dislikes AND remove from likes.
 */
export async function toggleReaction(
  slug: string,
  guestName: string,
  reaction: 'like' | 'dislike'
): Promise<{
  likesCount: number;
  dislikesCount: number;
  viewerReaction: 'like' | 'dislike' | null;
}> {
  const filePath = getInteractionPath(slug);
  const updated = await updateJsonLocked<PostInteraction>(
    filePath,
    emptyInteraction(slug),
    (current) => {
      const likes = new Set(current.likes);
      const dislikes = new Set(current.dislikes);

      if (reaction === 'like') {
        if (likes.has(guestName)) {
          likes.delete(guestName);
        } else {
          likes.add(guestName);
          dislikes.delete(guestName);
        }
      } else {
        if (dislikes.has(guestName)) {
          dislikes.delete(guestName);
        } else {
          dislikes.add(guestName);
          likes.delete(guestName);
        }
      }

      return {
        ...current,
        slug,
        likes: Array.from(likes),
        dislikes: Array.from(dislikes),
      };
    }
  );

  const viewerReaction = updated.likes.includes(guestName)
    ? 'like'
    : updated.dislikes.includes(guestName)
      ? 'dislike'
      : null;

  return {
    likesCount: updated.likes.length,
    dislikesCount: updated.dislikes.length,
    viewerReaction,
  };
}

export async function addComment(
  slug: string,
  input: {
    author: string;
    content: string;
    isAdmin?: boolean;
    parentId?: string | null;
    replyTo?: string | null;
  }
): Promise<{ comment: CommentItem; totalComments: number }> {
  const trimmed = input.content.trim().slice(0, 600);
  if (!trimmed) {
    throw new Error('留言内容不能为空');
  }

  let savedComment: CommentItem | null = null;
  const filePath = getInteractionPath(slug);
  const updated = await updateJsonLocked<PostInteraction>(
    filePath,
    emptyInteraction(slug),
    (current) => {
      // Strictly cap threading at 2 levels: replying to a level-2 reply stays under the same root
      let resolvedParentId: string | null = input.parentId?.trim() || null;
      if (resolvedParentId) {
        const target = current.comments.find((c) => c.id === resolvedParentId);
        if (target?.parentId) {
          resolvedParentId = target.parentId;
        }
      }

      const comment: CommentItem = {
        id: `cmt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        author: input.author.trim(),
        isAdmin: Boolean(input.isAdmin),
        ...(resolvedParentId ? { parentId: resolvedParentId } : {}),
        replyTo: input.replyTo?.trim() || null,
        content: trimmed,
        createdAt: new Date().toISOString(),
      };
      savedComment = comment;

      return {
        ...current,
        slug,
        comments: [...current.comments, comment],
      };
    }
  );

  return {
    comment: savedComment!,
    totalComments: updated.comments.length,
  };
}

export async function deleteComment(slug: string, commentId: string): Promise<PostInteraction> {
  const filePath = getInteractionPath(slug);
  return updateJsonLocked<PostInteraction>(filePath, emptyInteraction(slug), (current) => ({
    ...current,
    slug,
    comments: current.comments.filter((c) => c.id !== commentId),
  }));
}
