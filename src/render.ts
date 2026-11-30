import type { Grouped } from './group.js';
import type { ParsedCommit } from './types.js';

export interface RenderInput {
  title: string;
  /** Human readable description of the range, e.g. `v1.0.0..HEAD`. */
  rangeLabel: string;
  grouped: Grouped;
}

function shortHash(hash: string): string {
  return hash.slice(0, 7);
}

function entry(sectionId: string, commit: ParsedCommit): string {
  const hash = `\`${shortHash(commit.hash)}\``;
  if (sectionId === 'breaking') {
    const text = commit.breakingNote ?? commit.description;
    return `- ${scopePrefix(commit)}${text} (${hash})`;
  }
  if (commit.type === null || sectionId === 'merges') {
    return `- ${commit.subject} (${hash})`;
  }
  return `- ${scopePrefix(commit)}${commit.description} (${hash})`;
}

function scopePrefix(commit: ParsedCommit): string {
  return commit.scope === null ? '' : `**${commit.scope}:** `;
}

/** Render the release notes as Markdown. Output ends with a single newline. */
export function renderNotes({ title, rangeLabel, grouped }: RenderInput): string {
  const lines: string[] = [`# ${title}`, ''];

  const count = `${grouped.listed} ${grouped.listed === 1 ? 'commit' : 'commits'}`;
  const skipped =
    grouped.skippedMerges > 0
      ? `, ${grouped.skippedMerges} merge ${grouped.skippedMerges === 1 ? 'commit' : 'commits'} not listed`
      : '';
  lines.push(`Range: \`${rangeLabel}\` (${count}${skipped})`, '');

  if (grouped.sections.length === 0) {
    lines.push('_No changes in this range._', '');
    return lines.join('\n');
  }

  for (const section of grouped.sections) {
    lines.push(`## ${section.title}`, '');
    for (const commit of section.commits) {
      lines.push(entry(section.id, commit));
    }
    lines.push('');
  }
  return lines.join('\n');
}
