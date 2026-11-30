import type { ParsedCommit, RawCommit } from './types.js';

/** Conventional Commit types that get their own section. */
export const KNOWN_TYPES = [
  'feat',
  'fix',
  'perf',
  'refactor',
  'docs',
  'test',
  'build',
  'ci',
  'style',
  'chore',
  'revert',
] as const;

const HEADER = /^([A-Za-z]+)(?:\(([^()\r\n]+)\))?(!)?:[ \t]+(\S.*)$/;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE:[ \t]*(.*)$/m;

/**
 * Interpret one commit. A subject that is not `type(scope)!: description` with a
 * known type is left untyped (`type === null`) and ends up under "Uncategorized".
 */
export function parseCommit(raw: RawCommit): ParsedCommit {
  const isMerge = raw.parents.length > 1;
  const footer = BREAKING_FOOTER.exec(raw.body);
  const match = HEADER.exec(raw.subject);
  const candidate = match?.[1]?.toLowerCase();
  const isKnown = candidate !== undefined && (KNOWN_TYPES as readonly string[]).includes(candidate);

  if (!match || !isKnown || candidate === undefined) {
    return {
      ...raw,
      type: null,
      scope: null,
      description: raw.subject,
      breaking: false,
      breakingNote: null,
      isMerge,
    };
  }

  const bang = match[3] === '!';
  const note = footer ? (footer[1]?.trim() ?? '') : '';
  return {
    ...raw,
    type: candidate,
    scope: match[2]?.trim() ?? null,
    description: (match[4] ?? '').trim(),
    breaking: bang || footer !== null,
    breakingNote: note === '' ? null : note,
    isMerge,
  };
}
