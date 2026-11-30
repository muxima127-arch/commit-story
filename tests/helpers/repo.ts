import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface TestRepo {
  dir: string;
  git: (...args: string[]) => string;
  /** Create an empty commit with the given subject (and optional body). Returns its hash. */
  commit: (subject: string, body?: string) => string;
  cleanup: () => void;
}

/** Make an empty directory that is not a git repository. */
export function makeEmptyDir(): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'commit-story-test-'));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/** Create a throwaway repository whose identity is set locally, so no global config is needed. */
export function createRepo(): TestRepo {
  const { dir, cleanup } = makeEmptyDir();
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();

  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Test Author');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');

  const commit = (subject: string, body?: string): string => {
    const message = body === undefined ? [subject] : [subject, '', body];
    git('commit', '-q', '--allow-empty', '-m', message.join('\n'));
    return git('rev-parse', 'HEAD');
  };
  return { dir, git, commit, cleanup };
}

/**
 * Build the history used by most tests. The tag `v1.0.0` marks the release;
 * everything after it is the range under test.
 *
 *   chore: initial commit
 *   feat: first feature                      <- v1.0.0
 *   feat(parser): add range parsing
 *   fix: handle empty input
 *   docs: update readme
 *   feat(api)!: drop v1 endpoint             (BREAKING CHANGE footer)
 *   update stuff quickly                     (uncategorized)
 *   wip: experiment                          (unknown type, uncategorized)
 *   fix(ui): correct button colour           (on branch `feature`)
 *   Merge branch 'feature'                   (merge commit)
 *   test: add range cases
 */
export function buildReleaseHistory(): TestRepo {
  const repo = createRepo();
  repo.commit('chore: initial commit');
  repo.commit('feat: first feature');
  repo.git('tag', 'v1.0.0');

  repo.commit('feat(parser): add range parsing');
  repo.commit('fix: handle empty input');
  repo.commit('docs: update readme');
  repo.commit('feat(api)!: drop v1 endpoint', 'BREAKING CHANGE: clients must use the v2 endpoint');
  repo.commit('update stuff quickly');
  repo.commit('wip: experiment');

  repo.git('checkout', '-q', '-b', 'feature');
  repo.commit('fix(ui): correct button colour');
  repo.git('checkout', '-q', 'main');
  repo.commit('chore: bump dependencies');
  repo.git('merge', '-q', '--no-ff', 'feature', '-m', "Merge branch 'feature'");
  repo.commit('test: add range cases');
  return repo;
}
