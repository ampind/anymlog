import { initPostEditDrawer } from './studio-post-edit-drawer';
import type { StudioTagStat } from './studio-tag-editor';

function buildTagStats(posts: Array<{ tags?: string[] }>): StudioTagStat[] {
  const counts = new Map<string, number>();
  for (const p of posts) {
    for (const tag of p.tags || []) {
      const clean = String(tag || '').trim();
      if (!clean) continue;
      counts.set(clean, (counts.get(clean) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));
}

export function initDetailAdminEdit(): void {
  const editBtn = document.getElementById('btn-post-admin-edit') as HTMLButtonElement | null;
  if (!editBtn) return;

  const slug = editBtn.dataset.postSlug || '';
  const displayTime = editBtn.dataset.displayTime || '';
  if (!slug) return;

  let cachedSkills: Array<any> = [];
  let cachedPosts: Array<any> = [];
  let cachedTagStats: StudioTagStat[] = [];

  const drawer = initPostEditDrawer({
    getSkills: () => cachedSkills,
    getAllPosts: () => cachedPosts,
    getAllTagStats: () => cachedTagStats,
    onSaved: async () => {
      window.location.reload();
    },
  });

  const labelEl = editBtn.querySelector('.edit-btn-label');

  editBtn.addEventListener('click', async () => {
    if (editBtn.disabled) return;
    editBtn.disabled = true;
    if (labelEl) labelEl.textContent = '载入中…';

    try {
      const [postsRes, skillsRes] = await Promise.all([
        fetch('/api/studio/posts'),
        fetch('/api/studio/skills'),
      ]);
      const [postsData, skillsData] = await Promise.all([postsRes.json(), skillsRes.json()]);

      if (!postsRes.ok || !postsData.ok || !Array.isArray(postsData.posts)) {
        throw new Error(postsData.error || '加载文章数据失败，请确认管理员会话有效');
      }

      cachedPosts = postsData.posts.map((p: any) => ({
        ...p,
        summary: p.excerpt || '',
      }));
      cachedSkills = skillsRes.ok && skillsData.ok && Array.isArray(skillsData.skills)
        ? skillsData.skills
        : [];
      cachedTagStats = buildTagStats(cachedPosts);

      const target = cachedPosts.find((p) => p.slug === slug);
      if (!target) {
        throw new Error('未找到该文章的源文件');
      }

      drawer.open({
        ...target,
        displayTime,
      });
    } catch (err: unknown) {
      alert((err as Error)?.message || '打开编辑器失败，请稍后重试');
    } finally {
      editBtn.disabled = false;
      if (labelEl) labelEl.textContent = '编辑';
    }
  });

  const deleteBtn = document.getElementById('btn-post-admin-delete') as HTMLButtonElement | null;
  if (deleteBtn) {
    const delLabelEl = deleteBtn.querySelector('.delete-btn-label');
    const postTitle = deleteBtn.dataset.postTitle || '';
    deleteBtn.addEventListener('click', async () => {
      if (deleteBtn.disabled) return;
      const hint = postTitle ? `《${postTitle}》` : '这篇文章';
      if (!window.confirm(`确认永久删除${hint}吗？关联的独占媒体附件也会一并清理，此操作不可撤销。`)) {
        return;
      }
      deleteBtn.disabled = true;
      if (delLabelEl) delLabelEl.textContent = '删除中…';
      try {
        const res = await fetch(`/api/studio/posts/${encodeURIComponent(slug)}`, {
          method: 'DELETE',
        });
        const data = await res.json().catch(() => ({ ok: false }));
        if (!res.ok || !data.ok) {
          throw new Error(data.error || '删除文章失败，请确认管理员会话有效');
        }
        window.location.replace('/timeline');
      } catch (err: unknown) {
        alert((err as Error)?.message || '删除失败，请稍后重试');
        deleteBtn.disabled = false;
        if (delLabelEl) delLabelEl.textContent = '删除';
      }
    });
  }
}
