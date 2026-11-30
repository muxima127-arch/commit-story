// Builds a throwaway git repository, runs the built CLI on it and writes
// examples/release-notes.md. Run it with `npm run example` (it builds first).
// Commit hashes in the output differ on every run because commit times do.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const cli = join(root, 'dist', 'cli.js');
const output = join(root, 'examples', 'release-notes.md');
const dir = mkdtempSync(join(realpathSync(tmpdir()), 'commit-story-example-'));

const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (...args) => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8' });
const commit = (subject, body) =>
  git('commit', '-q', '--allow-empty', '-m', body === undefined ? subject : `${subject}\n\n${body}`);

try {
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Example Author');
  git('config', 'user.email', 'author@example.invalid');
  git('config', 'commit.gpgsign', 'false');

  commit('feat: first public version');
  git('tag', 'v1.0.0');

  commit('feat(cli): add --output flag');
  commit('fix(parser): accept refs with slashes');
  commit('docs: explain how merge commits are treated');
  commit('feat(api)!: drop the legacy endpoint', 'BREAKING CHANGE: the /v1 endpoint is gone, use /v2');
  commit('tweak spacing in the output');
  commit('wip: try a new layout');
  git('checkout', '-q', '-b', 'feature/colors');
  commit('fix(ui): use the right colour for warnings');
  git('checkout', '-q', 'main');
  commit('chore: bump dev dependencies');
  git('merge', '-q', '--no-ff', 'feature/colors', '-m', "Merge branch 'feature/colors'");
  commit('test: cover the empty range');

  execFileSync(process.execPath, [cli, 'v1.0.0..HEAD', '--cwd', dir, '--title', 'Release notes for v1.1.0', '--output', output], {
    stdio: ['ignore', 'inherit', 'inherit'],
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
