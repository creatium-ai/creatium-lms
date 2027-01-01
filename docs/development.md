# For developers

How to run the whole LMS from its source code, how the code is laid out, and what is checked on
every change. To use the LMS, start with the [front page](../README.md).

## Run it on one server (development setup)

**Existing install?** Keep your `.env` and [upgrade first](upgrade.md). For a source build,
run `scripts/upgrade.sh --keycloak-only` before `up`. Never add `KEYCLOAK_DB` by hand to bypass
the upgrade.

For a **new install**, run the commands from the repository root on the Docker host. You need
Docker with Compose v2 or later (`docker compose` with `--wait`), OpenSSL, curl and at least
15 GB of [free disk space](deploy.md#free-disk-space).
The containers include Node.js and pnpm for the build.
Ports 3000 (web), 4000 (API), 5432 (PostgreSQL), 6379 (Valkey), 8080 (Keycloak) and
8333 (SeaweedFS) must be free.

Keep this development stack private. It uses HTTP and publishes ports 3000 and 4000 on all
interfaces. Keycloak stores accounts in PostgreSQL.
For a public address, add the settings in [HTTPS on one server](deploy.md#https-on-one-server)
to `.env` after step 4. Then use your own addresses in place of the `localhost` ones.

1. Copy the example settings.

   ```bash
   cp .env.example .env
   ```

   Leave `KEYCLOAK_DB=postgres` in place. Make the next three edits in `.env`.

2. Set `POSTGRES_PASSWORD` to the output of `openssl rand -hex 24`.
   Compose inserts the password directly into a database URL, so use URL-safe characters.

3. Set `KEYCLOAK_ADMIN_PASSWORD` to a different value from a second run of `openssl rand -hex 24`.

4. Set `BOOTSTRAP_ADMIN_EMAIL` to the first LMS admin's email address.

5. Start the services in the background. The command waits for the health checks.

   ```bash
   docker compose -f deploy/compose/docker-compose.yml --env-file .env up -d --build --wait
   ```

6. [Check the installation](deploy.md#check-the-installation). Expect
   `"ready":true` at [http://localhost:4000/ready](http://localhost:4000/ready) and
   **You are signed out** at [http://localhost:3000/](http://localhost:3000/).

7. Create the first admin's account. The command prints the address to open and a temporary
   password, which it shows only once.

   ```bash
   bash scripts/first-admin.sh
   ```

8. Sign in at the [admin area](http://localhost:3000/admin) and
   [finish the first sign-in](deploy.md#first-sign-in). Then open [organisation setup](deploy.md#organisation-setup) to name your organisation
   and save your choices.

See [Backup and restore](backup.md) and [Container images and licences](third-party-services.md).

### Test a fresh install

The optional [smoke test](../scripts/smoke.sh) uses a disposable project, `open-lms-smoke`,
on the same six ports. It ignores your `.env` and removes its own containers and volumes.
It needs Bash, OpenSSL, curl 7.84 or later, `jq` and Python 3.9 or later.

1. If the development stack is running, free the ports with
   `docker compose -f deploy/compose/docker-compose.yml --env-file .env stop`.
2. Run `bash scripts/smoke.sh` from the repository root.
3. If you stopped the development stack, run
   `docker compose -f deploy/compose/docker-compose.yml --env-file .env start`.

The [900-second budget](deploy.md#install-time) includes image pulls, builds and web
sign-in through sign-out. The test skips uploads and keeps `REQUIRE_ADMIN_MFA` off on its
API. The [admin sign-in workflow](../.github/workflows/admin-otp.yml) tests one-time codes separately.

## Layout

| Path                      | What it contains                                                            |
| ------------------------- | --------------------------------------------------------------------------- |
| `apps/web`                | Next.js learner and admin pages, including browser sign-in                  |
| `apps/api`                | Express API for courses, enrolments and progress                            |
| `packages/contracts`      | Shared request and response schemas (Zod)                                   |
| `packages/ui`             | Shared web components                                                       |
| `packages/maker-ui`       | Maker components, themes and icons                                          |
| `packages/db`             | PostgreSQL schema (Drizzle) and migrations                                  |
| `packages/connectors`     | Document connector interfaces and permission checks                         |
| `packages/standards`      | SCORM 1.2/2004, xAPI, cmi5 and LTI 1.3                                      |
| `packages/logger`         | JSON logs with redaction, request logging and opt-in OpenTelemetry tracing  |
| `packages/config`         | Shared TypeScript config                                                    |
| `deploy/compose`          | Development stack with PostgreSQL, Valkey, SeaweedFS, Keycloak, API and web |
| `deploy/docker`           | Container images                                                            |
| `deploy/offline`          | Plans for an air-gapped bundle                                              |
| `deploy/helm`             | Kubernetes chart for the API and web app                                    |
| [`e2e`](../e2e/README.md) | Playwright tests for desktop and phone, with a mock API                     |
| `docs`                    | Architecture, deployment and operations guides                              |

## Develop

For `pnpm dev` or database commands on the host, replace `change-me` in the root `.env` file's
`DATABASE_URL` with the same `POSTGRES_PASSWORD`. Keep `localhost:5432` in that URL.
Compose builds its own URL using the service name `postgres`. The host apps need ports 3000
and 4000 free.

```bash
nvm use            # Node 26
npm i -g pnpm@10  # Node 26 has no corepack
pnpm install
pnpm dev           # web :3000, api :4000
```

| Command          | Does                                  |
| ---------------- | ------------------------------------- |
| `pnpm test`      | Unit tests in every package (Vitest)  |
| `pnpm lint`      | ESLint                                |
| `pnpm typecheck` | TypeScript                            |
| `pnpm build`     | Builds everything (Turborepo, cached) |
| `pnpm format`    | Prettier                              |

Run one package: `pnpm --filter @open-lms/api test`.

## API document

The API describes itself as an OpenAPI 3.1 document, built from the routes and their Zod shapes
when it is first asked for, so there is no generated file to keep up to date. Get it from a running
install at `GET /openapi.json` (any signed-in person), or with no server at all:

```bash
pnpm --filter "@open-lms/api..." build
pnpm --silent --filter @open-lms/api openapi > openapi.json
```

A new route needs nothing extra to appear in it: `api.route({ ... })` is the whole step. No viewer
is shipped with the install; open the file in a viewer on your own machine. Details are in
`docs/api-document.md`.

## Audit log

What is recorded, what is not, and how to save it as a file are in `docs/audit-log.md`.

## Sample data

To fill an empty install with a believable organisation of 50 invented people (units, roles,
groups, courses, enrolments, skills and consent answers), run this against the database in `.env`:

```bash
ALLOW_SAMPLE_DATA=true pnpm --filter @open-lms/db db:seed
pnpm --filter @open-lms/db db:seed:remove
```

The second command takes it all out again and leaves every other organisation as it was. Loading
needs the setting on purpose, so it never happens by accident, and it creates no sign-in accounts.
How to run it in a compose install, which sample person to sign in as and what is in the data are
in `docs/sample-data.md`.

## Speed for a large company

`db:large` fills an empty database with a made-up company of 10,000 people, 200 courses and about
200,000 enrolments, and a small second one, then times what the busiest screens read. Give it a
database of its own: it refuses one that already holds a company.

```bash
export DATABASE_URL=postgres://lms:lms@localhost:5432/large   # a new, empty database
pnpm --filter @open-lms/db db:migrate
ALLOW_SAMPLE_DATA=true pnpm --filter @open-lms/db db:large fill      # some minutes
pnpm --filter @open-lms/db db:large measure                          # all reads, 20 runs each
pnpm --filter @open-lms/db db:large measure --only=people --runs=50 --json=people.json
```

`measure` calls the functions the API routes call and prints p50, p95 and the number of statements
of each read. A relative `--json` path starts at `packages/db`. The command ends with status 1 when
a p95 is over its budget; the budgets stand beside the reads in
`packages/db/src/large-company/measure/reads`. They are for a computer with nothing else going on,
so CI does not check them. What CI does check, in `plans.postgres.test.ts`, is that the reads once
found slow do not go back to reading whole tables.

## CI

- `ci.yml` starts seven jobs in parallel on pull requests and pushes to main. The quick job checks
  for secrets and private names, verifies dependency licences, checks formatting and types, and
  runs the script tests. Lint and build run separately. The build job includes browser smoke tests
  when needed. Four jobs split the API, web and database tests. The first also runs the smaller
  packages' tests. The final `check` requires all seven jobs to succeed, so a skipped or cancelled
  job also blocks it.
  On pull requests, CI uses the affected packages and Vitest's changed files to narrow the run.
  It always includes access, sign-in and company isolation checks and tests that read source files.
  Shared changes such as a database schema or lockfile update trigger a full test run, as does
  every push to main. See `scripts/ci-test-plan.mjs` for the selection rules.
- `smoke.yml`: builds the four images (api, web, keycloak, seaweedfs) and runs the clean-install smoke
  test. It runs on main, and on a pull request once it gets the label `ready-to-merge`.
- `browser-tests.yml` runs every browser test once a day and on manual dispatch. Pull requests run
  the smoke tests only, in `ci.yml`, and only when they change something those tests load.
- `backup.yml` runs a disposable backup and restore test nightly and on manual dispatch.
- `pr-gate.yml` runs the slow suites that a pull request needs once, when it gets the label
  `ready-to-merge`, and writes the commit status `merge-gate`.
- `main-suites.yml` runs six slow suites on main every four hours, if something was merged:
  `smoke.yml`, `real-install.yml` and the admin, SCIM, SAML and LDAP sign-in tests.
- `release-suites.yml` runs every slow suite on main once a day and on manual dispatch. A release
  needs it green, and `upgrade.yml` too.
- `scheduled-run-issues.yml` opens an issue when a scheduled run does not pass, and closes it when one
  does. It is assigned to the login in the repository variable `SCHEDULED_RUN_OWNER`.
