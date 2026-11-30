import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { groupCommits } from './group.js';
import { assertRepository, GitError, listCommits, parseRangeSpec, type RangeSpec } from './git.js';
import { parseCommit } from './parse.js';
import { renderNotes } from './render.js';

export const EXIT_OK = 0;
export const EXIT_RUNTIME_ERROR = 1;
export const EXIT_USAGE_ERROR = 2;

export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  /** Directory the command was started in. Relative paths are resolved against it. */
  cwd: string;
}

const HELP = `commit-story: release notes in Markdown from local git history

Usage:
  commit-story [range] [options]
  commit-story <from> <to> [options]

Range:
  <from>..<to>       commits reachable from <to> but not from <from> (e.g. v1.0.0..HEAD)
  <from>...<to>      commits reachable from either side but not both
  <ref>              shorthand for <ref>..HEAD
  <from> <to>        two refs, same as <from>..<to>
  (none)             the whole history up to HEAD

Options:
      --from <ref>   start ref (exclusive), default: beginning of history
      --to <ref>     end ref (inclusive), default: HEAD
  -o, --output <file>  write the notes to a file instead of stdout
  -t, --title <text>   title of the notes, default: "Release notes"
  -C, --cwd <dir>      run against the repository in <dir>, default: current directory
      --include-merges list merge commits in a "Merge Commits" section
  -h, --help         show this help
  -v, --version      show the version

Exit codes: 0 success, 1 runtime error (unknown ref, not a repository, ...), 2 usage error.
`;

class UsageError extends Error {}

function readVersion(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const raw = readFileSync(resolve(here, '..', 'package.json'), 'utf8');
  return (JSON.parse(raw) as { version: string }).version;
}

interface Plan {
  range: RangeSpec;
  label: string;
}

function planRange(positionals: string[], from: string | undefined, to: string | undefined): Plan {
  const hasFlags = from !== undefined || to !== undefined;
  if (positionals.length > 2) {
    throw new UsageError('Too many arguments. Pass one range or two refs.');
  }
  if (hasFlags && positionals.length > 0) {
    throw new UsageError('Use either --from/--to or a positional range, not both.');
  }

  if (hasFlags) {
    const range: RangeSpec = { from: from ?? null, to: to ?? 'HEAD', symmetric: false };
    return { range, label: range.from === null ? range.to : `${range.from}..${range.to}` };
  }

  const [first, second] = positionals;
  if (first === undefined) {
    return { range: { from: null, to: 'HEAD', symmetric: false }, label: 'HEAD' };
  }
  if (second !== undefined) {
    return { range: { from: first, to: second, symmetric: false }, label: `${first}..${second}` };
  }
  if (first.includes('..')) {
    return { range: parseRangeSpec(first), label: first };
  }
  return { range: { from: first, to: 'HEAD', symmetric: false }, label: `${first}..HEAD` };
}

/** Run the CLI. Returns the process exit code and never throws for expected failures. */
export async function run(argv: string[], io: Io): Promise<number> {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        from: { type: 'string' },
        to: { type: 'string' },
        output: { type: 'string', short: 'o' },
        title: { type: 'string', short: 't' },
        cwd: { type: 'string', short: 'C' },
        'include-merges': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });

    if (values.help === true) {
      io.stdout(HELP);
      return EXIT_OK;
    }
    if (values.version === true) {
      io.stdout(`${readVersion()}\n`);
      return EXIT_OK;
    }

    const plan = planRange(positionals, values.from, values.to);
    const repoDir = resolve(io.cwd, values.cwd ?? '.');
    await assertRepository(repoDir);

    const raw = await listCommits(plan.range, repoDir);
    const grouped = groupCommits(raw.map(parseCommit), { includeMerges: values['include-merges'] === true });
    const markdown = renderNotes({ title: values.title ?? 'Release notes', rangeLabel: plan.label, grouped });

    if (grouped.listed === 0) {
      io.stderr(`commit-story: warning: no commits to list in ${plan.label}\n`);
    }

    if (values.output === undefined) {
      io.stdout(markdown);
    } else {
      const target = resolve(io.cwd, values.output);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, markdown, 'utf8');
      io.stderr(`commit-story: wrote ${grouped.listed} commits to ${values.output}\n`);
    }
    return EXIT_OK;
  } catch (error) {
    if (error instanceof UsageError || isArgParseError(error)) {
      io.stderr(`commit-story: ${(error as Error).message}\nRun "commit-story --help" for usage.\n`);
      return EXIT_USAGE_ERROR;
    }
    if (error instanceof GitError) {
      io.stderr(`commit-story: error: ${error.message}\n`);
      return EXIT_RUNTIME_ERROR;
    }
    io.stderr(`commit-story: error: ${error instanceof Error ? error.message : String(error)}\n`);
    return EXIT_RUNTIME_ERROR;
  }
}

function isArgParseError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && String((error as { code: unknown }).code).startsWith('ERR_PARSE_ARGS');
}
