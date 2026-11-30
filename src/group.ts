import type { ParsedCommit, Section } from './types.js';

/** Display order and titles of the type sections. */
const TYPE_SECTIONS: readonly { type: string; title: string }[] = [
  { type: 'feat', title: 'Features' },
  { type: 'fix', title: 'Bug Fixes' },
  { type: 'perf', title: 'Performance' },
  { type: 'refactor', title: 'Refactoring' },
  { type: 'docs', title: 'Documentation' },
  { type: 'test', title: 'Tests' },
  { type: 'build', title: 'Build System' },
  { type: 'ci', title: 'Continuous Integration' },
  { type: 'style', title: 'Style' },
  { type: 'chore', title: 'Chores' },
  { type: 'revert', title: 'Reverts' },
];

export interface GroupOptions {
  /** List merge commits in their own section instead of leaving them out. */
  includeMerges: boolean;
}

export interface Grouped {
  sections: Section[];
  /** Commits that appear in the notes (merge commits count only with `includeMerges`). */
  listed: number;
  /** Merge commits left out of the notes. */
  skippedMerges: number;
}

/**
 * Sort commits into sections. Empty sections are dropped. Order inside a
 * section follows the input order (`git log`: newest first).
 *
 * A breaking commit appears under "Breaking Changes" and again in its own type section.
 * Merge commits never enter a type section or "Uncategorized".
 */
export function groupCommits(commits: readonly ParsedCommit[], options: GroupOptions): Grouped {
  const merges = commits.filter((c) => c.isMerge);
  const regular = commits.filter((c) => !c.isMerge);

  const sections: Section[] = [];
  const breaking = regular.filter((c) => c.breaking);
  if (breaking.length > 0) {
    sections.push({ id: 'breaking', title: 'Breaking Changes', commits: breaking });
  }

  for (const { type, title } of TYPE_SECTIONS) {
    const list = regular.filter((c) => c.type === type);
    if (list.length > 0) sections.push({ id: type, title, commits: list });
  }

  const uncategorized = regular.filter((c) => c.type === null);
  if (uncategorized.length > 0) {
    sections.push({ id: 'uncategorized', title: 'Uncategorized', commits: uncategorized });
  }

  if (options.includeMerges && merges.length > 0) {
    sections.push({ id: 'merges', title: 'Merge Commits', commits: merges });
  }

  return {
    sections,
    listed: regular.length + (options.includeMerges ? merges.length : 0),
    skippedMerges: options.includeMerges ? 0 : merges.length,
  };
}
