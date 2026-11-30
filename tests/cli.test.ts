import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { run } from '../src/run.js';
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

interface Result {
  code: number;
  stdout: string;
  stderr: string;
}

async function cli(cwd: string, ...args: string[]): Promise<Result> {
  let stdout = '';
  let stderr = '';
  const code = await run(args, {
    cwd,
    stdout: (t) => (stdout += t),
    stderr: (t) => (stderr += t),
  });
  return { code, stdout, stderr };
}

function section(markdown: string, title: string): string[] {
  const lines = markdown.split('\n');
  const start = lines.indexOf(`## ${title}`);
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  return (end === -1 ? rest : rest.slice(0, end)).filter((l) => l.startsWith('- '));
}

describe('success', () => {
  it('groups the commits after a tag', async () => {
    const repo = history();
    const { code, stdout, stderr } = await cli(repo.dir, 'v1.0.0..HEAD');

    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(stdout.startsWith('# Release notes\n')).toBe(true);
    expect(stdout).toContain('Range: `v1.0.0..HEAD` (9 commits, 1 merge commit not listed)');

    expect(section(stdout, 'Breaking Changes')).toEqual([
      expect.stringMatching(/^- \*\*api:\*\* clients must use the v2 endpoint \(`[0-9a-f]{7}`\)$/),
    ]);
    expect(section(stdout, 'Features').map((l) => l.replace(/ \(`.*$/, ''))).toEqual([
      '- **api:** drop v1 endpoint',
      '- **parser:** add range parsing',
    ]);
    expect(section(stdout, 'Bug Fixes')).toHaveLength(2);
    expect(section(stdout, 'Documentation')).toHaveLength(1);
    expect(section(stdout, 'Tests')).toHaveLength(1);
    expect(section(stdout, 'Chores')).toHaveLength(1);
    expect(stdout).not.toContain('first feature');
  });

  it('puts commits that match no type under Uncategorized', async () => {
    const repo = history();
    const { stdout } = await cli(repo.dir, 'v1.0.0..HEAD');
    expect(section(stdout, 'Uncategorized').map((l) => l.replace(/ \(`.*$/, ''))).toEqual([
      '- wip: experiment',
      '- update stuff quickly',
    ]);
  });

  it('leaves merge commits out by default and keeps the commits they brought in', async () => {
    const repo = history();
    const { stdout } = await cli(repo.dir, 'v1.0.0..HEAD');
    expect(stdout).not.toContain("Merge branch 'feature'");
    expect(stdout).not.toContain('## Merge Commits');
    expect(stdout).toContain('**ui:** correct button colour');
  });

  it('lists merge commits with --include-merges', async () => {
    const repo = history();
    const { stdout } = await cli(repo.dir, 'v1.0.0..HEAD', '--include-merges');
    expect(section(stdout, 'Merge Commits').map((l) => l.replace(/ \(`.*$/, ''))).toEqual([
      "- Merge branch 'feature'",
    ]);
    expect(stdout).toContain('(10 commits)');
    expect(stdout).not.toContain('not listed');
  });

  it('gives the same notes for a range, two refs and --from/--to', async () => {
    const repo = history();
    const a = await cli(repo.dir, 'v1.0.0..HEAD');
    const b = await cli(repo.dir, 'v1.0.0', 'HEAD');
    const c = await cli(repo.dir, '--from', 'v1.0.0', '--to', 'HEAD');
    const d = await cli(repo.dir, 'v1.0.0');
    expect(b.stdout).toBe(a.stdout);
    expect(c.stdout).toBe(a.stdout);
    expect(d.stdout).toBe(a.stdout);
  });

  it('uses --title and --cwd', async () => {
    const repo = history();
    const elsewhere = makeEmptyDir();
    cleanups.push(elsewhere.cleanup);
    const { code, stdout } = await cli(elsewhere.dir, '-C', repo.dir, '--title', 'Release v1.1.0', 'v1.0.0..HEAD');
    expect(code).toBe(0);
    expect(stdout.startsWith('# Release v1.1.0\n')).toBe(true);
  });

  it('writes to --output and keeps stdout empty', async () => {
    const repo = history();
    const out = makeEmptyDir();
    cleanups.push(out.cleanup);
    const { code, stdout, stderr } = await cli(out.dir, '-C', repo.dir, 'v1.0.0..HEAD', '-o', 'notes/out.md');
    expect(code).toBe(0);
    expect(stdout).toBe('');
    expect(stderr).toContain('wrote 9 commits to notes/out.md');
    const written = readFileSync(join(out.dir, 'notes', 'out.md'), 'utf8');
    expect(written).toContain('## Uncategorized');
  });

  it('lists the whole history when no range is given', async () => {
    const repo = history();
    const { stdout } = await cli(repo.dir);
    expect(stdout).toContain('Range: `HEAD`');
    expect(stdout).toContain('first feature');
    expect(stdout).toContain('initial commit');
  });
});

describe('edge cases', () => {
  it('handles an empty range: exit 0, a note in the output, a warning on stderr', async () => {
    const repo = history();
    const { code, stdout, stderr } = await cli(repo.dir, 'HEAD..HEAD');
    expect(code).toBe(0);
    expect(stdout).toContain('_No changes in this range._');
    expect(stderr).toContain('warning: no commits to list');
  });

  it('handles a range that only contains merge commits', async () => {
    const repo = createRepo();
    cleanups.push(repo.cleanup);
    repo.commit('chore: base');
    repo.git('checkout', '-q', '-b', 'side');
    repo.commit('feat: side work');
    repo.git('checkout', '-q', 'main');
    repo.commit('chore: main work');
    const base = repo.git('rev-parse', 'HEAD');
    repo.git('merge', '-q', '--no-ff', 'side', '-m', 'Merge side');
    // Range from the merge's first parent: the side commit plus the merge itself.
    const { stdout } = await cli(repo.dir, `${base}..HEAD`);
    expect(stdout).toContain('1 merge commit not listed');
    expect(stdout).toContain('side work');
  });

  it('keeps a subject that contains markdown and shell characters as is', async () => {
    const repo = createRepo();
    cleanups.push(repo.cleanup);
    repo.commit('chore: base');
    repo.commit('update `$(touch pwned)` & "quotes" | pipes');
    const { stdout } = await cli(repo.dir, 'HEAD~1..HEAD');
    expect(stdout).toContain('- update `$(touch pwned)` & "quotes" | pipes');
    expect(existsSync(join(repo.dir, 'pwned'))).toBe(false);
  });
});

describe('failure', () => {
  it('fails with a clear error for an unknown ref', async () => {
    const repo = history();
    const { code, stdout, stderr } = await cli(repo.dir, 'v9.9.9..HEAD');
    expect(code).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toBe('commit-story: error: Unknown ref or not a commit: v9.9.9\n');
  });

  it('fails for an unknown end ref', async () => {
    const repo = history();
    const { code, stderr } = await cli(repo.dir, '--from', 'v1.0.0', '--to', 'nope');
    expect(code).toBe(1);
    expect(stderr).toContain('Unknown ref or not a commit: nope');
  });

  it('fails for a malformed range', async () => {
    const repo = history();
    const { code, stderr } = await cli(repo.dir, 'a..b..c');
    expect(code).toBe(1);
    expect(stderr).toContain('Invalid range');
  });

  it('fails outside a git repository', async () => {
    const dir = makeEmptyDir();
    cleanups.push(dir.cleanup);
    const { code, stdout, stderr } = await cli(dir.dir, 'v1.0.0..HEAD');
    expect(code).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toContain('Not a git repository');
  });

  it('fails when --cwd does not exist', async () => {
    const dir = makeEmptyDir();
    cleanups.push(dir.cleanup);
    const { code, stderr } = await cli(dir.dir, '-C', 'missing-dir');
    expect(code).toBe(1);
    expect(stderr).toContain('Cannot read directory');
  });

  it('fails in a repository without commits', async () => {
    const repo = createRepo();
    cleanups.push(repo.cleanup);
    const { code, stderr } = await cli(repo.dir);
    expect(code).toBe(1);
    expect(stderr).toContain('any commits');
  });

  it('does not run shell syntax or git options hidden in a ref', async () => {
    const repo = history();
    const marker = join(repo.dir, 'injected');
    const shell = await cli(repo.dir, `$(touch ${marker})..HEAD`);
    expect(shell.code).toBe(1);
    const semicolon = await cli(repo.dir, '--from', `v1.0.0; touch ${marker}`);
    expect(semicolon.code).toBe(1);
    const option = await cli(repo.dir, '--from=--output=injected', '--to', 'HEAD');
    expect(option.code).toBe(1);
    expect(option.stderr).toContain('Invalid ref');
    expect(existsSync(marker)).toBe(false);
    expect(existsSync(join(repo.dir, 'injected'))).toBe(false);
  });

  it('exits with 2 on usage errors', async () => {
    const repo = history();
    const unknown = await cli(repo.dir, '--nope');
    expect(unknown.code).toBe(2);
    expect(unknown.stderr).toContain('--help');

    const mixed = await cli(repo.dir, 'v1.0.0..HEAD', '--from', 'v1.0.0');
    expect(mixed.code).toBe(2);
    expect(mixed.stderr).toContain('not both');

    const many = await cli(repo.dir, 'a', 'b', 'c');
    expect(many.code).toBe(2);

    const flagLikeRef = await cli(repo.dir, '--upload-pack=x', 'HEAD');
    expect(flagLikeRef.code).toBe(2);
  });

  it('prints help and version', async () => {
    const repo = history();
    const help = await cli(repo.dir, '--help');
    expect(help.code).toBe(0);
    expect(help.stdout).toContain('Usage:');
    const version = await cli(repo.dir, '--version');
    expect(version.code).toBe(0);
    expect(version.stdout).toMatch(/^\d+\.\d+\.\d+\n$/);
  });
});

describe('built binary', () => {
  const bin = resolve(import.meta.dirname, '..', 'dist', 'cli.js');

  it('prints notes and exits 0', () => {
    const repo = history();
    const result = spawnSync(process.execPath, [bin, 'v1.0.0..HEAD'], { cwd: repo.dir, encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('## Features');
  });

  it('exits non-zero on an invalid range', () => {
    const repo = history();
    const result = spawnSync(process.execPath, [bin, 'nope..HEAD'], { cwd: repo.dir, encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Unknown ref or not a commit: nope');
    expect(result.stdout).toBe('');
  });

  it('exits non-zero outside a repository', () => {
    const dir = mkdtempSync(join(realpathSync(tmpdir()), 'commit-story-bin-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const result = spawnSync(process.execPath, [bin], { cwd: dir, encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Not a git repository');
  });
});
