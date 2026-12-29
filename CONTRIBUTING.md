# Contributing

0. Outside contributors sign the Contributor Licence Agreement before their first pull request
   is merged (text to be added), so the project can also be offered under a commercial licence.
1. Branch from `main`. Use conventional commits (`feat(api): ...`, `fix(web): ...`).
2. Every change ships with a test that fails without it.
   Keep unit and integration suites in the nearest module’s `__tests__/` directory. Script tests
   live in `scripts/__tests__/`. Browser specs stay in their existing `e2e/` trees.
3. `pnpm lint && pnpm typecheck && pnpm test` must pass before you open a pull request.
   A change to the web app also runs every browser test, smoke and journeys:
   `pnpm --filter @open-lms/e2e test:e2e` (see `e2e/README.md`).
   - CI on a pull request lints, type-checks, tests and builds only the changed packages and the
     packages that depend on them (`turbo --affected`). A change to a root file every package
     reads (root `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, root
     `tsconfig*.json`, `eslint.config.mjs`, `packages/config`, `.nvmrc`, `ci.yml`,
     `scripts/turbo-scope.mjs`) checks everything. A push to `main` always checks everything.
   - CI runs only the `@smoke` browser tests, capped at 20 per project to keep PR time flat. A pull
     request that changes nothing they load skips them (`browserSmoke` in `scripts/turbo-scope.mjs`).
     New browser tests go in `e2e/specs/journeys/<feature>/` unless they belong in the smoke
     suite.
   - The slow suites (a clean install, every way to sign in, upgrade, backup, Helm) do not start on a
     push. A change to sign-in, the database or an install gets the label `ready-to-merge` once it is
     approved: that starts the suites it needs, once. Main runs six of them every four hours, and all
     of them once a day.
4. Never commit customer names, keys, internal URLs, or assets under a paid licence.
5. New dependencies must have an AGPL-compatible licence on the allow-list in `scripts/allowed-licenses.mjs`.
6. A database change edits `packages/db/src/schema.ts` and adds a migration with
   `pnpm --filter @open-lms/db db:generate`; never edit a migration that has already shipped.
   If it changes a table that was there before, add `SET LOCAL lock_timeout = '5s';` as its first
   statement and `SET LOCAL lock_timeout TO DEFAULT;` as its last, by hand. Then it gives up instead of
   holding everyone up behind a long read. [0079](packages/db/migrations/0079_deleted_courses.sql) shows how.

To give main a version number, see [Make a release](docs/releasing.md).
