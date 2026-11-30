# commit-story

Release notes in Markdown, built from your local git history.

No account, no token, no network, no LLM. It reads `git log`, groups the commits by
[Conventional Commits](https://www.conventionalcommits.org/) type and prints Markdown.

## Problem

Writing release notes by hand means scrolling through `git log` and sorting commits into
groups. Hosted tools can do it, but they want a login, a token or a service that sees your
history. `commit-story` runs offline on a clone and does the sorting with plain rules, so the
same range always gives the same notes.

## Requirements

- Node.js 24 or newer
- git 2.24 or newer (it uses `--end-of-options`). Developed and tested with git 2.56.1.

## Install

The package is not published to a registry. Run it from a clone:

```sh
git clone <this repository>
cd commit-story
npm ci
npm run build
```

Then call it with `node dist/cli.js ...`. If you want a `commit-story` command on your PATH,
`npm link` does that (it is a global change, so it is up to you).

## Run

Run it inside the repository you want notes for, or point at it with `--cwd`.

```sh
# Everything since the tag v1.0.0
node dist/cli.js v1.0.0..HEAD

# The same range, written as two refs or as flags
node dist/cli.js v1.0.0 HEAD
node dist/cli.js --from v1.0.0 --to HEAD

# Shorthand: a single ref means <ref>..HEAD
node dist/cli.js v1.0.0

# Write to a file, set the title, list merge commits too
node dist/cli.js v1.0.0..HEAD --title "Release notes for v1.1.0" --output RELEASE_NOTES.md --include-merges

# Another repository
node dist/cli.js v1.0.0..HEAD --cwd ../other-project
```

| Flag | Meaning |
| --- | --- |
| `<from>..<to>` | Commits reachable from `<to>` but not from `<from>`. `<from>...<to>` is the symmetric difference. A missing side means `HEAD`. |
| `<from> <to>` | Two refs, same as `<from>..<to>`. |
| `--from <ref>`, `--to <ref>` | Same thing as flags. `--to` defaults to `HEAD`. Cannot be combined with a positional range. |
| `-o, --output <file>` | Write the notes to a file (parent folders are created). Nothing goes to stdout. |
| `-t, --title <text>` | Title line. Default: `Release notes`. |
| `-C, --cwd <dir>` | Repository directory. Default: the current directory. |
| `--include-merges` | List merge commits under "Merge Commits". |
| `-h, --help`, `-v, --version` | Help and version. |

With no range at all, the notes cover the whole history up to `HEAD`.

### Exit codes

| Code | When |
| --- | --- |
| 0 | Notes were produced, including an empty range (a warning goes to stderr). |
| 1 | Unknown ref, malformed range, not a git repository, repository without commits, git missing, file write error. |
| 2 | Usage error: unknown flag, `--from/--to` mixed with a positional range, too many arguments. |

Errors go to stderr as one line, for example `commit-story: error: Unknown ref or not a commit: v9.9.9`.

## Expected output

This is `examples/release-notes.md`, produced by running the CLI on a throwaway repository
(`npm run example` rebuilds it; hashes change on every run):

````markdown
# Release notes for v1.1.0

Range: `v1.0.0..HEAD` (9 commits, 1 merge commit not listed)

## Breaking Changes

- **api:** the /v1 endpoint is gone, use /v2 (`6351c9e`)

## Features

- **api:** drop the legacy endpoint (`6351c9e`)
- **cli:** add --output flag (`770d5a3`)

## Bug Fixes

- **ui:** use the right colour for warnings (`3682ba2`)
- **parser:** accept refs with slashes (`1465b6e`)

## Documentation

- explain how merge commits are treated (`5875d18`)

## Tests

- cover the empty range (`d9791a6`)

## Chores

- bump dev dependencies (`2957dc3`)

## Uncategorized

- wip: try a new layout (`8c110b5`)
- tweak spacing in the output (`39ae93f`)
````

How the notes are built:

- Sections come in a fixed order: Breaking Changes, Features, Bug Fixes, Performance,
  Refactoring, Documentation, Tests, Build System, Continuous Integration, Style, Chores,
  Reverts, Uncategorized, Merge Commits. Empty sections are left out.
- Recognised types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `style`,
  `chore`, `revert`. The type is case-insensitive, the scope is optional.
- A commit marked with `!` (`feat(api)!: ...`) or with a `BREAKING CHANGE:` footer is listed under
  Breaking Changes (using the footer text when there is one) and also in its own section.
- **Uncategorized** holds every commit that does not match: plain subjects, unknown types such as
  `wip:`, and malformed headers such as `feat add x`. The full subject is printed as written.
- Inside a section, commits keep the order of `git log` (newest first). Each line ends with the
  7 character hash.

### Merge commits

A merge commit has no change of its own: its content is already in the commits it merged, and
those are in the range. So by default merge commits are **not listed**, the commits they brought
in are, and the header says how many merges were left out (`1 merge commit not listed`).

With `--include-merges` they appear in a separate "Merge Commits" section with their original
subject. A merge commit never goes to a type section or to Uncategorized, even when its subject
looks like a Conventional Commit. Squash merges and rebase merges are ordinary commits and are
grouped by their own subject.

### Safety

git is started with `child_process.execFile` and an argument array, never through a shell, so a
ref such as `$(rm -rf ~)` or `v1; touch x` is just an unknown ref. Refs are resolved with
`git rev-parse --verify` first and only the resulting commit ids are handed to `git log`. Refs
that start with `-` are refused so they cannot be read as options.

## Tests

```sh
npm ci
npm test        # builds, then runs Vitest
```

Other checks: `npm run lint`, `npm run typecheck`, `npm run build`.

The tests create temporary git repositories with real `git` commands (see `tests/helpers/repo.ts`):
a merge commit, uncategorized commits, a breaking change, an empty range, an invalid range, a
directory that is not a repository and ref names that try to inject shell syntax or git options.
The author is set inside each temporary repository, `GIT_CONFIG_GLOBAL` and `GIT_CONFIG_NOSYSTEM`
are set in `tests/setup.ts` (this needs git 2.32 or newer), and nothing touches the network.

## Limitations

- Only the first line of a commit is parsed as the header. The body is read for `BREAKING CHANGE:`
  and nothing else.
- Only the 11 types above get a section. Custom types go to Uncategorized.
- No links to commits or issues, no dates, no authors, no contributor list.
- No "since the last tag" default. You pass the range, or you get the whole history.
- No `--first-parent`, no path filters, no JSON output, no configuration file.
- Section titles are in English and cannot be changed.
- Subjects are printed as written. Markdown in a commit subject is not escaped.
- Developed on macOS only. Linux and Windows are not tested locally. CI runs on Ubuntu, but that
  workflow has not been run yet.
- Not published to npm.

## License

MIT, see [LICENSE](LICENSE). Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md).
