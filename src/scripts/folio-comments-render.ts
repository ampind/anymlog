export interface FolioSheetCommentItem {
  author: string;
  content: string;
  displayTime?: string;
  replyTo?: string;
  isAdmin?: boolean;
}

/**
 * Renders the 02d dark-stage Folio comments bottom-sheet list items.
 */
export function renderFolioSheetComments(
  listEl: HTMLElement | null,
  titleEl: HTMLElement | null,
  items: FolioSheetCommentItem[]
): void {
  if (!listEl || !titleEl) return;
  titleEl.textContent = `留言（${items.length}）`;
  listEl.replaceChildren();

  if (items.length === 0) {
    const emptyLi = document.createElement('li');
    emptyLi.className = 'py-8 text-center font-body text-[13.5px] text-[#ECEAE4]/55';
    emptyLi.textContent = '尚无留言，写下第一句吧。';
    listEl.appendChild(emptyLi);
    return;
  }

  items.forEach((cmt) => {
    const li = document.createElement('li');
    li.className = 'py-4 flex flex-col gap-1.5';

    const top = document.createElement('div');
    top.className = 'flex items-baseline justify-between gap-2';

    const authorWrap = document.createElement('div');
    authorWrap.className = 'inline-flex items-center gap-1.5 min-w-0';

    const authorSpan = document.createElement('span');
    authorSpan.className = 'font-body text-[13.5px] font-medium text-[#A9CFB9] truncate';
    authorSpan.textContent = cmt.author;
    authorWrap.appendChild(authorSpan);

    if (cmt.isAdmin) {
      const badge = document.createElement('span');
      badge.className =
        'px-1.5 py-0.5 rounded-sm bg-[#244C39]/75 border border-[#A9CFB9]/25 font-body text-[10px] leading-none text-[#A9CFB9] shrink-0';
      badge.textContent = '作者';
      authorWrap.appendChild(badge);
    }

    const timeSpan = document.createElement('span');
    timeSpan.className = 'font-mono text-[12px] text-[#ECEAE4]/60 tabular-nums shrink-0';
    timeSpan.textContent = cmt.displayTime || '刚刚';

    top.append(authorWrap, timeSpan);

    const bodyP = document.createElement('p');
    bodyP.className = 'font-body text-[14.5px] leading-[1.65] text-[#ECEAE4] break-words';
    if (cmt.replyTo) {
      const replySpan = document.createElement('span');
      replySpan.className = 'text-[#A9CFB9]/80 text-[13.5px] mr-1';
      replySpan.textContent = `回复 ${cmt.replyTo}：`;
      bodyP.append(replySpan, document.createTextNode(cmt.content));
    } else {
      bodyP.textContent = cmt.content;
    }

    li.append(top, bodyP);
    listEl.appendChild(li);
  });
}
