import { afterEach, describe, expect, it } from 'vitest';
import {
  assertRepository,
  GitError,
  listCommits,
  parseLog,
  parseRangeSpec,
  resolveCommit,
} from '../src/git.js';
import { buildReleaseHistory, createRepo, makeEmptyDir, type TestRepo } from './helpers/repo.js';

const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function history(): TestRepo {
  const repo = buildReleaseHistory();
  cleanups.push(repo.cleanup);
  return repo;
}

async function failure(promise: Promise<unknown>): Promise<GitError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GitError) return error;
    throw error;
  }
  throw new Error('expected a GitError');
}

describe('parseRangeSpec', () => {
  it('splits two and three dot ranges', () => {
    expect(parseRangeSpec('v1.0.0..HEAD')).toEqual({ from: 'v1.0.0', to: 'HEAD', symmetric: false });
    expect(parseRangeSpec('a...b')).toEqual({ from: 'a', to: 'b', symmetric: true });
  });

  it('treats a missing side as HEAD', () => {
    expect(parseRangeSpec('v1..')).toMatchObject({ from: 'v1', to: 'HEAD' });
    expect(parseRangeSpec('..v2')).toMatchObject({ from: 'HEAD', to: 'v2' });
  });

  it('rejects malformed ranges', () => {
    expect(() => parseRangeSpec('a..b..c')).toThrow(GitError);
    expect(() => parseRangeSpec('a...b...c')).toThrow(GitError);
  });
});

describe('parseLog', () => {
  it('splits records, parents and multi-line bodies', () => {
    const out = 'h1\x1fp1 p2\x1fsubject\x1fline1\nline2\n\x1e\nh2\x1f\x1fsecond\x1f\x1e';
    expect(parseLog(out)).toEqual([
      { hash: 'h1', parents: ['p1', 'p2'], subject: 'subject', body: 'line1\nline2' },
      { hash: 'h2', parents: [], subject: 'second', body: '' },
    ]);
  });
});

describe('against a real repository', () => {
  it('lists the commits after a tag, including the merge commit', async () => {
    const repo = history();
    const commits = await listCommits({ from: 'v1.0.0', to: 'HEAD', symmetric: false }, repo.dir);
    const subjects = commits.map((c) => c.subject);
    expect(subjects).toContain("Merge branch 'feature'");
    expect(subjects).toContain('fix(ui): correct button colour');
    expect(subjects).not.toContain('feat: first feature');
    expect(commits.filter((c) => c.parents.length > 1)).toHaveLength(1);
  });

  it('keeps the BREAKING CHANGE footer in the body', async () => {
    const repo = history();
    const commits = await listCommits({ from: 'v1.0.0', to: 'HEAD', symmetric: false }, repo.dir);
    const breaking = commits.find((c) => c.subject.startsWith('feat(api)!'));
    expect(breaking?.body).toBe('BREAKING CHANGE: clients must use the v2 endpoint');
  });

  it('returns nothing for an empty range', async () => {
    const repo = history();
    expect(await listCommits({ from: 'HEAD', to: 'HEAD', symmetric: false }, repo.dir)).toEqual([]);
  });

  it('rejects an unknown ref with a clear message', async () => {
    const repo = history();
    const error = await failure(resolveCommit('does-not-exist', repo.dir));
    expect(error.kind).toBe('bad-ref');
    expect(error.message).toContain('does-not-exist');
  });

  it('refuses refs that look like git options', async () => {
    const repo = history();
    const error = await failure(resolveCommit('--output=/tmp/should-not-exist', repo.dir));
    expect(error.kind).toBe('bad-ref');
  });

  it('reports a repository without commits', async () => {
    const repo = createRepo();
    cleanups.push(repo.cleanup);
    const error = await failure(resolveCommit('HEAD', repo.dir));
    expect(error.message).toContain('any commits');
  });

  it('detects a directory that is not a repository', async () => {
    const dir = makeEmptyDir();
    cleanups.push(dir.cleanup);
    const error = await failure(assertRepository(dir.dir));
    expect(error.kind).toBe('not-a-repo');
  });

  it('detects a directory that does not exist', async () => {
    const error = await failure(assertRepository('/definitely/not/a/real/dir'));
    expect(error.kind).toBe('not-a-repo');
  });
});
