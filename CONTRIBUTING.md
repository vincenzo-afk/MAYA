# Contributing to MAYA

Thank you for helping improve MAYA. Contributions should preserve the application’s privacy boundary, authenticated user scoping, typed API contracts, and documented companion behavior.

## Development setup

MAYA uses Node.js, TypeScript, React, Express, and `pnpm@10.4.1`.

```bash
git clone https://github.com/vincenzo-afk/MAYA.git
cd MAYA
pnpm install --frozen-lockfile
```

Configure the environment variables described in [`README.md`](./README.md#configuration) before running features that require Supabase or Groq.

## Local validation

Run the same checks used by continuous integration:

```bash
pnpm check
pnpm test
pnpm build
```

Use `pnpm format` to format the repository with Prettier. Do not enable the optional live credential tests unless the required service credentials are intentionally available in the local environment.

## Branches and commits

Create a focused branch from `main` using a descriptive prefix such as `feat/`, `fix/`, `docs/`, `test/`, or `chore/`. Use short imperative Conventional Commit-style messages, for example:

```text
feat: add mood journal filters
fix: handle expired verification links
```

Keep each commit focused. Avoid committing generated build output, local environment files, credentials, or private user data.

## Pull requests

A pull request should explain the user-facing or maintenance impact, list the validation commands that were run, identify documentation changes, call out database migrations, and describe any security or privacy implications. Include screenshots or a short recording when a visual interaction changes. Keep unrelated refactors out of feature pull requests.

Before requesting review, confirm that:

- `pnpm check`, `pnpm test`, and `pnpm build` pass locally.
- New behavior has deterministic test coverage where practical.
- User-owned reads and writes remain scoped to the authenticated user.
- New environment variables and deployment requirements are documented.
- Database schema changes include the corresponding migration updates.
- No secret, token, or private user content is included in the diff.

## Review and merge expectations

Reviewers should check correctness, privacy boundaries, input validation, accessibility, responsive behavior, test coverage, and operational impact. Maintainers may request changes before merging. The repository’s CI workflow is required to remain green for pull requests targeting `main`.

## Reporting issues

Use [GitHub Issues](https://github.com/vincenzo-afk/MAYA/issues) for reproducible bugs and feature requests. For security-sensitive reports, follow [`SECURITY.md`](./SECURITY.md) instead of publishing details in an issue.
