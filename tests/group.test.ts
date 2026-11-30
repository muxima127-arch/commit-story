import { describe, expect, it } from 'vitest';
import { groupCommits } from '../src/group.js';
import { parseCommit } from '../src/parse.js';
import { renderNotes } from '../src/render.js';

function commit(subject: string, opts: { body?: string; merge?: boolean; id?: string } = {}) {
  const id = (opts.id ?? subject).replace(/\W/g, '').padEnd(40, '0').slice(0, 40);
  return parseCommit({
    hash: id,
    parents: opts.merge === true ? ['p1', 'p2'] : ['p1'],
    subject,
    body: opts.body ?? '',
  });
}

describe('groupCommits', () => {
  const commits = [
    commit('fix(ui): button colour'),
    commit("Merge branch 'feature'", { merge: true }),
    commit('feat(api)!: drop v1', { body: 'BREAKING CHANGE: v1 removed' }),
    commit('update stuff quickly'),
    commit('wip: experiment'),
    commit('docs: readme'),
  ];

  it('orders sections and puts unmatched commits under Uncategorized', () => {
    const { sections } = groupCommits(commits, { includeMerges: false });
    expect(sections.map((s) => s.title)).toEqual([
      'Breaking Changes',
      'Features',
      'Bug Fixes',
      'Documentation',
      'Uncategorized',
    ]);
    const uncategorized = sections.find((s) => s.id === 'uncategorized');
    expect(uncategorized?.commits.map((c) => c.subject)).toEqual(['update stuff quickly', 'wip: experiment']);
  });

  it('leaves merge commits out by default and counts them', () => {
    const grouped = groupCommits(commits, { includeMerges: false });
    expect(grouped.skippedMerges).toBe(1);
    expect(grouped.listed).toBe(5);
    expect(grouped.sections.some((s) => s.id === 'merges')).toBe(false);
  });

  it('lists merge commits in their own last section when asked', () => {
    const grouped = groupCommits(commits, { includeMerges: true });
    expect(grouped.skippedMerges).toBe(0);
    expect(grouped.listed).toBe(6);
    expect(grouped.sections.at(-1)?.title).toBe('Merge Commits');
  });
});

describe('renderNotes', () => {
  it('renders sections, scopes and short hashes', () => {
    const grouped = groupCommits([commit('feat(api): add x', { id: 'abcdef1234' })], { includeMerges: false });
    const md = renderNotes({ title: 'Notes', rangeLabel: 'a..b', grouped });
    expect(md).toBe(
      ['# Notes', '', 'Range: `a..b` (1 commit)', '', '## Features', '', '- **api:** add x (`abcdef1`)', ''].join('\n'),
    );
  });

  it('says so when there is nothing to list', () => {
    const grouped = groupCommits([], { includeMerges: false });
    const md = renderNotes({ title: 'Notes', rangeLabel: 'a..a', grouped });
    expect(md).toContain('_No changes in this range._');
  });
});
