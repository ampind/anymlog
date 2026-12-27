import { enableGentleAutoAnimate } from './gentle-auto-animate';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function initDetailPostComments(): void {
  const container = document.getElementById('detail-comments-section');
  if (!container) return;

  const slug = container.dataset.postSlug || '';
  const isAdmin = container.dataset.isAdmin === 'true';
  const viewerName = container.dataset.viewerName || '故人';
  const listEl = document.getElementById('detail-comments-list');
  enableGentleAutoAnimate(listEl, 220);
  listEl?.querySelectorAll<HTMLElement>('.comment-replies').forEach((sub) => {
    enableGentleAutoAnimate(sub, 200);
  });
  const replyBar = document.getElementById('detail-reply-bar');
  const replyLabel = document.getElementById('detail-reply-label');
  const cancelReplyBtn = document.getElementById('btn-detail-cancel-reply');
  const form = document.getElementById('detail-comment-form') as HTMLFormElement | null;
  const input = document.getElementById('detail-comment-input') as HTMLInputElement | null;
  const submitBtn = form?.querySelector<HTMLButtonElement>('button[type="submit"]') || null;

  let activeParentId: string | null = null;
  let activeReplyTo: string | null = null;

  function updateCommentCountBadges(total: number) {
    document
      .querySelectorAll<HTMLElement>(`.post-card-root[data-post-slug="${CSS.escape(slug)}"] .comment-count`)
      .forEach((el) => {
        el.textContent = String(total);
      });
  }

  function clearReplyTarget() {
    activeParentId = null;
    activeReplyTo = null;
    if (replyBar) replyBar.hidden = true;
    if (input) input.placeholder = '写下你的想法...';
  }

  function setReplyTarget(rootId: string, targetAuthor: string) {
    activeParentId = rootId;
    activeReplyTo = targetAuthor;
    if (replyLabel) replyLabel.textContent = `正在回复 ${targetAuthor}`;
    if (replyBar) replyBar.hidden = false;
    if (input) {
      input.placeholder = `回复 ${targetAuthor}...`;
      input.focus();
    }
  }

  function buildActionButtonsHtml(rootId: string, commentId: string, author: string): string {
    const replyBtn = `<button type="button" class="btn-detail-reply opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 font-body text-label-md text-primary hover:underline underline-offset-4 transition-opacity shrink-0" data-root-id="${escapeHtml(rootId)}" data-reply-author="${escapeHtml(author)}">回复</button>`;
    const delBtn = isAdmin
      ? `<button type="button" class="btn-detail-delete opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 font-body text-label-md text-on-surface-variant hover:text-accent transition-opacity shrink-0" data-comment-id="${escapeHtml(commentId)}">删除</button>`
      : '';
    return replyBtn + delBtn;
  }

  function createReplyItemEl(comment: any, rootId: string): HTMLLIElement {
    const li = document.createElement('li');
    li.className =
      'comment-reply-item group flex items-baseline gap-gutter-sm px-2 py-0.5 -mx-2 rounded hover:bg-surface-container-low/70 transition-colors text-body-sm font-body';
    li.dataset.commentId = comment.id;
    const replyTargetHtml = comment.replyTo
      ? ` <span class="text-on-surface-variant/80">回复</span> <span class="font-medium text-on-surface">${escapeHtml(comment.replyTo)}</span>：`
      : '：';
    li.innerHTML = `<span class="text-on-surface-variant flex-1 break-words"><span class="font-medium text-primary">${escapeHtml(comment.author)}</span>${replyTargetHtml}${escapeHtml(comment.content)}</span>${buildActionButtonsHtml(rootId, comment.id, comment.author)}<span class="font-mono text-label-md text-on-surface-variant tabular-nums shrink-0">${escapeHtml(comment.displayTime || '刚刚')}</span>`;
    return li;
  }

  function createRootThreadEl(comment: any): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'comment-thread flex flex-col gap-1';
    li.dataset.rootId = comment.id;
    li.innerHTML = `
      <div class="comment-root-row group flex items-baseline gap-gutter-sm px-2 py-1 -mx-2 rounded hover:bg-surface-container-low/70 transition-colors text-body-sm font-body" data-comment-id="${escapeHtml(comment.id)}">
        <span class="font-body font-medium text-body-sm text-primary shrink-0">${escapeHtml(comment.author)}</span>
        <span class="text-on-surface-variant flex-1 break-words">${escapeHtml(comment.content)}</span>
        ${buildActionButtonsHtml(comment.id, comment.id, comment.author)}
        <span class="font-mono text-label-md text-on-surface-variant tabular-nums shrink-0">${escapeHtml(comment.displayTime || '刚刚')}</span>
      </div>
      <ul class="comment-replies ml-4 pl-3 border-l border-outline-variant flex flex-col gap-1" hidden></ul>
    `;
    return li;
  }

  // Event delegation for reply & admin delete across both root comments and level-2 replies
  listEl?.addEventListener('click', async (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const replyBtn = target.closest<HTMLElement>('.btn-detail-reply');
    if (replyBtn) {
      const rootId = replyBtn.dataset.rootId || '';
      const author = replyBtn.dataset.replyAuthor || '';
      if (rootId && author) setReplyTarget(rootId, author);
      return;
    }

    const delBtn = target.closest<HTMLElement>('.btn-detail-delete');
    if (delBtn && isAdmin) {
      const commentId = delBtn.dataset.commentId || '';
      if (!commentId) return;
      if (!window.confirm('确认删除这条留言？')) return;
      const res = await fetch(
        `/api/interactions/${encodeURIComponent(slug)}/comment?commentId=${encodeURIComponent(commentId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (res.ok && data.ok) {
        const replyItem = delBtn.closest('.comment-reply-item');
        if (replyItem) {
          const repliesUl = replyItem.parentElement;
          replyItem.remove();
          if (repliesUl && repliesUl.children.length === 0) repliesUl.hidden = true;
        } else {
          const thread = delBtn.closest<HTMLElement>('.comment-thread');
          const repliesUl = thread?.querySelector<HTMLElement>('.comment-replies');
          // If root has replies, remove only root row or reload cleanly so replies don't vanish
          if (repliesUl && repliesUl.children.length > 0) {
            window.location.reload();
            return;
          }
          thread?.remove();
        }
        updateCommentCountBadges(data.totalComments ?? 0);
      }
    }
  });

  cancelReplyBtn?.addEventListener('click', clearReplyTarget);

  form?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const content = (input?.value || '').trim();
    if (!content || !slug) return;

    if (submitBtn) submitBtn.disabled = true;
    try {
      const res = await fetch(`/api/interactions/${encodeURIComponent(slug)}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          parentId: activeParentId,
          replyTo: activeReplyTo,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.comment && listEl) {
        if (input) input.value = '';
        const c = data.comment;
        if (c.parentId) {
          const threadEl = listEl.querySelector<HTMLElement>(
            `.comment-thread[data-root-id="${CSS.escape(c.parentId)}"]`
          );
          const repliesUl = threadEl?.querySelector<HTMLElement>('.comment-replies');
          if (repliesUl) {
            repliesUl.hidden = false;
            repliesUl.appendChild(createReplyItemEl(c, c.parentId));
          } else {
            listEl.appendChild(createRootThreadEl(c));
          }
        } else {
          listEl.appendChild(createRootThreadEl(c));
        }
        clearReplyTarget();
        updateCommentCountBadges(data.totalComments ?? 0);
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}
