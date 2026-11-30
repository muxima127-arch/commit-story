# Contributing

Thanks for taking the time. This is a small tool, so the process is short.

## Setup

You need Node.js 24 and git.

```sh
npm ci
npm run build
```

## Before you open a pull request

Run all four checks. CI runs the same ones.

```sh
npm run lint
npm run typecheck
npm run build
npm test
```

`npm test` builds first, because a few tests run the compiled `dist/cli.js`.

## Ground rules

- Keep git calls on `execFile` with an argument array. Never build a command string from a ref name or any other user input.
- Tests create their own temporary repository (see `tests/helpers/repo.ts`) and set the author inside it. They must not rely on your global git config, on the network or on the repository you cloned.
- A behaviour change needs a test: one for the case that works, one for the case that fails.
- Add dependencies only when the standard library cannot do the job. The runtime has none today.
- Use Conventional Commits for your commit messages (`feat:`, `fix:`, `docs:`, ...). This tool reads them, so it is good to eat our own cooking.

## Regenerating the example

`examples/release-notes.md` comes from a throwaway repository built by `scripts/make-example.mjs`.

```sh
npm run example
```

Commit hashes in that file change on every run, so only regenerate it when the output format changes.

## Reporting bugs

Open an issue with the command you ran, the output, and the output of `git --version` and `node --version`. If you can, include a minimal `git log --format='%H %P %s'` that reproduces the problem. Do not paste private commit messages.
