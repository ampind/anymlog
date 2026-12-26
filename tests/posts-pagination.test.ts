import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAvailableMonths,
  extractPostMonth,
  filterPostsByMonth,
  formatMonthLabel,
} from '../src/scripts/studio-posts-pagination';

test('Month pagination: groups posts by YYYY-MM, auto-skips empty months, and yields all matches during search', () => {
  const posts = [
    { slug: 'p1', createdAt: '2026-12-24T12:00:00Z' },
    { slug: 'p2', createdAt: '2026-12-03T08:00:00Z' },
    { slug: 'p3', createdAt: '2026-10-19T15:00:00Z' },
    { slug: 'p4', displayTime: '2025-11-01 09:30' },
  ];

  assert.equal(extractPostMonth(posts[0]), '2026-12');
  assert.equal(formatMonthLabel('2026-12'), '2026年12月');
  assert.equal(formatMonthLabel('2026-03'), '2026年3月');

  const buckets = computeAvailableMonths(posts);
  assert.deepEqual(buckets, [
    { month: '2026-12', label: '2026年12月', count: 2 },
    { month: '2026-10', label: '2026年10月', count: 1 },
    { month: '2025-11', label: '2025年11月', count: 1 },
  ]);

  assert.deepEqual(
    filterPostsByMonth(posts, '2026-12', false).map((p) => p.slug),
    ['p1', 'p2']
  );
  assert.deepEqual(
    filterPostsByMonth(posts, '2026-10', false).map((p) => p.slug),
    ['p3']
  );
  assert.deepEqual(
    filterPostsByMonth(posts, 'all', false).map((p) => p.slug),
    ['p1', 'p2', 'p3', 'p4']
  );
  // Active search overrides single-month filter so cross-month hits are visible
  assert.deepEqual(
    filterPostsByMonth(posts, '2026-12', true).map((p) => p.slug),
    ['p1', 'p2', 'p3', 'p4']
  );
});
