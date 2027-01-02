# Upgrade a Docker Compose install

Run the upgrade from the repo root on the Compose host. Pause writes until you have checked
sign-in, courses and files. Keep the old images on the host.

**Keep your existing `.env`.** Older installs keep H2 inside the Keycloak container or in
the `keycloak-data` volume. Both need the upgrade. Compose refuses to start without
`KEYCLOAK_DB`. Never add it by hand or copy `.env.example` over your settings. You could
lose your accounts.

## Before you start

- Use Docker Compose 2.24.4 or later, Bash, GNU coreutils, `tar` and the
  [backup tools and settings](backup.md#take-a-backup). Create the S3 bucket if needed.
- Use the same `COMPOSE_ENV_FILE` (default `.env`), `COMPOSE_PROJECT_NAME` and exported backup
  settings as the running install. Run one upgrade at a time. If your env file isn't `.env`, run
  `export COMPOSE_ENV_FILE=/path/to/file` first, and the commands on this page use it. The first
  move needs a writable file. For a symlink, pass its real path. Later runs can use a link
  or a read-only file when `KEYCLOAK_DB=postgres` is already set.
- **Port 8080 closes to other machines.** Keycloak used to listen on every network interface.
  After the upgrade it listens only on `127.0.0.1`. If your reverse proxy runs on another
  machine, run one on this host and [set up HTTPS](deploy.md#compose) first.
- Allow space for a copy of H2 and an export of all realms. Keep the backup private.
- All six services must be healthy. If the old containers are stopped, use **start**, never
  **up**. Set the variable for this command only. Wait for health, then run the upgrade.
  If a previous move was interrupted, follow [recovery](#if-an-upgrade-fails) first.

```bash
KEYCLOAK_DB=postgres docker compose -f deploy/compose/docker-compose.yml \
  --env-file "${COMPOSE_ENV_FILE:-.env}" start
```

## Source builds

If you build from the README, run the first command and wait for success before the second.
The script backs up the LMS and upgrades only Keycloak. It needs no app registry.

```bash
scripts/upgrade.sh --keycloak-only
docker compose -f deploy/compose/docker-compose.yml \
  --env-file "${COMPOSE_ENV_FILE:-.env}" up --build
```

## Releases

The [releases page](https://github.com/creatium-ai/creatium-lms/releases) lists every numbered release,
each with ready images for `linux/amd64`. While that page is empty, use [source builds](#source-builds).

Get the files of the release and upgrade to it, with its number in place of `v0.2.0`. Read
[the manual changes](#manual-realm-changes-by-release) for every release you skip.

```bash
git fetch --tags
git checkout v0.2.0
scripts/upgrade.sh v0.2.0
```

Keep the two numbers the same: the Compose file and the scripts belong to that release's images.

## Images from your own registry

Publish both images from the same revision under a common registry prefix. Build `api` with
[api.Dockerfile](../deploy/docker/api.Dockerfile) and `web` with
[next.Dockerfile](../deploy/docker/next.Dockerfile) and `--build-arg APP=web`. Sign in to
the registry first.

For a shared tag, the following pulls `registry.example.org/open-lms/api:v1.10.0` and
`registry.example.org/open-lms/web:v1.10.0`. A prefix that ends in `-` continues the name instead:
`registry.example.org/open-lms-` pulls `registry.example.org/open-lms-api`.

```bash
export LMS_IMAGE_PREFIX=registry.example.org/open-lms
scripts/upgrade.sh v1.10.0
```

For immutable references, use the API manifest digest as the version and supply the matching
web manifest digest separately. Each is `sha256:` followed by 64 lowercase hexadecimal digits.
With both digests from your release in shell variables, run

```bash
LMS_WEB_DIGEST="$web_digest" scripts/upgrade.sh "$api_digest"
```

The script rejects the installed version and older numeric releases. It compares dotted numbers
with an optional `v` prefix and orders prereleases before the final release. Different opaque
tags and digests have no release order. Check their release history yourself. On the first run
the running API image supplies the previous tag or digest. A local source build defaults to
`dev`.

Use `scripts/upgrade.sh --force <version>` only for an intentional repeat or downgrade. It
still checks health and takes a backup. An older API may be incompatible with a newer database.
For recovery use the matching backup and images together.

## What to verify

1. The script checks that all six services are running and healthy, runs `scripts/backup.sh`,
   and prints the completed backup folder. Keep that path.
2. It pulls the images and stops Keycloak. On H2 it saves `keycloak-h2.tar` and runs
   `kc.sh export` on a copy with the old image. It imports every realm and its users into
   a new Postgres schema. It checks realm and user IDs, groups, password hashes and OTP secrets
   before naming the schema `keycloak`. It refuses to replace an existing schema. The old
   volume stays intact. [Keycloak export](https://www.keycloak.org/server/importExport)
   skips sessions and event history. Users must sign in again.

   Every upgrade recreates Keycloak. Only after a healthy start does the script replace
   `KEYCLOAK_DATA` or add `KEYCLOAK_DB=postgres` to the env file. Later runs save
   `keycloak.sql` for rollback and skip H2. `--keycloak-only` ends here.

3. For registry installs, it recreates the API. The existing `MIGRATE_ON_START=true` setting
   applies pending migrations before the API can answer `/ready`. Only then does it recreate
   web. Compose waits up to 600 seconds for each app.
4. The script checks all six services again, allowing up to 600 seconds for any remaining
   startup checks. Only then does it save the version and both image references in
   `.env.installed` (or `${COMPOSE_ENV_FILE}.installed`). Keep this file with the install for
   the next upgrade. The default path is ignored by Git and Docker.
5. Check `curl -fsS http://localhost:4000/health` for the release, sign in and open a known
   course and file before resuming writes.

## Restart with new settings

After a change in `.env`, run these lines in Bash, from the repo root. `docker compose restart` keeps
the old settings.

```bash
env_file=${COMPOSE_ENV_FILE:-.env}
compose=(docker compose -f deploy/compose/docker-compose.yml --env-file "$env_file")
if [[ -f $env_file.installed ]]; then
  compose+=(-f deploy/compose/images.yml --env-file "$env_file.installed")
fi
"${compose[@]}" up -d --wait --wait-timeout 600
```

For the API alone, end with `up -d --no-deps --wait api`.

**Don't leave out the `if` part.** Once you installed ready images, `.env.installed` names them. The first
Compose file alone would build the code in this folder instead and start that. The same lines start
the installed version again after a manual restore.

## More than one API

Compose and `scripts/upgrade.sh` run one API, so no older one is left once the new one is up. On
Kubernetes the old and the new API run side by side for a moment. **Don't edit the modules of a course
until no older API is running.**

An older API does not know uploaded videos as lessons. Its course editor leaves them out. When it saves
the modules, it can leave such a lesson where it was, even if its author took it out, and put another
lesson at the same place. If that happened, open the course once only new APIs run, take out what should
not be there, and save its modules. Saving puts every lesson at a place of its own again. Before you save,
people may be let past one of the two lessons in a course that is taken in order.

An older API does not know PDFs, Word files and slides as lessons either. It cannot show the modules of a
course that has one, and saving them can end in an error. A file lesson that it takes out can keep its file
in storage until the course is deleted for good.

An older API does not know collections as lessons either. It cannot show the modules of a course that has
one. **Don't add a collection to a course until no older API is running**, and don't go back to an older
release once a course has one.

An older API does not know that the groups of a course can do a lesson each by itself. It shows everyone
what all groups added. **Choose no groups for a lesson until no older API is running.**

What somebody added to such a lesson follows them: put in another group, that group reads it and the
one before does not.

An older API does not know assignments as lessons either. It cannot show the modules of a course that has
one. **Don't add an assignment to a course until no older API is running**, and don't go back to an older
release once a course has one.

For the release that adds lesson file upload retries, apply the database migration, roll out the new
API, and drain the old API instances before deploying the new web app. A lost upload response can be
retried without creating another file only if both requests reach an API that understands the upload
key. If either request reaches an older API, the retry can keep a second file and use quota again.

An older API does not know that somebody renews a certificate. A late score from an outside tool, or
taking back a completion that was marked by hand, can then finish the renewal without the work, and the
person gets a certificate. So renew no certificate, and take back no mark for people who renew, until no
older API is running.

For uploads that add a SCORM or cmi5 ZIP to a module, drain older API instances before relying on the
revision check. An older API accepts the request without checking `revision`. After the rollout, a
request that supplies a stale revision receives `409 modules_changed`. If an upload response was
lost, review the refreshed course before adding the package again. This change requires no migration.

**Don't delete a company's own fields for people, or a choice of one, until no older API is running.** An
older API does not know that people have values in them. It deletes a field together with what everybody has
in it, and does not say so. A choice that somebody has stays, but the answer is an error.

**Don't mark a lesson as optional until no older API is running.** An older API still counts it, so a
course can stay unfinished for somebody who has done every required lesson.

**Don't add a poll to a course until no older API is running.** An older API cannot show a course with
a poll in it, to its author or to its learners.

**Don't hide a lesson or a module until no older API is running.** An older API still shows it to
learners and counts it.

**Don't set when a lesson or a module opens until no older API is running.** An older API opens it at once. This also
goes for a lesson that waits for another one or for a score, and for one that opens for some people.

**Don't send or schedule a notification for chosen people or a saved group, and don't send a
reminder, until no older API is running.** An older API marks a scheduled one as sent, but nobody
gets it. It also cannot show the notification list while such a notification or a reminder is in it.

**Don't publish a policy, or change the words of one, until no older API is running.** An older API
knows only plain text and links. It shows a policy that was written in the editor as an empty one, and
people could accept it without having read it.

## Manual realm changes by release

Keycloak skips existing realms on import. Edits to `lms-realm.json` only reach new realms.
Check each release you skipped and apply its listed changes by hand.

- **Keycloak 26.8.4 Postgres upgrade** — No new realm changes. For earlier settings, see
  [admin sign-in](deploy.md#two-step-sign-in-for-admins) and
  [session limits](deploy.md#upgrade-an-existing-realm).
- **Roles from directory groups** — To use them, add the
  [**Group Membership** mapper](group-role-mappings.md) to `lms-web`. Without it, group
  mappings have no effect.
- **One-time code for admins:** Unless `REQUIRE_ADMIN_MFA` is on, nobody is asked for a code from an
  authenticator app anymore. That includes everyone who turned two-step sign-in on for themselves:
  admins, staff and learners.
  **To keep it, set `REQUIRE_ADMIN_MFA=true`** on the API and on Keycloak before you upgrade, and read
  [what every admin then needs](deploy.md#require-it-of-every-admin). A missing or empty value means off.
  If you set `REQUIRE_ADMIN_MFA` on the API only, nothing changes until Keycloak has it too. **On
  Render, look at `auth` before you upgrade:** if `api` has `REQUIRE_ADMIN_MFA=true` and `auth` does not,
  set it on `auth` as well. Otherwise `auth` stops asking for the code that `api` still wants, and admins
  cannot open the admin pages. Setting it on `auth` afterwards and redeploying puts everything back. Read
  [what you give up](deploy.md#two-step-sign-in-for-admins) with it off.
- **Look of the learner app:** Atlas is now the default, where it was Paper. A company that never picked a
  look on **Admin > Brand** changes to Atlas with the upgrade. To keep Paper for them, set
  `LEARNER_THEME=paper` on the web app before you upgrade. A look that was picked stays.
- **SAML sign-in for admins** — If schools sign in with SAML, run the
  [admin code setup](sign-in-saml.md#add-the-flow-to-an-existing-realm). Until then admins
  get 403 on admin pages when they use the school's button.
- **Sign-in page look** — To use the LMS look, open **Realm settings → Themes** in the `lms`
  realm and set **Login theme** to `open-lms`. The Compose stack and our Keycloak image include it.
- **Forgotten passwords** — If `.env` has the mail settings, the sign-in page gets a
  **Forgot password?** link by itself, and new passwords need at least 8 characters unless the realm
  has a password policy. Set the login theme above first, and read
  [who can use it](deploy.md#forgotten-passwords). If you don't want it, turn off **Forgot password**
  under **Realm settings → Login** after the upgrade. It then [stays off](deploy.md#turn-it-off).
- **Button back to the LMS** — After a password change, Keycloak shows a **Go to the LMS** button. It
  comes by itself where Keycloak starts with our script and `LMS_WEB_URL`. Otherwise set **Clients →
  lms-web → Home URL** to the web app's address.

## Files as lessons

The API shows lessons that are a PDF, Word file or slide deck from this release on. If you run several
API servers and update them one after the other, a course with such a lesson fails to open on the ones
you have not updated yet. Finish the update before authors add files, and don't go back to an older
release once they have.

Since this release a lesson can have [several files](library.md#several-files-in-one-lesson). An older
release knows the first one only. Once it has run for a day, its clean-up deletes the other files,
though lessons still use them. If you have to go back for longer, restore the backup of the file storage
with that of the database when you upgrade again.

## If an upgrade fails

Before a completed backup, the script exits without changing the stack. After a completed backup,
it stops at the first failure and prints recovery commands. A failed pull alone leaves the
running containers and database intact. Check what failed before replacing any data.

If the API says `canceling statement due to lock timeout`, something else held on to the database
for too long. Nothing was changed. Stop other tools that use the database, then upgrade again.

Keep writes paused. Run the printed commands in order in the same shell and directory,
stopping if any command fails. If the copy failed, restart the original container as shown.
API and web are still unchanged.

After a power cut, rerun the upgrade command. A `.env.keycloak-pending` link beside the
env file blocks another upgrade and points to the backup. Leave it in place. With that link
there, stop Keycloak first, because it may have started again by itself and the restore undoes
what people change in it:

```bash
KEYCLOAK_DB=postgres docker compose -f deploy/compose/docker-compose.yml \
  --env-file "${COMPOSE_ENV_FILE:-.env}" stop keycloak
```

Start the existing Postgres container if needed. Run the printed `bash …/restore-keycloak.sh` from
the trusted backup. It checks the archive and sets `KEYCLOAK_IMAGE` to the old local image ID.
It clears the link only after Keycloak is healthy.

- For H2, recovery removes the new env setting, sets aside this move's Postgres schema
  and restores the archive inside a fresh container. Use the upgrade script again before
  any `compose up`. Leave the old volume alone.
- For Postgres, recovery replaces only the Keycloak schema. Changes since the backup are not
  carried over. The replaced schema stays in the database as `keycloak_replaced_<time>`, in
  case the script ran long after the upgrade it belongs to.

Check sign-in and fix the cause before retrying. If H2 and a separate Keycloak schema
both exist, check which is current. Never drop a schema to force an import.

Recovery leaves a `kc_import_*` or `keycloak_replaced_*` schema behind. It holds password hashes
and is included in every later backup. Remove it once Keycloak runs on Postgres again, people
can sign in and you have a new backup. Check the name first, and never remove `keycloak` itself.

```bash
compose=(docker compose -f deploy/compose/docker-compose.yml --env-file "${COMPOSE_ENV_FILE:-.env}")
"${compose[@]}" exec postgres psql -U lms -d lms -c '\dn'
"${compose[@]}" exec postgres psql -U lms -d lms -c 'DROP SCHEMA <name from the list> CASCADE'
```

For an app rollback, the commands stop web, API and Keycloak, run
`scripts/restore.sh --yes` with the exact backup path, and restart the previous images. The
commands use the original local image IDs for tags, including a tag replaced by a forced pull.
No restore runs automatically. [Restore](backup.md#restore) replaces the LMS database and
overwrites saved object keys. Extra objects remain. Verify readiness, data and files before
reopening the install.

Run `pnpm test:scripts` for the Docker-free tests. The [Compose upgrade workflow](../.github/workflows/upgrade.yml)
builds main and PR images, upgrades both H2 layouts through a temporary registry and
checks health, images, data, signing keys, passwords and OTP after recreation and rollback. It runs
on pull requests that change something an upgrade goes through, on main once a day, and has to be
green before a release.
