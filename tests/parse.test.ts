import { describe, expect, it } from 'vitest';
import { parseCommit } from '../src/parse.js';
import type { RawCommit } from '../src/types.js';

function raw(subject: string, body = '', parents = ['p1']): RawCommit {
  return { hash: 'a'.repeat(40), parents, subject, body };
}

describe('parseCommit', () => {
  it('parses type, scope and description', () => {
    const c = parseCommit(raw('feat(parser): add range support'));
    expect(c).toMatchObject({
      type: 'feat',
      scope: 'parser',
      description: 'add range support',
      breaking: false,
      isMerge: false,
    });
  });

  it('parses a subject without scope', () => {
    const c = parseCommit(raw('fix: handle empty input'));
    expect(c).toMatchObject({ type: 'fix', scope: null, description: 'handle empty input' });
  });

  it('accepts an upper case type and normalises it', () => {
    expect(parseCommit(raw('Fix: typo')).type).toBe('fix');
  });

  it('marks a bang as breaking', () => {
    const c = parseCommit(raw('refactor(core)!: rename internals'));
    expect(c.breaking).toBe(true);
    expect(c.breakingNote).toBeNull();
  });

  it('reads a BREAKING CHANGE footer', () => {
    const c = parseCommit(raw('feat: new api', 'Some text.\n\nBREAKING CHANGE: the v1 endpoint is gone'));
    expect(c.breaking).toBe(true);
    expect(c.breakingNote).toBe('the v1 endpoint is gone');
  });

  it('leaves non conventional subjects untyped', () => {
    for (const subject of ['update stuff quickly', 'Fixed the thing', 'feat add x', 'feat:no space']) {
      const c = parseCommit(raw(subject));
      expect(c.type, subject).toBeNull();
      expect(c.description).toBe(subject);
    }
  });

  it('leaves unknown types untyped', () => {
    const c = parseCommit(raw('wip: experiment'));
    expect(c.type).toBeNull();
    expect(c.description).toBe('wip: experiment');
  });

  it('does not treat a footer in an untyped commit as breaking', () => {
    const c = parseCommit(raw('misc change', 'BREAKING CHANGE: x'));
    expect(c.breaking).toBe(false);
  });

  it('detects merge commits by parent count', () => {
    expect(parseCommit(raw("Merge branch 'x'", '', ['p1', 'p2'])).isMerge).toBe(true);
    expect(parseCommit(raw('feat: a', '', [])).isMerge).toBe(false);
  });
});
