<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Toolchain

pnpm installs packages, and Node.js builds and serves the app. Bun formats, lints, and runs the tests and the TypeScript scripts. `pnpm install` downloads the version pinned in `devEngines.runtime` in `package.json`, locally and in CI, so CI needs no `setup-bun`. Go through `pnpm` (`pnpm lint`, `pnpm exec bun …`), because a `bun` from the system can be another version. Keep `node` in that list: without it, `npm` and `npx` refuse to run here.

| Task                  | Command                                                         |
| --------------------- | --------------------------------------------------------------- |
| Format / check        | `pnpm fmt` / `pnpm fmt:check`                                   |
| Lint / fix            | `pnpm lint` / `pnpm lint:fix`                                   |
| Unit tests            | `pnpm test:unit`                                                |
| Database tests        | `pnpm test:db` (skipped unless `DATABASE_URL` is in your shell) |
| All tests, own DB     | `pnpm test:local` (throwaway Postgres in Docker, no setup)      |
| Typecheck             | `pnpm typecheck` (`tsc`)                                        |
| Run a TypeScript file | `pnpm exec bun path/to/script.ts`                               |

- Lint rules live in `.oxlintrc.json` and format options in `.oxfmtrc.json`. Bun reads both; the `oxlint` and `oxfmt` packages are not installed. `oxlint-disable` comments work.
- Keep `env = false` in `bunfig.toml`. Without it Bun loads `.env`, and the database tests run against the database in it.
- Stay on Node.js for `next` (build, dev, start), `prisma` and `tsc`.
- Tests import from `node:test` and `node:assert`. Unit tests are `*.test.ts(x)` and database tests are `*.db-test.ts`.
- `scripts/toolchain.test.ts` fails if a retired tool, an unpinned Bun or an uncapped `bun lint` comes back.
