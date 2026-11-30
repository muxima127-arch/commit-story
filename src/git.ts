import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import type { RawCommit } from './types.js';

const execFileAsync = promisify(execFile);

export type GitErrorKind = 'git-missing' | 'not-a-repo' | 'bad-ref' | 'bad-range' | 'git-failed';

/** An error with a message that is safe to show to the user as is. */
export class GitError extends Error {
  readonly kind: GitErrorKind;

  constructor(kind: GitErrorKind, message: string) {
    super(message);
    this.name = 'GitError';
    this.kind = kind;
  }
}

/**
 * Run git without a shell. Every argument is passed to the process as is, so
 * ref names and paths cannot be interpreted as shell syntax.
 */
export async function runGit(args: readonly string[], cwd: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync('git', ['-c', 'log.showSignature=false', ...args], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    });
    return stdout;
  } catch (error) {
    throw toGitError(error);
  }
}

interface ExecFailure {
  code?: number | string;
  stderr?: string;
  message?: string;
}

function toGitError(error: unknown): GitError {
  const failure = (error ?? {}) as ExecFailure;
  if (failure.code === 'ENOENT') {
    return new GitError('git-missing', 'git was not found. Install git and make sure it is on your PATH.');
  }
  const detail = (failure.stderr ?? failure.message ?? 'unknown error').trim();
  return new GitError('git-failed', `git failed: ${detail}`);
}

/** Fail with a clear error when `cwd` is not inside a git repository. */
export async function assertRepository(cwd: string): Promise<void> {
  try {
    const info = await stat(cwd);
    if (!info.isDirectory()) throw new Error('not a directory');
  } catch {
    throw new GitError('not-a-repo', `Cannot read directory: ${cwd}`);
  }
  try {
    await runGit(['rev-parse', '--git-dir'], cwd);
  } catch (error) {
    if (error instanceof GitError && error.kind === 'git-failed') {
      throw new GitError('not-a-repo', `Not a git repository: ${cwd}`);
    }
    throw error;
  }
}

/**
 * Resolve a user supplied ref (branch, tag, hash, `HEAD~3`, ...) to a full commit id.
 * Refs that start with `-` are refused so they can never be read as a git option.
 */
export async function resolveCommit(ref: string, cwd: string): Promise<string> {
  if (ref === '' || ref.startsWith('-') || /[\0\r\n]/.test(ref)) {
    throw new GitError('bad-ref', `Invalid ref: ${JSON.stringify(ref)}`);
  }
  try {
    const out = await runGit(['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`], cwd);
    return out.trim();
  } catch (error) {
    if (error instanceof GitError && error.kind === 'git-failed') {
      const hint = ref === 'HEAD' ? ' (does the repository have any commits yet?)' : '';
      throw new GitError('bad-ref', `Unknown ref or not a commit: ${ref}${hint}`);
    }
    throw error;
  }
}

export interface RangeSpec {
  /** Start ref (exclusive), or null for "from the beginning of history". */
  from: string | null;
  /** End ref (inclusive). */
  to: string;
  /** True for `a...b` (commits reachable from either side but not both). */
  symmetric: boolean;
}

/**
 * Split a range such as `v1.0.0..HEAD` or `a...b`. A missing side means HEAD, as in git.
 */
export function parseRangeSpec(spec: string): RangeSpec {
  const symmetric = spec.includes('...');
  const sep = symmetric ? '...' : '..';
  const parts = spec.split(sep);
  if (parts.length !== 2) {
    throw new GitError('bad-range', `Invalid range: ${JSON.stringify(spec)}. Use <from>..<to>.`);
  }
  const [left = '', right = ''] = parts;
  if (left.includes('..') || right.includes('..')) {
    throw new GitError('bad-range', `Invalid range: ${JSON.stringify(spec)}. Use <from>..<to>.`);
  }
  return { from: left === '' ? 'HEAD' : left, to: right === '' ? 'HEAD' : right, symmetric };
}

const FIELD = '\x1f';
const RECORD = '\x1e';

/**
 * List the commits in a range, newest first. Refs are resolved to commit ids
 * first, and only those ids are handed to `git log`.
 */
export async function listCommits(range: RangeSpec, cwd: string): Promise<RawCommit[]> {
  const to = await resolveCommit(range.to, cwd);
  const from = range.from === null ? null : await resolveCommit(range.from, cwd);

  let revisions: string[];
  if (from === null) {
    revisions = [to];
  } else {
    revisions = [`${from}${range.symmetric ? '...' : '..'}${to}`];
  }

  const out = await runGit(
    ['log', '--no-color', `--format=%H${FIELD}%P${FIELD}%s${FIELD}%b${RECORD}`, '--end-of-options', ...revisions],
    cwd,
  );
  return parseLog(out);
}

export function parseLog(output: string): RawCommit[] {
  const commits: RawCommit[] = [];
  for (const record of output.split(RECORD)) {
    const trimmed = record.replace(/^\n+/, '');
    if (trimmed === '') continue;
    const [hash = '', parents = '', subject = '', body = ''] = trimmed.split(FIELD);
    commits.push({
      hash,
      parents: parents === '' ? [] : parents.split(' '),
      subject,
      body: body.trim(),
    });
  }
  return commits;
}
