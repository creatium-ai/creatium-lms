# Install the LMS

This page has every way to install and every setting. For the short version of one of them, see
[all guides](README.md).

**On this page**

- **Install:** [Compose](#compose), [Render](#render), [One container](#one-container), [Railway](#railway), [Google Cloud](#google-cloud), [CapRover](#caprover), [Coolify and Dokploy](#coolify-and-dokploy), [Vercel](#vercel)
- **Right after:** [Check the installation](#check-the-installation), [Create the first admin](#create-the-first-admin), [Web sign-in](#web-sign-in), [Email (invites)](#email-invites)
- **Sign-in:** [Sign in with an emailed code](#sign-in-with-an-emailed-code), [Forgotten passwords](#forgotten-passwords), [Two-step sign-in for admins](#two-step-sign-in-for-admins), [Sign-in settings](#sign-in-settings), [Session length](#session-length)
- **Courses:** [Uploaded videos](#uploaded-videos), [SCORM and cmi5 courses](#scorm-and-cmi5-courses), [Learning tools (LTI)](#learning-tools-lti)
- **Also:** [AI assistants (MCP)](#ai-assistants-mcp), [Encryption keys](#encryption-keys), [Install time](#install-time)

| Platform                                    | What you install                                                                       |
| ------------------------------------------- | -------------------------------------------------------------------------------------- |
| [Docker Compose](#compose)                  | Development stack on one host                                                          |
| [Helm](../deploy/helm/README.md)            | API and web on Kubernetes. Supply PostgreSQL, Valkey or Redis, S3 storage and Keycloak |
| [Render](#render)                           | Trial stack from `render.yaml`                                                         |
| [Railway](#railway)                         | Trial stack from a dashboard template or in an existing project                        |
| [Google Cloud](#google-cloud)               | Trial stack on one server in your own project                                          |
| [AWS](#aws)                                 | Trial stack on one server in your own account                                          |
| [CapRover](#caprover)                       | Trial stack from a one-click app                                                       |
| [Coolify and Dokploy](#coolify-and-dokploy) | Trial stack from one file with ready images                                            |
| [One container](#one-container)             | Trial on DigitalOcean App Platform, Heroku, Koyeb or Fly.io                            |
| [Vercel](#vercel)                           | Web app only. Requires an existing backend                                             |

**All one-click installs are for trials only.** For production, use infrastructure you control.
Render, Railway, Coolify, Dokploy and [DigitalOcean App Platform](#digitalocean-app-platform)
were each installed on a live account or server on 23 and 24 December 2026, and the first admin
signed in. So was Google Cloud on 25 December. AWS, CapRover, Heroku, Koyeb and Fly.io have not
been tested live yet.
Run local commands from the repository root.

Keycloak handles sign-in. Its `lms` **realm** holds the LMS users, roles and sign-in rules.
The **issuer** is that realm's public URL. For Keycloak at `https://auth.example.org`,
set `OIDC_ISSUER=https://auth.example.org/realms/lms` on both apps. The API's **audience**
identifies the intended client, `OIDC_AUDIENCE=lms-web`. Use URLs without a trailing slash.
Where a platform hands out Keycloak's address itself, set `KEYCLOAK_PUBLIC_URL` to it on both apps
instead. The issuer is then that address plus `/realms/lms`.

## Compose

Follow the [new install steps](development.md#run-it-on-one-server-development-setup) through
[creating the first admin](#create-the-first-admin). For an existing install, keep `.env`
and [upgrade first](upgrade.md). Never add `KEYCLOAK_DB` by hand during an upgrade.

This is a development setup. The `keycloak` service runs `start --import-realm` with PostgreSQL.
The `keycloak-db` job creates a separate login and schema. To give that login its own password,
set `KEYCLOAK_DB_PASSWORD` before first start or upgrade. It defaults to `POSTGRES_PASSWORD`.
Editing the file later does not reset either database password.

Every service starts again by itself after a crash or a reboot, if Docker starts with the machine
(`sudo systemctl enable docker`). One you stop with `docker compose stop` stays stopped.

An older install gets this for the web app and the API with its next [upgrade](upgrade.md). For the
other services, run this once after it. It restarts them, so sign-in and courses pause for a minute:

```bash
docker compose -f deploy/compose/docker-compose.yml --env-file "${COMPOSE_ENV_FILE:-.env}" up -d --no-deps --wait \
  postgres valkey storage keycloak
```

With [HTTPS on](#https-on-one-server), add `proxy` to the end of that line. An upgrade leaves the proxy
as it is.

To email invites, add the [SMTP settings](#email-invites) to `.env`. Compose also passes them
to Keycloak for [forgotten passwords](#forgotten-passwords). Email stays off until then.
To launch learning tools, add the [LTI settings](#learning-tools-lti) to `.env`. They are off until
then.

### HTTPS on one server

Compose has a proxy that gets certificates from [Let's Encrypt](https://letsencrypt.org/), renews
them and sends each address to the right service. It is off until you ask for it.

You need a server that the internet reaches on ports 80 and 443, and two names that point at it:
one for the LMS and one for sign-in.

1. Create DNS records for both names, such as `learn.example.org` and `auth.example.org`. Wait
   until they resolve to the server.
2. Open ports 80 and 443 on the server's firewall (443 for TCP and UDP). Nothing else on the server
   may use them.
3. Set these in `.env`. `LMS_WEB_URL` is already there with a local address, so change that line.

   ```dotenv
   COMPOSE_PROFILES=https
   LMS_WEB_URL=https://learn.example.org
   KC_HOSTNAME=https://auth.example.org
   KC_PROXY_HEADERS=xforwarded
   LMS_WEB_PORT=127.0.0.1:3000
   LMS_API_PORT=127.0.0.1:4000
   ```

   The last two keep the plain HTTP ports on the server itself. Leave them in: Docker opens
   published ports even when a firewall such as `ufw` blocks them.

4. On a new install, run the start command from the
   [install steps](development.md#run-it-on-one-server-development-setup). If the LMS runs already,
   [restart it](upgrade.md#restart-with-new-settings).
5. Open `https://learn.example.org`. The first certificate can take a minute.

If a page does not open, read the proxy's log:

```bash
docker compose -f deploy/compose/docker-compose.yml --env-file .env logs proxy
```

A setting that does not fit is named on a line that starts with `ERROR`. A certificate that does not
arrive is almost always DNS or a closed port 80. Fix that before you try again, because Let's
Encrypt limits how often it answers a name.

**What the proxy opens.** The web app, sign-in for the `lms` realm, and the API's addresses for other
systems: `/scim/v2`, `/mcp`, `/lti`, `/move` and the two under `/.well-known`. Those are on the LMS's own
name, and one more on the sign-in name [tells an assistant its client ID](#ai-assistants-mcp). So use `https://learn.example.org/scim/v2` for `SCIM_BASE_URL`,
`https://learn.example.org/mcp` for `MCP_RESOURCE_URL` and `https://learn.example.org` for
`LMS_PUBLIC_URL`. The rest of the API stays private.

**The Keycloak admin console is closed** to everyone. To open it for your own address, set
`KEYCLOAK_ADMIN_FROM=203.0.113.7` (several with spaces between them, ranges such as
`203.0.113.0/24` too), [restart](upgrade.md#restart-with-new-settings) and open `https://auth.example.org/admin`. The
scripts in this guide work without it. List public addresses only, never a private range such as
`172.16.0.0/12`: with some Docker setups every visitor reaches the proxy from Docker's own private
address, and the console would then be open to all.

**Your own certificate,** for a network without internet or a certificate your school bought: put
`fullchain.pem` and `privkey.pem` in one folder and set `TLS_CERT_DIR` to its full path. The
certificate must cover every name you use. The proxy then never contacts Let's Encrypt. After you
renew the files, restart the `proxy` service.

**SCORM and cmi5 courses** need a third name on another domain. Point it at the server and set
`SCORM_CONTENT_ORIGIN=https://lms-content.example.net`. One name is shared by all packages, so read
[what that means](#scorm-and-cmi5-courses) first. A name for each package
(`https://*.lms-content.example.net`) needs your own wildcard certificate in `TLS_CERT_DIR`.

The proxy tells browsers to use only HTTPS for these names for a year.

### Your own reverse proxy

To use a proxy you already have, leave `COMPOSE_PROFILES` out and set the other five lines of step 3.
Compose uses `KC_HOSTNAME` for both apps' issuers and `LMS_WEB_URL` for web sign-in and redirects.

Route HTTPS to `web:3000` and `keycloak:8080` on the Compose network. A proxy on the host
can use `127.0.0.1` on those ports. Overwrite incoming `X-Forwarded-*` headers with the
public host, HTTPS scheme and port 443. Restrict the Keycloak admin console. The web server calls
`api:4000` directly. The [Caddyfile](../deploy/compose/Caddyfile) shows which paths to open.
To use [SCORM courses](#scorm-and-cmi5-courses), also route their content host to `api:4000`.
They stay off until you set `SCORM_CONTENT_ORIGIN`.

**Importing many people** sends a CSV file of up to 5 MB to `web`. For 20,000 people the answer can
take a minute, and longer on a slow server. Let the proxy take the file and wait 5 minutes:

| Proxy                                                                  | Settings                                                                                                                                 |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| nginx                                                                  | `client_max_body_size 6m; proxy_read_timeout 300s;`                                                                                      |
| nginx's ingress controller, as `ingress.annotations` of the Helm chart | `nginx.ingress.kubernetes.io/proxy-body-size: 6m` and `nginx.ingress.kubernetes.io/proxy-read-timeout: '300'`                            |
| The proxy of `COMPOSE_PROFILES=https`                                  | None. It sets no limit of its own.                                                                                                       |
| Any proxy, when authors upload files as lessons                        | More: see [videos](#uploaded-videos), [PDFs, Word files and slides](#pdfs-word-files-and-slides) and [packages](#scorm-and-cmi5-courses) |

Keep a larger body size if you already set one. Unless you change it, nginx and its ingress controller
refuse files over 1 MB and stop waiting after 60 seconds. When only the waiting ends, the import still
finishes, and the page finds out by itself what was saved.

### Free disk space

Have at least 15 GB free before the first install. The images and the build take about 8 GB, and
at least 6 GB have to be free once the LMS runs, or it takes no course packages. The bundled file
store leaves the last 3 to 5 GB of the disk empty, so the more you have free, the more it holds:

| Free when the LMS starts | Files it takes    |
| ------------------------ | ----------------- |
| 5 GB or less             | None, or very few |
| 6 GB                     | About 1 GB        |
| 8 GB                     | About 3 GB        |
| 12 GB                    | Almost 7 GB       |

When it has no room for a file, the upload fails and nothing is added. The person reads that the
storage may be full, and the API's log says `a file was not stored, check the free disk space`.
Files stored before stay, and learners can still open them. Make room until more than 6 GB are
free, wait a minute and try again. No restart is needed.

Render gives the file store a 10 GB disk of its own. There it takes
files until that disk is full. A store on a completely full disk can fail to start again, with its
files intact. Make the disk larger, then start it again.

## Render

The [Blueprint](../render.yaml) is the deployment file. It defines `web`, `api`, `auth`
(Keycloak), `files` (SeaweedFS), `cache` (Valkey) and `lms-db` (PostgreSQL 17).
Check the cost of all six resources, including database storage and the `files` disk,
before deploying.

Learner records are stored in the Render account that deploys it. For production, use
infrastructure you control. On an existing install, redeploy `auth` from the updated
Dockerfile to get the fix for CVE-2026-127227.

1. [Open the Render deployment](https://render.com/deploy?repo=https://github.com/creatium-ai/creatium-lms)
   with access to the repository.
2. Deploy the Blueprint. Render asks for no values. The services take their public addresses from
   each other, and Render generates the secrets.
3. When every service is live, open the web URL and [create the admin account](#create-it-in-the-browser)
   there. Do it right away: until then, anyone who finds the address can.
4. [Check the installation](#check-the-installation), including the private `files` bucket.

If the page says the sign-in service did not answer, look for `LMS invite client applied.` in the
`auth` log. If you cannot sign in, look for `applied LMS_WEB_URL to lms-web` there.

**Inviting people works at once.** An invite makes the person's
[sign-in account](#accounts-made-by-an-invite). Email is off until you add the
[SMTP settings](#email-invites) to `api`, so pass on the link the invite shows. Add them to `auth`
too for [forgotten passwords](#forgotten-passwords).

**SCORM and cmi5 courses** stay off until you [set their content host](#scorm-and-cmi5-courses).

**Your own domains.** Render's own addresses are set for you. For another one:

- **The web app:** set `LMS_WEB_URL` on `web`, `api` and `auth`.
- **Sign-in:** set `KC_HOSTNAME` on `auth` to the full address, such as `https://auth.example.org`, and
  `OIDC_ISSUER` on `api` and `web` to that address plus `/realms/lms`.

Redeploy the three services. A later sync of the Blueprint keeps these values. It only sets
`LMS_WEB_DEFAULT_URL`, which counts while `LMS_WEB_URL` is not set. `REQUIRE_ADMIN_MFA_DEFAULT` on `auth`
works the same way for [`REQUIRE_ADMIN_MFA`](#two-step-sign-in-for-admins).

**An install from an older Blueprint** may still have `BOOTSTRAP_ADMIN_EMAIL` and
`FIRST_ADMIN_PASSWORD`. The page then stays off. Remove them once your admin has signed in. It also
keeps its own `OIDC_ISSUER`, which wins over the new
`KEYCLOAK_PUBLIC_URL`. Render does not ask for anything again.

Schedule [backups](backup.md#take-a-backup) on the private network with PostgreSQL 17
clients and AWS CLI v2. The API image lacks `pg_dump`.
Set `PGHOST` to the private `lms-db` host and `S3_ANONYMOUS=false` for signed access.
The [nightly recovery test](../.github/workflows/backup.yml) uses a disposable stack.

## One container

**Trials only. Of these four platforms, only DigitalOcean has been tested live.** Check the
cost of the app, database and storage first. Run one copy of the
[image](../deploy/one-container/Dockerfile) and allow 2 GB of memory. PostgreSQL runs separately. The database user needs permission to
create schemas and the `pg_trgm` extension, in a database with the `UTF8` encoding. If it may not create schemas, set
`DB_ONE_SCHEMA=true`, as the DigitalOcean template does. No Valkey service is needed.

Use the PostgreSQL connection URL from your provider, including its `sslmode`. With
`sslmode=require`, both clients require encryption. Use `verify-full` to check the server's
certificate and name as well.

The platform handles HTTPS. Send HTTP to `PORT` (default `8080`). Caddy answers `/health` as
soon as it starts. Allow a few minutes for migrations, sign-in at `/auth` and the web app at
`/`. `/up` answers 200 only once the web app is there, and DigitalOcean waits for it before it
says the app is live. For a custom domain, set `PUBLIC_URL` to the exact HTTPS origin, such as
`https://learn.example.org`, and redeploy. Set `LMS_NAME`, `LMS_ICON`, `LMS_LOGO` and `LMS_LOGO_ON_LIGHT`
on the app to change the [name and logos](learner-themes.md#name-the-install).

**Without a persistent disk at `/data`, uploaded files are lost on restart or redeploy.**
PostgreSQL keeps the records. To use an outside bucket instead of SeaweedFS,
set `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` and, if needed,
`AWS_REGION`. Use a private bucket just for this trial.

Set `BOOTSTRAP_ADMIN_EMAIL` to an address you control. Unless generated for you, make
`APP_SECRET` with `openssl rand -hex 32` in a private terminal and save it in a password manager.
Keep it unchanged. It sets the passwords for Keycloak administration, invites and local storage.
Keycloak takes its administrator password only at the first start, so after a change new invites
fail, and there is no console here to repair it.
Keep it and `DATABASE_URL` in the platform's secret settings.

To email invites and enable [forgotten passwords](#forgotten-passwords), set the
[SMTP settings](#email-invites) once on the app and redeploy. The API and Keycloak share them.
Without mail, copy each invite link and pass it on yourself. The Keycloak admin console is disabled.

### DigitalOcean App Platform

[Deploy to DigitalOcean](https://cloud.digitalocean.com/apps/new?repo=https://github.com/creatium-ai/creatium-lms/tree/main).
Enter `BOOTSTRAP_ADMIN_EMAIL` and select **Create App**. The
[template](../.do/deploy.template.yaml) includes a development database and sets `PUBLIC_URL`
from the app address. The install takes about ten minutes. DigitalOcean showed $32 a month for the
app and database in December 2026.

**Uploaded files are lost after every restart or new deploy,** because App Platform has no disk to
keep them on. Courses, people and results stay. Use outside storage for uploads you want to keep.

For the first sign-in, open the app's **Console** tab and run this. It prints the temporary
password. The email is the `BOOTSTRAP_ADMIN_EMAIL` you entered.

```bash
node /app/start.mjs --first-admin-password
```

If the right-click menu and Ctrl+C don't copy from the Console, type the password by hand. You
choose a new one right after signing in. SCORM and cmi5 packages stay off until
`SCORM_CONTENT_ORIGIN` has [an address of its own](#scorm-and-cmi5-courses).

You can leave `APP_SECRET` out for a short trial: the database's random password stands in. If that
password changes, for example when you move to a managed database, new invites fail and saved AI
provider keys have to be entered again. **If you may keep the install, set your own `APP_SECRET`
before the first start.**

### Heroku

[Deploy to Heroku](https://www.heroku.com/deploy?template=https://github.com/creatium-ai/creatium-lms)
and enter `BOOTSTRAP_ADMIN_EMAIL`. [app.json](../app.json) requests Postgres, generates
`APP_SECRET` and `FIRST_ADMIN_PASSWORD`, and starts with zero web dynos. Under **Settings →
Config Vars**, set `PUBLIC_URL` to the app's full HTTPS address and copy `FIRST_ADMIN_PASSWORD`.
Scale **web** to one dyno. Use outside storage to keep uploads.

### Koyeb

[Deploy to Koyeb](https://app.koyeb.com/deploy?type=git&name=open-lms&repository=github.com/creatium-ai/creatium-lms&branch=main&builder=dockerfile&dockerfile=deploy/one-container/Dockerfile&instance_type=medium&ports=8080%3Bhttp%3B%2F&env%5BDATABASE_URL%5D=&env%5BBOOTSTRAP_ADMIN_EMAIL%5D=&env%5BAPP_SECRET%5D=).
Set `BOOTSTRAP_ADMIN_EMAIL`, `APP_SECRET` and your PostgreSQL `DATABASE_URL` on the service.
The image uses `KOYEB_PUBLIC_DOMAIN` for its address. Mount a disk at `/data` or use outside
storage to keep uploads.

### Fly.io

Run `fly apps create <app>` with a unique name. Supply `DATABASE_URL`, `BOOTSTRAP_ADMIN_EMAIL`
and `APP_SECRET` as `KEY=value` lines on standard input to `fly secrets import --stage -a <app>`.
Run `fly deploy -a <app> --ha=false` from the repository root. [fly.toml](../fly.toml) requests
a 10 GB volume at `/data`. The default address is `https://<app>.fly.dev`.

### First sign-in on all four platforms

Use `FIRST_ADMIN_PASSWORD` if set. On DigitalOcean, use the command above. Otherwise
run this in a private Bash terminal with Node 26 from the repository root. Paste `APP_SECRET` at the prompt. Only the temporary password is shown.

```bash
set +x
read -rs -p 'APP_SECRET: ' APP_SECRET
printf '\n'
APP_SECRET="$APP_SECRET" node deploy/one-container/start.mjs --first-admin-password
unset APP_SECRET
```

Wait for `First admin account applied.` in the log. Open `/admin` and follow
[the first sign-in](#first-sign-in) through the IT admin check. Then set
`BOOTSTRAP_ADMIN_EMAIL=off`, remove `FIRST_ADMIN_PASSWORD` if set and restart. Inviting someone
also creates their sign-in account.

## Railway

Follow the [Railway recipe](../deploy/one-click/railway.md) once to create a template in
the dashboard. Whoever deploys a trial from its link has nothing to fill in.

**In an existing project**, use the recipe's images, network settings, volumes and variable
blocks. Keep existing credentials, data paths and private database and Redis URLs. Before
pasting, replace each `${{secret(32)}}` with the existing value or a fresh result from
`openssl rand -hex 32` in a private terminal. Keep the service references so each secret
reaches both ends. Adjust service names to match your project. If you set `OIDC_ISSUER`
on an older install, it still takes precedence over `KEYCLOAK_PUBLIC_URL`.

Start the data services and `files`, then `api`, then `auth` and `web`. If the project has no admin
yet, [create the account in the browser](#create-it-in-the-browser). With an admin,
`FIRST_ADMIN_PAGE` does nothing.

The recipe uses the public domain of `api` for [SCORM and cmi5 courses](#scorm-and-cmi5-courses).
To email invites, add the [SMTP settings](#email-invites) to `api` after deployment.
Set them on `auth` too for [forgotten passwords](#forgotten-passwords).

## Google Cloud

[![Open in Cloud Shell](https://gstatic.com/cloudssh/images/open-btn.svg)](https://shell.cloud.google.com/cloudshell/editor?cloudshell_git_repo=https://github.com/creatium-ai/creatium-lms&cloudshell_git_branch=main&cloudshell_tutorial=deploy/google-cloud/tutorial.md&show=terminal)

The button installs a trial on one server in your own Google Cloud project, with HTTPS. There is
nothing to fill in before it starts and no setting to look up.

1. Click the button, tick **Trust repo** and confirm. Google opens a black window with a short guide
   next to it.
2. Follow the guide: choose a project, then copy one line into the black window with a click and
   press **Enter**.
3. After 5 to 10 minutes a link appears. Open it and
   [create your admin account](#create-it-in-the-browser).

**No key is needed.** Every part of the LMS that can wait is off until an admin turns it on in
**Settings**: an [AI provider](ai-provider.md), learning tools and a staff directory. The install has
already made the addresses and encryption keys they need. Setup asks for your
[email account](#email-invites), and you can skip it. Until then an invite shows a link to pass on.

**What it makes.** One `e2-medium` server with a 30 GB disk, a fixed address, and a network that is
open on ports 80 and 443 only. Google charges your project for them, about 30 US dollars a month. The server
has no rights in the project. Nobody can create the admin account without the link, because it ends
in a code of this install.

**The addresses** come from sslip.io and nip.io, two free services that turn an IP address into names.
They are for trials. The LMS stops opening if such a service stops.

**A backup is made every day by itself:** a copy of the whole disk, with the database, files, settings
and encryption keys. It stays in your project for 14 days, off the server, so it is still there if
the server is lost. Google charges for the space the copies take. On an install from before this,
run `bash deploy/google-cloud/install.sh` once more to turn the backups on.

**To go back to a backup,** run `bash deploy/google-cloud/install.sh --restore` in the same window and
pick a day. The LMS is closed for a few minutes and keeps its address. How it was just before is kept
as one more backup, which stays until you delete it.

**To delete it** and stop paying, run `bash deploy/google-cloud/install.sh --remove` in the same
window. It deletes every course, person and file, all the backups, and nothing that it did not make
itself.

**On another cloud,** the same [server script](../deploy/one-click/server.sh) installs the LMS on any new
Ubuntu or Debian server with 4 GB of memory. Its first lines say what to paste where. It makes no
backups there: turn on your provider's daily backups or snapshots of the whole server.

## AWS

[The guide](../apps/web/app/_site/docs/guides/aws.md) has the link that opens a filled-in page in the
customer's own AWS account, and says what it costs, how to go back to a daily copy and how to delete
everything. The page is made from [template.yaml](../deploy/aws/template.yaml).

**What it makes.** A network with one subnet that is open on ports 80 and 443 only, a fixed address,
and one Ubuntu server with two encrypted disks. The data disk holds the database, files, settings and
encryption keys, and is copied every day. A role lets AWS make and delete those copies. The server
has no role unless you enable the Session Manager terminal.

**The stack is complete once the setup page answers over HTTPS.** Until then the server runs
[start.sh](../deploy/aws/start.sh), which prepares the data disk and starts the same
[server script](../deploy/one-click/server.sh) as Google Cloud. If a step fails, its reason is in the
stack's events.

**The setup link** ends in a code that the server makes itself. It is in the stack's outputs, where
everyone with `cloudformation:DescribeStacks` in the account can read it, and in no parameter or
user data. It has no use once the admin account is there. See
[Create it in the browser](#create-it-in-the-browser).

**To publish the template,** AWS needs it at an S3 address that everyone can read. After a merge to
main, wait until the images of that commit are published, run `bash deploy/aws/pin.sh >open-lms.yaml`
there and upload the file. It names the commit whose files and images a new server downloads, and
refuses one without images. Stacks that are there keep their own template, so a new server in one has
the same version of the LMS. The guide opens the file `open-lms.yaml` of the bucket
`creatium-lms-public`. Leave the link there without a region: a new AWS account only works in
[the one it was given](https://docs.aws.amazon.com/accounts/latest/reference/project-regions.html), and
refuses a link to another.

**To move a stack to a newer LMS,** give it a newer template. **Not tested on a live account yet,** so it
is not in the guide for customers.

1. In EC2, make a snapshot of the data disk by hand and wait until it is **Completed**. The new version
   changes the database, and only a copy leads back.
2. Update the stack with **Replace existing template** and the S3 address of the new one. Set
   **Server** to **Removed** and leave the rest, also **Start from a copy**.
3. Wait for `UPDATE_COMPLETE`. Update once more with **Use existing template** and set **Server** to
   **Running**. The stack is complete once the new version answers. If it fails, the reason is in the
   events.

Don't do it in one step. A server keeps the `start.sh` and `server.sh` of its first start, so one that
stays gets a restart at most: AWS says `UPDATE_COMPLETE`, and the LMS is still the old one.

To go back, use the old template and the snapshot in the same two steps, but with **Removed with its
disk** in the first. The snapshot stays until you delete it.

**The images** of Ubuntu in the template are fixed, one for each region, because a changed image makes
AWS replace the server. Renew them now and then from
[Ubuntu's list](https://cloud-images.ubuntu.com/locator/ec2/). A stack that is there takes a new image
only while its **Server** is set to **Removed**. An update in one step fails and changes nothing.

### AWS permissions

For a new stack with the public template, the default AWS encryption key and no CloudFormation
service role, the caller needs the actions below. Acknowledge `CAPABILITY_IAM`. If you use a
CloudFormation service role, give it the resource actions and allow the caller to pass that role.
These actions follow the template and have not been verified in a live account.

- To create and delete the stack, use `cloudformation:CreateStack` and `cloudformation:DeleteStack`.
  To follow the guide in the console, also allow `cloudformation:ListStacks`,
  `cloudformation:DescribeStacks`, `cloudformation:DescribeStackEvents`,
  `cloudformation:ListStackResources`, `cloudformation:GetTemplate`,
  `cloudformation:GetTemplateSummary` and `cloudformation:ValidateTemplate`.
- For the network, allow `ec2:CreateVpc`, `ec2:DescribeVpcs`, `ec2:DescribeVpcAttribute`,
  `ec2:DeleteVpc`, `ec2:DescribeAvailabilityZones`, `ec2:CreateSubnet`, `ec2:DescribeSubnets`,
  `ec2:DeleteSubnet`, `ec2:CreateInternetGateway`, `ec2:AttachInternetGateway`,
  `ec2:DescribeInternetGateways`, `ec2:DetachInternetGateway`, `ec2:DeleteInternetGateway`,
  `ec2:CreateRouteTable`, `ec2:DescribeRouteTables`, `ec2:AssociateRouteTable`,
  `ec2:DisassociateRouteTable`, `ec2:DeleteRouteTable`, `ec2:CreateRoute` and `ec2:DeleteRoute`.
- For the firewall and address, allow `ec2:CreateSecurityGroup`, `ec2:DescribeSecurityGroups`,
  `ec2:AuthorizeSecurityGroupIngress`, `ec2:RevokeSecurityGroupIngress`, `ec2:DeleteSecurityGroup`,
  `ec2:CreateNetworkInterface`, `ec2:DescribeNetworkInterfaces`, `ec2:DeleteNetworkInterface`,
  `ec2:AllocateAddress`, `ec2:DescribeAddresses`, `ec2:AssociateAddress`,
  `ec2:DisassociateAddress` and `ec2:ReleaseAddress`.
- For the server, disks and final snapshot, allow `ec2:DescribeImages`, `ec2:RunInstances`,
  `ec2:DescribeInstances`, `ec2:DescribeInstanceAttribute`, `ec2:DescribeInstanceStatus`,
  `ec2:TerminateInstances`, `ec2:CreateVolume`, `ec2:DescribeVolumes`, `ec2:AttachVolume`,
  `ec2:DetachVolume`, `ec2:DeleteVolume`, `ec2:CreateSnapshot`, `ec2:DescribeSnapshots`,
  `ec2:CreateTags`, `ec2:DescribeTags` and `ec2:DeleteTags`.
- For daily copies, allow `dlm:CreateLifecyclePolicy`, `dlm:GetLifecyclePolicy`,
  `dlm:DeleteLifecyclePolicy`, `dlm:ListTagsForResource`, `dlm:TagResource` and `dlm:UntagResource`.
- For the daily copy role, allow `iam:CreateRole`, `iam:GetRole`, `iam:TagRole`, `iam:ListRolePolicies`,
  `iam:ListAttachedRolePolicies`, `iam:PutRolePolicy`, `iam:GetRolePolicy`, `iam:DeleteRolePolicy`
  and `iam:DeleteRole`. Limit `iam:PassRole` to the daily copy role for `dlm.amazonaws.com`.

Deleting the stack leaves snapshots behind. Only the separate cleanup step needs `ec2:DeleteSnapshot`.

## CapRover

Use a Linux amd64 server with pull access to the four Open LMS images. Open
**One-Click Apps/Databases → TEMPLATE** and paste [caprover.yml](../deploy/one-click/caprover.yml).
Name the trial, enter `BOOTSTRAP_ADMIN_EMAIL` and keep the generated values.
**Enable HTTPS on both the web and auth apps. Sign-in only works after that.**

The file requests `restart: always` because the API exits if Postgres starts late. The API
retries file setup for about ten minutes. Keycloak waits for the API port before starting.
If setup stalls, check the data services, restart `api` and then `auth`.

Wait for `First admin account applied.` in the `auth` log. Read `FIRST_ADMIN_PASSWORD` in that
app's environment and follow the [first sign-in](#first-sign-in). Then
[check the installation](#check-the-installation).

Leave the mail settings empty during setup. To email invites, set the [SMTP settings](#email-invites)
on the `api` app. Set them on `auth` too for [forgotten passwords](#forgotten-passwords).

## Coolify and Dokploy

One file installs the whole LMS from ready images:
[deploy/one-click/docker-compose.yml](../deploy/one-click/docker-compose.yml). The server needs
no checkout or build.

**Before you start:**

- A server with 4 GB of memory, with Coolify or Dokploy on it.
- **HTTPS for two names,** one for the web app and one for sign-in. Sign-in does not work over plain
  HTTP on a public name.
- While our images are private, a token that may read packages on `ghcr.io`. **Coolify:** run
  `docker login ghcr.io` on the server, as the user Coolify connects with (usually `root`).
  **Dokploy:** add the registry in Dokploy itself. It doesn't use the server's own login.

### Coolify

1. Set a **wildcard domain** that starts with `https://` on the server, so new services get HTTPS names.
2. Create a resource of the type **Docker Compose Empty** and paste the file.
3. Under **Environment Variables**, enter the first admin's real address as `BOOTSTRAP_ADMIN_EMAIL`.
   Coolify makes the two addresses and all passwords itself.
4. Check that the domains of `web` and `auth` start with `https://`, then deploy.

### Dokploy

1. In a checkout of this repository, run `node scripts/dokploy-import.mjs` and copy what it prints.
2. Create an empty **Compose** service. Under **Advanced**, paste the text at **Import**.
3. Under **Environment**, enter the first admin's real address as `BOOTSTRAP_ADMIN_EMAIL`. For your own
   domains, also change `SERVICE_URL_WEB` and `SERVICE_URL_AUTH`. Both must start with `https://`.
4. Under **Domains**, edit both `web` and `auth`: enter your own domain if you have one, turn on **HTTPS**
   and choose **Let's Encrypt** as the **Certificate Provider**. Then deploy.

Use two domains of your own if you can. For a trial, the `sslip.io` names that Dokploy makes also work.
Dokploy notes there that HTTPS has no effect on them, but on version 0.31.13 both names got a
Let's Encrypt certificate, and sign-in worked.

### After the deployment

1. Wait until every service is healthy. The first start takes a few minutes.
2. Copy `SERVICE_PASSWORD_FIRSTADMIN` from the environment variables. It works for the first sign-in only.
3. Open `<web URL>/admin` and follow the [first sign-in](#first-sign-in).
4. [Check the installation](#check-the-installation).

If you cannot sign in, look for `First admin account applied.` in the `auth` log.
SCORM and cmi5 courses stay off.

Invites work at once. Pass on the link yourself until you add the [SMTP settings](#email-invites)
to the project's environment variables. The file passes them to `api` for invites and to `auth`
for [forgotten passwords](#forgotten-passwords).

Set `OPEN_LMS_VERSION` to a commit's full SHA to stay on one version. The default, `main`, is the newest.
Updating is a new deployment that pulls the images again. Take a [backup](backup.md#take-a-backup) first.

**An install that runs [deploy/compose](../deploy/compose/docker-compose.yml) on one of these platforms**
stays on that file: the new one starts with an empty database. Keep [upgrading it](upgrade.md) as before.

## Vercel

Use only with an existing API and Keycloak. Set the [web sign-in variables](#web-sign-in)
on the web project. Register its public URL on `lms-web` before you
[create the first admin](#create-the-first-admin) on the backend.

## Check the installation

1. Open the API readiness URL for your platform.

   | Platform          | URL                                                           |
   | ----------------- | ------------------------------------------------------------- |
   | Compose           | `http://localhost:4000/ready` on the host                     |
   | Coolify, Dokploy  | None needed: `api` is only healthy once `/ready` answers      |
   | Helm              | `http://127.0.0.1:4000/ready` through the port forward        |
   | Render            | `https://<api host>/ready`                                    |
   | Railway, CapRover | `http://<private api host>:4000/ready` on the private network |

   Expect `"ready":true`. This checks PostgreSQL and an HTTP response below 500 from
   storage. Even 403 or 404 counts. It does not check the bucket, Redis or sign-in.

2. Check the bucket. The API creates it at startup if it is missing. On the Compose host,
   run `curl -fsS http://127.0.0.1:8333/lms`.
   For signed access, follow the [private storage steps](#private-storage).
3. Open `<web URL>/admin` in a signed-out browser. You should see **Work email** and **Continue**.
   On upgrades, sign back in and verify your admin role in the **Account** menu.

### Private storage

Use AWS CLI v2 on a machine or job with access to the store. Substitute your region and
bucket if different.

1. Set `S3_ENDPOINT` to the storage URL, for example `http://<private files host>:8333`.
2. Provide the API's credentials securely. The AWS CLI reads `AWS_ACCESS_KEY_ID` and
   `AWS_SECRET_ACCESS_KEY`. On Render, Railway and CapRover, use the values of `S3_ACCESS_KEY_ID`
   and `S3_SECRET_ACCESS_KEY` on `files`.
3. Check access. This command should exit with status 0.

   ```sh
   aws --region us-east-1 --endpoint-url "$S3_ENDPOINT" s3api head-bucket --bucket lms
   ```

## Create the first admin

Use a local Keycloak account for setup. [Connect school sign-in](sign-in-saml.md) later.
Set `BOOTSTRAP_ADMIN_EMAIL` on the API before starting it. The API grants the LMS
`it_admin` role to that address at startup and links the account on a verified email match.
Once an admin of either admin role (`it_admin` or `admin`), given by hand, has signed in and is
active, the setting does nothing. If no such admin is left, it lets that address in again.
Self-registration is off. The Keycloak `master` administrator manages sign-in. In the
`lms` realm, the `lms-admin` role requires a one-time code (OTP). New admins do not get it. To have
every admin set up a code, [require it](#require-it-of-every-admin) before you create the account.

Use the full Keycloak and web URLs, including the scheme. On local Compose these are
`http://localhost:8080` and `http://localhost:3000`.

### Create it in the browser

Set `FIRST_ADMIN_PAGE=true` on the API and leave `BOOTSTRAP_ADMIN_EMAIL` empty. The Render, Railway and
Google Cloud installs do. With Helm, put it in the API Secret, not in `config`. The Compose file does not
pass it on, so there [create the account](#create-the-account) with the script. Whoever opens the web address first then gets **Create your admin account** in
place of sign-in. They choose their own password and go on to setup, so there is nothing to read
from a log or to remove afterwards.

**Anyone who can reach the address can be first,** so open it as soon as the install is live. To close
it to everyone else, set `FIRST_ADMIN_CODE` on the API to 16 or more characters that nobody can guess,
and open `<web URL>/admin#setup=<the code>`. The page then makes no account without that link. The
[Google Cloud](#google-cloud) and [AWS](#aws) installs do this for you.

The page is there only while all of this is true:

- Nobody has been added to the LMS, and setup was never finished.
- The account it made has no password yet.
- The API started less than four hours ago. To open the page again, restart the API.
  Any other restart opens it again too, such as a crash or one by your host.

Run one copy of the API until the admin exists, as the one-click installs do. With several, two people
at the same moment can both be told that it worked, while only one of them is the admin.

It needs [accounts made by an invite](#accounts-made-by-an-invite), which the one-click installs turn
on. The address typed counts as verified, as with every way here to create the first admin. If someone
else got in first, delete the install and deploy it again.

### Create the account

Only do this for an address you know belongs to the first admin. The command marks it as verified.

- **Compose:** run `bash scripts/first-admin.sh` from the repository root on the Docker host. It uses
  the address the running API has.

- **[CapRover](#caprover) and [Coolify and Dokploy](#coolify-and-dokploy)** make the account at the first start. Each section
  says where to read its password. If that fails, run the command below in a shell of the `auth`
  service, with the address the API has.

  ```bash
  BOOTSTRAP_ADMIN_EMAIL=admin@example.org bash /opt/keycloak/bin/create-first-admin.sh
  ```

- **Helm:** [create the account by hand](#create-the-account-by-hand) in your own Keycloak.

The command prints a temporary password once. With `REQUIRE_ADMIN_MFA=true` in its environment it
also gives the account the `lms-admin` role. If the address already has an
account, it stops and changes nothing. It needs the Keycloak administrator from the install, so run it
before you [replace that administrator](#replace-the-temporary-administrator).

If you stopped the command, or lost the password before the first sign-in, delete the account under
**Users** in the [Keycloak console](#create-the-account-by-hand) and run the command again. On
Compose the command can finish inside the container after you press Ctrl+C.

### First sign-in

Step 4 is only for an install that [requires a one-time code](#require-it-of-every-admin).

1. Open `<web URL>/admin`, select **Sign in** and use the email address and temporary password.
2. Enter your name. The LMS takes your name from here at the first sign-in.
3. Choose your own password.
4. If you are shown a QR code, scan it in an authenticator app and enter the code it shows.
   Setting up the app does not open the admin pages yet, so the LMS sends you back for a code. Wait for a **fresh code** in the app and enter it. If you are not asked, sign out and sign in
   again.
5. Open the **Account** menu. Confirm **Roles** includes **Admin** (`it_admin` in
   the API's `GET /me` response). If missing, keep the settings and check
   [two-step sign-in](#two-step-sign-in-for-admins).
6. Only after that check, remove the first admin settings.
   - On CapRover, and on a Render or Railway install that has them, remove `FIRST_ADMIN_PASSWORD` and `BOOTSTRAP_ADMIN_EMAIL`
     from `auth` and redeploy it. Then remove `BOOTSTRAP_ADMIN_EMAIL` from `api` and redeploy it.
   - On Coolify and Dokploy, remove the `FIRST_ADMIN_PASSWORD` line from `auth` and the
     `BOOTSTRAP_ADMIN_EMAIL` lines from `auth` and `api` in the Compose file. Clear
     `SERVICE_PASSWORD_FIRSTADMIN` and `BOOTSTRAP_ADMIN_EMAIL` in the project and redeploy.
   - On Compose clear `BOOTSTRAP_ADMIN_EMAIL` in `.env` and [restart](upgrade.md#restart-with-new-settings).
   - For one container, [turn off the first login](#first-sign-in-on-all-four-platforms).
   - For Helm, [update the Secret and restart the API](../deploy/helm/README.md#remove-the-bootstrap-email).
7. [Replace the temporary Keycloak administrator](#replace-the-temporary-administrator)
   if you used one.
8. On one-click installs, set `KC_ADMIN_CONSOLE=off` and redeploy `auth` if you turned it on.
   Keep the Compose console private. Helm users can restore their usual access restrictions.

### Accounts for other people

The API can make each person's account [when they are invited](#accounts-made-by-an-invite).
The one-click trials set this up for you. Without it, or for someone who is not invited,
use the command below.

Until school sign-in is connected, or for someone outside it, the same command creates an account
for one more person. Only use an address you know is theirs, because it is marked as verified.

```bash
bash scripts/first-admin.sh person@example.org
```

- **To let them in,** also add the person under **People** with the same address. Without that they
  can sign in, but the LMS tells them they are not on the list.
- **On hosted installs with shell access**, run
  `bash /opt/keycloak/bin/create-first-admin.sh person@example.org` in the Keycloak container.

**Do not use it for anyone who will sign in through a school, company or LDAP directory.** The
command cannot see a school account that has never signed in, so it would make a second, local
account. With LDAP, the directory sync then fails for that person.

It prints a temporary password once. Give it to the person by phone or in person, not in the same
message as the address. They choose their own at the first sign-in. If the temporary password no
longer works for them, someone else may have used it: delete the account and start again.

An address that already has an account is refused and nothing changes.

**Give learners `<web URL>/learner`.** `<web URL>` alone opens the admin sign-in for anyone who is
signed out. Someone who is signed in goes on to the admin area or to their learning, by their role.

#### Someone with an admin role

This is for `admin`, `it_admin` and `auditor`. Add `--admin` after the address. Where the install
[requires a one-time code](#require-it-of-every-admin), the account also gets the `lms-admin` role, so
Keycloak asks for one. Whoever uses the temporary password first also sets up that code, so give the
LMS role last:

1. Add the person under **People** without an admin role, and give them the password.
2. Ask them whether their first sign-in worked.
3. Only then give them their admin role in the LMS.
4. They open the LMS again and choose **Admin area** in their account menu (or open `<web URL>/admin`).
   If they set up a code, they enter a new one from the app.

For someone who already has an account and becomes an admin later, see
[two-step sign-in for admins](#two-step-sign-in-for-admins) instead.

#### Accounts made by an invite

With the settings below, inviting someone under **People** also makes their sign-in account,
and sending the invite again makes it if it is missing. The account has the invited address as its
username, is marked as verified and has no password. The person chooses their password on the page
their invite link opens, then signs in as usual. Nobody runs a command, and no temporary password
is passed on. [How it works](architecture/invite-sign-in-accounts.md) has the routes, the rules and
what was tested.

**Leave it off if people sign in through a school, company or LDAP directory.** The API cannot see
a directory account that has never signed in, so it would make a second, local account, as the
command above would.

| Variable on the API              | What it is                                                         | Default                    | Example                |
| -------------------------------- | ------------------------------------------------------------------ | -------------------------- | ---------------------- |
| `SIGN_IN_ACCOUNTS_URL`           | Keycloak's base address, as the API reaches it. No `/realms/` part | None                       | `http://keycloak:8080` |
| `SIGN_IN_ACCOUNTS_CLIENT_ID`     | The service client the API signs in as                             | None                       | `lms-accounts`         |
| `SIGN_IN_ACCOUNTS_CLIENT_SECRET` | That client's secret. Keep it where the install keeps its secrets  | None                       | `<client secret>`      |
| `SIGN_IN_ACCOUNTS_REALM`         | The realm the accounts are made in                                 | The realm in `OIDC_ISSUER` | `lms`                  |
| `SIGN_IN_ACCOUNTS_ADMIN_ROLE`    | The realm role that makes Keycloak ask for a one-time code         | `lms-admin`                | `lms-admin`            |

The API reads these once, at start, so restart it after a change. An empty value counts as not
set. The first three are needed. With none set it is off. With only some set it is also off, and
one warning at start names the missing ones. An address that is not an http(s) address stops the API at start. Without
`OIDC_ISSUER`, the realm is read from `OIDC_JWKS_URL`, then `OIDC_REALM`.

- **Compose.** Put the first three in the root `.env`, then start the stack again. The address is
  `http://keycloak:8080`, and the secret can be the output of `openssl rand -hex 32`. Keycloak makes
  the client itself.
- **Helm.** Put them all in the API Secret, as for the
  [mail password](../deploy/helm/README.md#email-invites). The chart's `config` does not take them.
- **Render, Railway, CapRover, Coolify and Dokploy** set the first three for you. Copy each link
  from the invite until you set up [email](#email-invites).

**Our Keycloak image and the Compose file make the service client at start-up** when
`SIGN_IN_ACCOUNTS_CLIENT_ID` and `SIGN_IN_ACCOUNTS_CLIENT_SECRET` are set on Keycloak as well. Its
log then says `LMS invite client applied.`

- **A new secret:** change it in both places and restart both. The old one stops working.
- **The secret** is 24 to 200 letters, digits or `. _ ~ + / = -`. The ID is lower case.
- **A client that is already there** is only used if Keycloak made it this way, or if you made it by
  hand with the steps below and set its own secret here. Any other keeps its secret and gets no
  rights, such as `lms-web` or the client of another system, and the log says so.
- **It needs the administrator** Keycloak was started with. If you
  [replaced it](#replace-the-temporary-administrator), the new one needs `manage-clients` and
  `manage-users` on the `lms-realm` client.
- **Turning this off again** leaves the client in Keycloak. Remove it there, in the list of **Clients**.

With any other Keycloak, create the service client once by hand. It may manage the accounts of its
own realm and nothing else:

1. Sign in at `<Keycloak URL>/admin` as an administrator and select the `lms` realm.
2. Under **Clients → Create client**, enter the client ID, for example `lms-accounts`.
3. Turn **Client authentication** on. Under **Authentication flow**, tick **Service accounts
   roles** and untick everything else, so nobody can sign in through this client.
4. Save without a redirect address.
5. Open the client's **Client scopes** tab, choose **Add client scope**, pick `kc-admin-api` and
   add it as **Default**. From Keycloak 26.8.2 the admin API takes only a token that carries this
   scope, and a new client does not get it. The scope gives no rights by itself: the role in the
   next step still decides what the client may do. On an older Keycloak that has no such scope,
   skip this step.
6. Under **Service accounts roles → Assign role**, filter by clients and assign `manage-users` of
   `realm-management`. Assign nothing else. With the scope above, that one role is all the API's
   calls need in Keycloak 26.8: finding and making an account, reading its credentials and
   roles, giving it an ordinary realm role such as `lms-admin`, and setting a password. It cannot
   give out `realm-management` roles it does not hold itself. **Whoever has this client's secret
   can take over any account in the realm, admins included,** so keep it only on the API and
   replace it if it may have leaked.
7. Under **Credentials**, copy the client secret into `SIGN_IN_ACCOUNTS_CLIENT_SECRET`.

Restart the API. Its log says `invite accounts are on`. Then invite an address you own and open the
link.

If no account appears, look for `invite account request failed` in the API's log. With
`status: 401` at the step `lookup` the `kc-admin-api` scope is missing from the client. With
`status: 403` the role is missing: check `manage-users`, and if it is there also assign
`view-users`. With `status: 401` at the step `token` the client ID or secret is wrong. After
adding the scope or the role there is nothing to restart: the API asks for a new token at its next
call.

- **The password** is 8 to 128 characters, and any password policy of the realm applies on top.
  It can be chosen once. After that the link never changes it. See
  [forgotten passwords](#forgotten-passwords).
- **Nobody is asked for a one-time code** unless the install
  [requires it](#require-it-of-every-admin). The next two points are only for such an install.
- **Someone invited as an admin or auditor** gets the `lms-admin` role on their account as it is
  made, before it has a password. Keycloak then asks them to set up a one-time code at their
  first sign-in, and the LMS gives them their admin role. If the role could not be given, the log
  says `invite account role failed`, and the page takes no password until it can: check that the
  realm has the role and the client the right above, then send the invite again.
- **Someone given one of these roles later,** under **People** or **Roles**, gets `lms-admin` on
  the account they have, and the page says so. Someone who has signed in is found by the account
  they signed in with, even if its email has changed in Keycloak. If a school's or company's sign-in is linked to that
  account, it is left alone, and the page says that someone must check the device first. The LMS role is
  given either way. See [two-step sign-in for admins](#two-step-sign-in-for-admins).
- **An address that already has an account** keeps it. One that can already be signed in to is
  never changed by an invite, not even for the role: the page tells the person to sign in. For an
  admin among them, remove the LMS role under **People** and give it again, or assign `lms-admin` by
  hand. One with no password yet gets its first one through the link.
- **With email off,** whoever sent the invite holds the link, so they could choose the person's
  first password. That is the same trust as passing on a temporary password by hand.
- **Keycloak not reachable.** The invite is still saved and sent, and the API logs
  `invite account failed`. Once Keycloak is back, opening the link makes the account, and so does
  sending the invite again. Until then the command above works.
- **A cancelled invite** does not remove the account, and the API never deletes one. Leave it
  unless you are sure: the invite may have used an account that was there before, and a new one
  may already have a password. Remove an account by hand only when all of this holds, and
  otherwise keep it:
  1. It was made for this invite. The API log has `invite account created` for that person, and
     in Keycloak **Users**, the account's **Details** show it was created at that time.
  2. It has no way in. Its **Credentials** and **Identity provider links** tabs are empty.
  3. It was never used. Its **Sessions** tab is empty, and the person never signed in: under
     **People** in the LMS they are deactivated without ever having been active.

### Create the account by hand

Use this for your own Keycloak, or when the command does not fit.

1. Sign in at `<Keycloak URL>/admin` as an administrator.
   - On Compose, use `admin` and `KEYCLOAK_ADMIN_PASSWORD`.
   - On one-click installs with a separate `auth` service, set `KC_ADMIN_CONSOLE=on` on `auth`.
     On Coolify and Dokploy, add it to the `auth` environment in the Compose file. Redeploy and
     use `admin` and `KC_BOOTSTRAP_ADMIN_PASSWORD`.
2. Select the `lms` realm.
3. Under **Users → Add user**, enter the person's first and last names. Use the exact
   `BOOTSTRAP_ADMIN_EMAIL` as both username and email.
4. Once you have confirmed ownership, turn on **Email verified** and select **Create**.
5. Only if the install [requires a one-time code](#require-it-of-every-admin): under **Role mapping →
   Assign role**, assign the `lms-admin` realm role to that user.
6. Under **Credentials → Set password**, save a unique password with **Temporary** on.
7. Continue with the [first sign-in](#first-sign-in).

For recovery, set `BOOTSTRAP_ADMIN_EMAIL` and restart the API only if no active `it_admin`
with a direct grant has signed in. A group grant does not block recovery. For a lost
device, use [authenticator recovery](#recover-a-lost-authenticator).

### Organisation setup

Open `/admin/setup` in the web app to choose your logo and color, add a first course and
invite people. Each step can be skipped. Change the company name later under **Settings → Company**.

An admin (`platform.manage`) can read their organisation's setup with `GET /admin/setup`.
A new organisation starts at version `0` with `completedAt` and `choices` both `null`.
Existing organisations on upgrade and the sample organisation have a completion date
but no saved choices.

Send `name` and the version you read to `PUT /admin/setup` to finish setup:

```json
{
  "name": "North School",
  "version": 0
}
```

Add `"finish": false` to change only the name and leave unfinished setup open. `choices` is
optional: `signIn`, `people` and `content` answers from an earlier version stay as they are
when you leave it out. A change raises the version and keeps the first completion date.
Repeating the current answers changes nothing. If the API returns
`409`, read the latest answers before saving again.

### Ready-made courses for every company

"Try a sample course" in setup adds one small built-in course. To give every company one or more
courses of your own instead, write them in a JSON file and give the API its path in
`LMS_SAMPLE_COURSE_FILE`. With Compose, also mount the file into the API container. With the
Helm chart, pass the file as [`sampleCourses`](../deploy/helm/README.md#ready-made-courses) instead.

```json
{
  "courses": [
    {
      "title": "Fire safety",
      "description": "What to do when the alarm goes.",
      "category": "Safety",
      "objectives": ["Find the nearest exit"],
      "modules": [
        {
          "title": "Lessons",
          "items": [
            {
              "type": "video",
              "title": "The alarm",
              "description": "What it sounds like",
              "url": "https://example.org/fire/alarm"
            }
          ]
        }
      ]
    }
  ]
}
```

- `type` is `link`, `video`, `assessment`, `coach`, `roleplay` or `simulation`, and is the
  label people see. Each one is a link, and is done when the learner says so. Only `https` addresses
  are taken.
- An item opens in a new tab. With `"openIn": "frame"` it plays inside the course page. Not every site
  allows that, so try it first.
- A `coach`, `roleplay` or `simulation` with `"openIn": "frame"` also needs `"mayRecord": true` to use
  the microphone, the camera and the screen. Give it only to a site you trust. No other type can have it.
- `description`, `category` and `objectives` can be left out. A course has at most 8 objectives.
- Give each course a title of its own, and at most 20 courses.
- `onlyFor` is a list of company ids, such as `["0b7c1d52-6f0e-4a35-9c1b-2d8e4f6a7b90"]`: the course is
  only for those companies. Left out, it is for every company. Other companies are never told that the
  course exists. See "Courses for some companies only" below.
- One course is enough. All courses for a company are added at once, published, and each link is also
  put in the Library. Admins see them in **Courses**. Nobody is enrolled.
- "Try a sample course" in setup opens the course, or the first one when there are several.

**Each company gets each course once.** A new company has its courses when its first admin signs in.
Companies that already exist get theirs in the background after the API starts, so there is no command
to run. Every 15 minutes the API looks for a company that was missed, for example after an error,
which the log shows. Several API servers can do this at once. A closed company gets them
after it opens again, and the organisation of the sample data gets none.

After that a course belongs to the company. If an admin renames or deletes it, it stays that way.

After a change to the file, start the API again. The Helm chart does that itself. A course added to
the file goes to every company it is for, and one whose `onlyFor` gained a company goes to that
company. A course that companies already have is not changed, and is not taken away when it leaves
the file or `onlyFor`. Keep its title in the file: with another title it counts as a new course, and
every company gets it again.

**Courses for some companies only.** `onlyFor` takes the id of a company and not its address, because
an address belongs to whoever signs up with it first. A file with an address in `onlyFor` is not used
at all, and the log says where it is. To find the id of the company with the address `north-school`:

```bash
compose=(docker compose -f deploy/compose/docker-compose.yml --env-file "${COMPOSE_ENV_FILE:-.env}")
"${compose[@]}" exec postgres psql -U lms -d lms -c \
  "SELECT id, name, slug FROM organisations WHERE slug = 'north-school'"
```

Leave out the `WHERE` part to see every company. Check the name before you copy the id. A company has
to exist before a course can name it. When the API starts, it logs a warning with each id that is no
company's.

A company that got one of these courses from setup in an earlier version counts as having had it. If an
admin deleted it, it does not come back.

The API reads the file when it starts. If the file cannot be used, the API still starts, the log
says what to fix, and setup offers the built-in sample.

## Web sign-in

The web app signs people in through Keycloak using OpenID Connect (OIDC). The `lms-web`
client uses PKCE, which ties the sign-in code to the request that started it.
The web server keeps tokens in HTTP-only cookies and renews them during use.
**Sign out** ends the Keycloak session. A school's own session may remain active.

| Variable on `web`      | Value                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| `API_BASE_URL`         | API address reachable from the web server, for example `http://api:4000`. A bare `host:port` also works |
| `OIDC_ISSUER`          | Same public realm URL as the API                                                                        |
| `LMS_WEB_URL`          | Web origin (scheme, host and optional port). Open this exact address in the browser                     |
| `OIDC_INTERNAL_ISSUER` | Optional private realm URL for token requests, for example `http://keycloak:8080/realms/lms` on Compose |

Use HTTPS outside localhost. Allow 8 KB of headers in both directions at the proxy.
If sign-in is unavailable, check the web log for a missing setting. A GET to `/auth/sign-in`
accepts `returnTo` (a local path) and `provider` (a school's alias). To prefill the email address,
send `email` and `returnTo` in a same-origin POST form so the address stays out of the URL.

Two limits to know:

- Keep **Revoke Refresh Token** off in Keycloak, as it is in the bundled realm. Several web
  servers, or a tab that was asleep, can use the same refresh token twice. With the switch on,
  Keycloak would refuse the second use and the person would look signed out.
- The access token names every group of the person, and the cookies hold about 100 groups with
  paths of 30 characters. Someone in more groups cannot sign in, and the web log says that the
  token is too long.

On each start with `LMS_WEB_URL` set, [the Keycloak script](../deploy/docker/keycloak-start.sh)
**replaces** all three lists and the **Home URL** under **Clients → lms-web**. For
`https://learn.example.org`, both **Valid redirect URIs** and **Valid post logout redirect URIs** must contain
`https://learn.example.org/*`. **Web origins** must contain `https://learn.example.org`.
**Home URL** is `https://learn.example.org`: it is where the **Go to the LMS** button leads after a
person changes their password, and on Keycloak's error pages. Without it there is no button.
If the log says `failed to apply LMS_WEB_URL`, check the [credentials](#apply-changes).
To manage multiple origins by hand, unset `LMS_WEB_URL` on Keycloak only after import.
Keep the web app's value. On Compose this requires a service override.

### Company addresses

Set `COMPANY_ADDRESSES=true` on both the API and the web app. With Compose, set it in
`.env` and recreate both services. The default is off. Existing organisations have no
address until you set their `organisations.slug` in the database.

For example, a slug of `north-school` gives `https://lms.example.org/north-school`.
Each slug must be unique and 3 to 40 characters long. Use lower-case letters (`a` to `z`),
digits and single hyphens. Start and end with a letter or digit.
[Names the site uses](../packages/contracts/src/company-sign-in.ts) such as `admin` and
`courses` are reserved.

Anyone with the address can see the organisation's name, logo and colours. After sign-in,
people go to their usual home and keep access to their own organisation.

### Limits per company

Set either or both of these on **every API replica**. With Compose, edit `.env` and
recreate the API. With Helm, set the quoted values under `config`. Restart the API
after a change. An empty or unset value means unlimited. Any other value must be a
positive whole number, or the API names the setting and stops before migrating.

| Setting                  | What counts for each organisation                                                                                                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COMPANY_MAX_PEOPLE`     | Active people and people waiting to sign in, including admins. Deactivating a person frees their place.                                                                                                                           |
| `COMPANY_MAX_STORAGE_MB` | Current videos, unfinished video reservations, all retained versions of unpacked SCORM and cmi5 files, uploaded xAPI State and Agent Profile documents, logos, learner backgrounds and coach pictures. One MB is 1,048,576 bytes. |

The same limits apply separately to every company, including companies without an address.
Lowering a limit keeps existing people and files. It blocks additions until there is room.
The files of a deleted course count until it is deleted for good: after 30 days, or when an admin
does it sooner. Those of a lesson that was taken out of its course count for 30 days, and for as long
as the course is there when someone had started it.
An invitation reserves a place, so opening its link and signing in use that same place.
Reactivating someone needs a free place. A bulk invitation that would exceed the limit
adds nobody. A CSV preview shows how many new people will not fit. If any rows are
refused, the import adds nobody unless the admin chooses to skip those rows.
Then the first eligible rows in file order
take the available places. The API checks again when saving.

Storage usage comes from database records. Cancelling a video upload or letting it expire
releases the reservation. Removing a file frees its space even if the storage service has
yet to clear it. Replacing a picture or document counts its new size in place of the old
one. Earlier course package versions still needed by learners keep counting.

### List, close or reopen a company

Apply the migrations first. From a checkout, supply `DATABASE_URL` in the environment or
the root `.env`. Only the database address is read from the file.

```bash
pnpm --filter @open-lms/db db:companies list
pnpm --filter @open-lms/db db:companies close north-school
pnpm --filter @open-lms/db db:companies open north-school
```

With Compose, run the same command in the API's container while it runs. Replace `list` with
`close north-school` or `open north-school` as needed.

```bash
docker compose -f deploy/compose/docker-compose.yml --env-file .env exec api \
  node node_modules/@open-lms/db/dist/companies/main.js list
```

The list shows name, address, people counted toward the limit, storage in bytes, creation
time in UTC and whether each company is open or closed, also when it moved to another LMS. A dash means the company has
no address yet. [Set its address](#company-addresses) before using the command.
Use the address alone, without a slash. To close, type it again at the prompt or add
`--yes` for unattended use. Each change and its audit event are saved together.

Closing takes effect on the next request, even for someone already signed in. The web app
says “This LMS is closed. Ask the person who runs it.” The public company address returns
the missing page. Invite links, directory sync, assistant access, course launches, grade
services and public file links stop working. The LMS skips the company's background work
and sends no invitations or sign-up reminders. Email sent independently by a sign-in
provider follows that provider's settings.

The company keeps its address, emails, accounts, files and history. Reopening restores
access, subject to the usual permissions and expiry times. Permanent deletion of company
data is a separate, future change.

### Continue with Google

Puts one button on the sign-in, sign-up and invite pages. It does what an emailed code does, for
people whose Google account proves their email. It is off until both settings are on the API:

| Setting                | What it is                                                       |
| ---------------------- | ---------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`     | The ID of your OAuth client, which every browser sees            |
| `GOOGLE_CLIENT_SECRET` | Its secret. Only the API has it. Keep it with your other secrets |

1. Set up [accounts made by an invite](#accounts-made-by-an-invite), and
   [emailed codes](#sign-in-with-an-emailed-code) with our Keycloak image.
2. In the [Google Cloud console](https://console.cloud.google.com/auth/clients), set up the consent
   screen and create an OAuth client of type **Web application**.
3. Under **Authorized redirect URIs**, add `LMS_WEB_URL` followed by `/auth/google/callback`:

```text
https://learn.example.org/auth/google/callback
```

4. Set both settings on the API and restart it. With Helm, both go in the API's Secret, not in `config`. The button shows within a minute or two.

What to know:

- **Nobody is let into a company they were not invited to.** On a sign-in page the button makes no
  account.
- **Only Google's own mailboxes count as proof:** Gmail and Google Workspace. A Google account with
  another address gets an emailed code.
- **The first time, the two accounts are tied together** by the ID Google has for the person. No
  Google token is kept. A different Google account with the same address gets an emailed code.
- **A company's own sign-in comes first.** While a person is in a company with a
  [service of its own](#give-each-sign-in-service-its-company), Google is refused, and the button is not on that
  company's page.
- **Two-step sign-in still applies.** An admin who has a password and still has to set up an
  authenticator gets the usual sign-in.
- **People see and end that tie** under **Your account** in the admin area, or under **Settings** as a
  learner. A new or reset LMS password ends it too. The next time, Google has to prove the email
  again.
- With half of the settings the button stays hidden, and the API log names the one that is missing.
- If Google is [set up in Keycloak](sign-in-providers.md) already, that button stays the only one.

### Let a company sign itself up

Set `COMPANY_ADDRESSES=true` and `COMPANY_SIGN_UP=true` on the web app and API.
With Compose, set both in `.env` and recreate both services. Configure the same public
`LMS_WEB_URL` on both, [mail](#email-invites) on the API and
[account creation](#accounts-made-by-an-invite) on the sign-in server and API.
Sign-up defaults to off. If requested without these prerequisites, the API logs one
sign-up warning and leaves the routes out. The web app shows its missing page at
`/sign-up`. For sign-up without a password, also turn on [emailed codes](#sign-in-with-an-emailed-code).
Existing startup checks for malformed or incomplete mail settings still apply.

**Create the install's own admin first**, and turn sign-up on after that person has signed in.
A stranger who signs up before `BOOTSTRAP_ADMIN_EMAIL` is used can end up sharing a company with
your admin.

When invite mail fails on such an install, the admin does not get the link to pass on by hand, only **Resend**.
Links handed out before you turned sign-up on keep working until they end. Cancel the ones you do not trust.

Anyone can sign up at `/sign-up`, and sign in at `/sign-in`. **Sign up** on the admin sign-in page
leads to the first. The old address `/start` still works. Each six-digit code works only with the
request that sent it. Asking for another code leaves earlier requests valid. Creating a company
ends all other pending requests for that email.

Someone who already has an account gets a code too, and no second account is made. After they sign in,
the company at the address they typed opens if they are in it. Otherwise it is made for them, when they
may have another LMS: see [several LMSs with one account](#several-lmss-with-one-account). If they may
not, the page says so, and the LMS they have stays one press away. Where each account has one LMS
only, which is the default, they go to the LMS they have. An account that is in no LMS yet gets the
company they typed as its first, unless a school, a company, Google or a directory signs it in. For everyone to make a company here, set
`COMPANY_SHARED_ACCOUNTS=true` and `COMPANY_SIGN_UP_MORE=anyone`. The page looks the same for everyone
until the right code is typed. A closed company's people get no email.

The page checks the code at once. A right code is used up by that check, and a long random
proof takes its place until the person finishes. **A password is optional.** Without one they sign in with
an emailed code, and can create a password later under **Your account**, in the menu under their picture. With one they can
use either. The page asks for a password after all when nobody could sign in by code: without our
Keycloak image, `LMS_EMAIL_CODE` or mail settings on Keycloak. The API reads that from the header
`X-LMS-Code-Sign-In` on Keycloak's sign-in page, so preserve it between the API and Keycloak.

After confirmation the person signs in as the admin of their new organisation
and goes straight to `/admin`. Their name comes from the email
address until they change it. If the sign-in server is unavailable or refuses the
password, they can retry with the same unexpired code. The browser keeps the password
in memory until confirmation. Keep request and response bodies out of proxy logs.

With the [Keycloak add-on](#sign-in-with-an-emailed-code), the new admin can go straight in
without typing the password again or receiving a second email. On Compose, select the image
with the add-on using `KEYCLOAK_IMAGE`. The default official image still asks for the password.
The pass works with `LMS_EMAIL_CODE` unset. Nobody is asked to set up an authenticator, unless the install
[requires it of every admin](#require-it-of-every-admin). This never applies to the master realm.

The API issues a **one-time sign-in pass** in two cases: it has just created the Keycloak account
and set its first password or its mark for emailed codes, or someone with an account has just
typed the right code. The pass holds the user ID, a 60-second expiry and a random ID,
signed with HMAC-SHA256. The browser sends it with the email in form bodies. Keycloak checks
the account and email, and records use across the cluster. A refused or expired pass leaves
the usual sign-in page with the email filled in.

Someone with an account goes to that page without a pass when a code from their mailbox must not
be enough:

- [emailed codes](#sign-in-with-an-emailed-code) are off
- a school, a company, Google or a directory signs them in
- they still have to choose their first password
- the install requires an authenticator, and they are an admin with a password who still has to set one up
- ten wrong codes were typed for their email in the last 24 hours, in all their sign-ups together

Where the install requires it, whoever has an authenticator is still asked for its code.

The web server checks for `X-LMS-Sign-In-Pass: 1` on Keycloak's sign-in page before forwarding
a pass. Preserve this response header on the route from the web server to Keycloak. It tells
the web server that the add-on can keep the pass out of Keycloak's restart cookie.

The API and the add-on derive a separate signing key from `SIGN_IN_ACCOUNTS_CLIENT_SECRET`.
Compose already passes it to both. With [Helm](../deploy/helm/README.md#6-configure-the-chart),
set it on the external Keycloak too. Without it there, sign-in proceeds as usual.
Rotating the secret invalidates outstanding passes. Restart the API and all Keycloak nodes
with the same new value.

Use HTTPS. Keep the web app behind a trusted proxy that replaces `X-Forwarded-For`
with the client IP, as the Compose HTTPS proxy does. Keep the API private to the web
app for these routes. The web app forwards only the last IP and the API accepts a single
forwarded IP only from a private or loopback peer. Otherwise it counts the connecting
address, which can cause visitors behind one proxy to share a limit.

All limits below are optional positive whole numbers on the API. An invalid value
disables sign-up with a warning. The database enforces the code and company limits
across API instances and clears expired sign-ups on the next code request.

| Setting                           | Default | Effect                                                                                                                                                    |
| --------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COMPANY_SIGN_UP_MAX_COMPANIES`   | No cap  | Stops new companies once the total reaches this number, including existing organisations without a slug.                                                  |
| `COMPANY_SIGN_UP_CODE_MINUTES`    | 15      | Lifetime of one code in minutes, up to 15.                                                                                                                |
| `COMPANY_SIGN_UP_CODE_TRIES`      | 5       | Guesses per code, up to 5.                                                                                                                                |
| `COMPANY_SIGN_UP_WINDOW_MINUTES`  | 15      | Window for the following counters, per API process.                                                                                                       |
| `COMPANY_SIGN_UP_MAILS_PER_EMAIL` | 5       | Mail requests for the same email, including resends.                                                                                                      |
| `COMPANY_SIGN_UP_MAILS_PER_IP`    | 20      | Mail requests from one client address.                                                                                                                    |
| `COMPANY_SIGN_UP_CONFIRMS_PER_IP` | 60      | Code checks and confirmations from one client address.                                                                                                    |
| `COMPANY_SIGN_UP_LOOKUPS_PER_IP`  | 120     | Address suggestions and checks before sending mail from one client address.                                                                               |
| `COMPANY_SIGN_UP_MAILS_TOTAL`     | No cap  | Optional shared mail budget per window. When exhausted the API logs the setting name and pauses new sign-up mail for everyone. Existing codes still work. |

A client address is one IPv4 address, or one IPv6 network: everything that shares the first 64 bits
counts together.

The API log warns when the companies reach 80%, 90% and all of `COMPANY_SIGN_UP_MAX_COMPANIES`, and
at each start from 80% on: `companies near the limit` or `company limit reached, no new company can
be made`, with both numbers. If you lower the limit below the present number, existing companies stay
and new ones are refused.

### An LMS that moves to its own server

This is being built and cannot be used yet. An LMS is paused while it is copied, so that nothing
changes in the middle. `MOVE_PAUSE_HOURS` on the API is the most hours that may take: a whole number
from 1 to 168, and 12 when it is not set. After that the LMS opens again by itself and the move ends.
With any other value the API does not start.

| Setting on the API | Default | Effect                                                                                                                                      |
| ------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `MOVE_OUT`         | `false` | An LMS of this server can move to another one                                                                                               |
| `MOVE_IN`          | `false` | This server can take in an LMS. It also needs [file storage](#private-storage) and `CONNECTOR_SECRETS_KEY`, which locks the key of the move |

The new server calls the API of the old one at `/move` on the old LMS's own address. The HTTPS proxy
of Compose and the all-in-one container pass it on. With another proxy, send `/move/*` to the API.
With Helm, add `/move` to the API's paths on the same host as the web app:

```yaml
ingress:
  web:
    hosts: [{ host: lms.example.com, paths: [/] }]
  api:
    hosts: [{ host: lms.example.com, paths: [/move] }]
```

The new server needs [email](#email-invites) before the copy starts: it sends the admin one email
and starts only when the mail server takes it.

**If the old server never comes back.** At the very end the new LMS waits until the old one has closed
for good. If that one is gone, the new LMS stays read-only and says that it is waiting. Everything
is copied and checked by then. Whoever runs the new server can open it, with the address of the LMS:

```bash
pnpm --filter @open-lms/db db:companies move-open north-school
```

Do this only when the old LMS is really gone. If it comes back, there are two of them and what people
do in one is not in the other. The command asks for the address again, or takes `--yes`.

### Several LMSs with one account

With sign-up on, one sign-in account can belong to several LMSs. This is off until you set
`COMPANY_SHARED_ACCOUNTS=true` on the API. [Turn it on](#turn-on-several-lmss-with-one-account) in the
order below. A person who has more than one LMS, or may make one, then finds **My LMSs** in the
account menu. Everyone else sees no change.

**New LMS** opens the usual setup with one step before it: the name and the address. The LMS is made
after that step, and the rest of setup goes on inside it. Someone who leaves half way finds setup
unfinished there, as a new company does. The person becomes its admin, and no code is sent, because
their sign-in has proven the email.

| Setting                           | Default  | Effect                                                                                                |
| --------------------------------- | -------- | ----------------------------------------------------------------------------------------------------- |
| `COMPANY_SHARED_ACCOUNTS`         | `false`  | Whether one account can be in several LMSs at all. Any value other than `true` is off.                |
| `COMPANY_SIGN_UP_MORE`            | `admins` | Who may make another LMS: `admins` of one they have, `anyone` with an account, or `off`.              |
| `COMPANY_SIGN_UP_MAX_PER_ACCOUNT` | 10       | Open LMSs one account may make this way. Closing one frees its place.                                 |
| `COMPANY_SIGN_UP_PROVIDERS`       | `google` | Outside sign-in services that may open every LMS of an account, by their Keycloak alias, with commas. |

`COMPANY_SIGN_UP_MAX_COMPANIES` counts these LMSs too. An invalid value turns **New LMS** off with a
warning in the log.

**Being invited to a second LMS** works through the invite link. The person opens it and signs in
with the invited email. Only the button on the page of the invite adds the LMS, never the link alone. Adding their email alone, by import or SCIM, does not let their account in,
except through that company's own sign-in service, which opens that company only. With the setting
off, a second invite says that it cannot be used with this account.

**What stays separate**

- Each request is answered for one LMS, after checking that the person belongs to it. A page left
  open for another one cannot change anything, and asks to be reloaded.
- Roles, groups and records belong to one LMS. An admin can deactivate a person in their own LMS only.
- An admin cannot change a sign-in account that is used in another LMS. When such a person gets an
  admin role and the install [requires a code of every admin](#require-it-of-every-admin), the role
  waits until they [turn the code on themselves](#an-admin-with-several-lmss).
- A company's own sign-in service or directory opens that company and no other, because whoever runs
  it can sign in as any of its people. You say [which company it belongs to](#give-each-sign-in-service-its-company).
  This holds for the account however the person signs in: once it is linked to a company's service,
  or comes from its directory, a password or Google opens that company only. Someone who also needs
  LMSs of their own uses another email address for them. It stays so after the service is gone, until you
  [let the account open other LMSs again](#let-an-account-open-other-lmss-again).
- An assistant connected over MCP reaches only the first LMS of the account, or the company whose own
  sign-in service was used to connect it.

Only you can [close a company](#list-close-or-reopen-a-company). There is no button for it in the LMS.

#### Turn on several LMSs with one account

Follow this order. Until the last step nobody can get a second LMS.

1. **Deploy** this version, and wait until no older API is running. An older one mixes the roles of an
   account that has two LMSs, so an admin of one would be an admin of the other.
2. **Give each sign-in service its company,** as described below.
3. **Get the realm ready,** also a new one. Set `OIDC_ISSUER` and `KEYCLOAK_ADMIN_TOKEN` (for an
   administrator of the realm), then run `node scripts/sign-in-services.mjs`. It does two things:
   - It takes `manage-account` and `manage-account-links` out of the realm's default role. Otherwise
     whoever runs a company's service could remove the link from an account and use it as a person's
     own. People can then no longer change their profile, linked services or devices at
     `<Keycloak URL>/realms/lms/account/`. Take these two roles from anyone you gave them to by hand.
   - It adds two claims for the web app and connected assistants. One names the outside service in the
     token, the other says that the realm is ready. Run it again after you connect the first assistant.

   People then sign in again, or wait until their access token is renewed. Without the second claim an
   account that has several LMSs is refused, because nobody can tell who vouched for the sign-in.

   The API also asks Keycloak which services and directory an account is tied to. It needs the
   [account client](#accounts-for-other-people) for that, and refuses such accounts without it.

4. **Check** that no service is left over:

   ```bash
   pnpm --filter @open-lms/db db:companies services $(node scripts/sign-in-services.mjs --list)
   ```

   Each `WARNING` names a service or directory whose people would be refused.

5. **Keep the accounts** that companies can sign in already. Some may not have opened the LMS yet, and
   nothing else records them:

   ```bash
   node scripts/sign-in-services.mjs --accounts | pnpm --filter @open-lms/db db:companies accounts-keep
   ```

   It has to end without a `WARNING`. Run it again whenever you give another service its company. While a
   service was never kept, the API log names it at each start. What this is for is under
   [disconnecting a service](#disconnect-a-companys-service-or-directory).

6. **Turn it on:** set `COMPANY_SHARED_ACCOUNTS=true` on the API and restart it.

#### Give each sign-in service its company

A service is known by its alias in Keycloak, under **Identity providers**. An LDAP or Active Directory
connection is `directory:` and its id, as `--list` above prints it. The id is also in the address of its
page under **User federation**.

```bash
pnpm --filter @open-lms/db db:companies sign-in north-school north-sso
pnpm --filter @open-lms/db db:companies sign-in-remove north-sso
```

The first line lets `north-sso` open the company at `north-school` and no other. One company may have
several services. Once `COMPANY_SHARED_ACCOUNTS` is on, a service without a company is refused, and
the API log names it. Services in `COMPANY_SIGN_UP_PROVIDERS`, such as Google, need no company and
open every LMS of an account. Never list one there that a single company runs. When a service is in
both places, its company wins.

Never use an alias again for another service. The LMS remembers accounts by the alias of their service.
An account that was linked to a service without a company, and is not linked to it any more, opens
nothing until you [release it](#let-an-account-open-other-lmss-again).

#### Disconnect a company's service or directory

An account that a company's service or directory could sign in once opens that company only, also after
the service is gone: whoever ran it may have given the account a password of theirs. The LMS keeps a
record of these accounts. It adds an account when the person opens the LMS, and never removes one by itself.
Someone who has not opened the LMS since they were linked is not in the record yet, and Keycloak forgets
the link when you delete the service or press **Unlink users** on a directory. So before you do either,
or take the service off its company, keep all accounts, with the settings of step 3 above:

```bash
node scripts/sign-in-services.mjs --accounts | pnpm --filter @open-lms/db db:companies accounts-keep
```

It prints how many accounts it kept for each service and changes nothing in Keycloak. You can run it again
at any time. Nothing is changed when the list does not arrive whole. If Keycloak refuses halfway with 401,
use an administrator token that lasts longer.

#### Let an account open other LMSs again

Do this only when the person is the only one who can sign the account in. In Keycloak:

1. Check that the email is theirs. Codes and links for a new password go there.
2. Remove each linked account, authenticator and passkey they do not know, and the link to the company.
   An account that a directory still looks after cannot be released.
3. Set a new temporary password under **Credentials**, so that no earlier one works.
4. Sign them out under **Sessions**, and wait five minutes. The API keeps Keycloak's last answer that long.

Then use the account's id, from its page in Keycloak:

```bash
pnpm --filter @open-lms/db db:companies account 5f0c7a52-0000-4000-8000-000000000000
pnpm --filter @open-lms/db db:companies account-release 5f0c7a52-0000-4000-8000-000000000000
```

The first line shows which companies the account is kept for. The second asks you to type the id again.
Each of those companies gets a record in its audit log.

#### Go back to an older version

First set `COMPANY_SHARED_ACCOUNTS=false` and restart, so that no account gets another LMS. An account
that was [kept for a company](#disconnect-a-companys-service-or-directory) still opens that company only. Accounts
that already have several keep them, and the older version would mix their roles. List them:

```sql
select external_id, array_agg(id) from users
where external_id is not null group by external_id having count(*) > 1;
```

Keep one person for each account and unlink the others with
`update users set external_id = null, linked_at = null where id = '...';`. Start the older version only
when the list is empty.

## Uploaded videos

Authors upload video files through the API, which keeps them in the S3 bucket. The bucket stays
private: browsers never talk to it. The API makes the bucket at start if it is missing.

Give every installation a bucket of its own. Once an upload is a day old, the clean-up stops it unless
its own database knows it, so two installations on one bucket would stop each other's long uploads.

| Setting                                    | Default              | Effect                                                             |
| ------------------------------------------ | -------------------- | ------------------------------------------------------------------ |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | AWS credential chain | Keys for the bucket.                                               |
| `S3_ANONYMOUS`                             | `false`              | `true` sends unsigned requests, for the Compose development store. |
| `VIDEO_MAX_BYTES`                          | 20 GiB               | Largest file an author can upload, up to 80,000 MiB.               |

Learners load a video from the web app, which passes it on from the API. A reverse proxy in front of
either has to let these requests through:

- An upload arrives as `PUT` requests of up to 8 MiB each, so allow a request body of 8 MiB. For
  nginx: `client_max_body_size 9m; proxy_request_buffering off;`. An upload from the admin pages goes
  through the web app first, so set the same for the web app's host.
- Let the proxy keep its connections to the LMS open. For nginx:
  `proxy_http_version 1.1; proxy_set_header Connection "";`. Otherwise the answer to an upload that is
  refused before all of it has arrived can get lost, and the page cannot say why it was refused.
  nginx ignores `proxy_set_header` lines further out once a block has one of its own, so put this one
  next to those you already have.
- Playback is streamed as the player takes it. One answer can carry a whole video and stay open while
  it plays, so do not limit how long an answer may take. For nginx: `proxy_buffering off;`.
- `/media/videos/<token>` on the API and `/learner-api/media/videos/<token>` on the web app play a
  video for whoever holds the address, for a few hours at most. Keep both paths out of the proxy's
  access log, and out of any cache.

### PDFs, Word files and slides

Authors can also upload a PDF, Word file or slide deck as a lesson. These files are in the same bucket,
under `lesson-files/`.

| Setting              | Default | Effect                                                                     |
| -------------------- | ------- | -------------------------------------------------------------------------- |
| `LESSON_FILE_MAX_MB` | 100     | Largest file an author can upload, in units of 1,048,576 bytes, up to 1024 |

The file arrives as one request, through the web app and then the API. So the proxy in front of either
has to take a body that large. For nginx: `client_max_body_size 100m; proxy_request_buffering off;`. An
upload that sends nothing for a minute is ended.
Let nginx keep its connections open too, as [for videos](#uploaded-videos).

The API reads the type from the file and never from its name, and keeps nothing it refuses. A file that
no lesson or library item has is removed after a day, and counts toward `COMPANY_MAX_STORAGE_MB` until
then. The API does not look for viruses: scan files before they are uploaded if your rules ask for it.

### Captions

Captions are `.vtt` or `.srt` files of up to 1 MB, in up to 10 languages for each video. They are kept
in the database, not in the bucket, and count toward the storage of a company. They belong to the
uploaded file, so they move and are deleted with it, and a new file in its place starts without any.

Leave room on the storage disk for the videos: the 10 GB disk of a Render trial fills quickly.

## Phone alerts

Phone alerts are off by default. Enable the Firebase Cloud Messaging HTTP v1 API for the
mobile app's project. Give a service account permission to send messages. For iPhones,
set up the Apple Push Notification service (APNs) key in Firebase too.

Set `PUSH_FCM_KEY` on the API to the full service account JSON, including `client_email`,
`private_key` and `project_id`. Keep it in a secret store. Preserve the escaped newlines in
the private key. In a `.env` file, write the JSON on one line between single quotes. Restart the API after changing it. A malformed key stops startup.
Leave the setting unset to disable sending and all `/me/devices` routes.

From the signed-in page, ask for permission only if `GET /learner-api/me/devices` succeeds
(404 means alerts are off). Use PUT there to register the phone and DELETE to remove it.

For each install, generate 32 random bytes with a secure random number generator. Encode
them as 43 base64url characters without padding. Store this key securely on the phone.
Send it as `key` with `token`, `platform` and `timeZone` on every `PUT /me/devices`.
Keep the same key when switching accounts. The server stores only its SHA-256 hash.
When the answer is 409, ask Firebase for a new token and register that one.

An alert only says how many new notifications there are, never what they say. Several unread
notifications produce one alert. The API skips phones from 11 PM
until 9 AM local time and waits 20 minutes between alerts for a person. It only considers
unopened notifications from the last 24 hours. A failed alert is not retried. The inbox
still holds the notification. Phones must register again after a move to another server.

## Due dates in a calendar

A person can give their calendar app a link to their due dates, under **Settings**. The app reads
`/learner-api/calendar/<key>.ics` on the web app without signing in, so that address is a key: only its
digest is stored, and it works until the person turns it off or is deactivated. There is nothing to set
up besides `LMS_WEB_URL`, but:

- Keep that path out of your proxy's access log and error log, and out of any cache. The HTTPS proxy of
  the Compose file does this with a `log` of its own, so `CADDY_GLOBAL_OPTIONS` must not hold another
  unnamed one: the proxy may not start with two. The API leaves the key out of its logs and traces.
- Do not put a sign-in of your own in front of it, or the calendar app gets a page in place of the file.
- One link may be read 60 times an hour. An address that asks for 300 links that open nothing is
  refused further ones for up to 15 minutes; a link that works opens for it all the while. Each API
  replica counts for itself.

## SCORM and cmi5 courses

An uploaded SCORM or cmi5 package is someone else's web page with scripts in it. It plays from a host
name of its own, so those scripts can reach neither the LMS's cookies nor its API. These courses
stay off until that host name is set on the API; both kinds share the setting:

```dotenv
SCORM_CONTENT_ORIGIN=https://*.lms-content.example.net
LMS_WEB_URL=https://lms.example.com
```

1. Point `*.lms-content.example.net` at the **API** service, with a wildcard TLS certificate. The
   `*` stands for a package's id, so every package has a host name of its own. The API tells
   content from its own requests by the `Host` header, so the proxy must pass it on. No second
   service or port is needed. With Helm, add the name to `ingress.api.hosts`.
2. Set `LMS_WEB_URL` to the web app's address. It is the only page that may show the content.
3. Let the proxy take bodies of 512 MB on the API, for the upload. For nginx that is
   `client_max_body_size 512m` and, with its ingress controller, the annotation
   `nginx.ingress.kubernetes.io/proxy-body-size: 512m`. Give the request up to an hour.
   An upload from the admin pages goes through the web app first, so give the web app's host the
   same size and time. On both, let nginx keep its connections open, as
   [for videos](#uploaded-videos).

The development Compose file and `.env.example` set `http://127.0.0.1:4000`, which is right for
trying the LMS on one computer. There the API answers at `http://localhost:4000`, not at
`http://127.0.0.1:4000`. On a real domain, set both values above. While `LMS_WEB_URL` is a real
address and the content address is still a local one, SCORM courses stay off, because learners would
be sent to their own computer.

While SCORM courses are off, the admin pages do not offer to upload a package.

`LIBRARY_PACKAGES=true` on the API lets the library keep a package once, for lessons of many courses.
It is off by default and not ready to use: the admin pages cannot upload or pick such a package yet.
Before you turn it on, let every API and web server run a version that knows this setting. An older
one may fail to show a library that holds a package.

A name under `*.lms-content.example.net` that is not a package's gets a 404.

Without a wildcard certificate, set one plain name: `https://lms-content.example.net`. All
packages then share it, and the scripts of one can reach what another keeps in the browser and,
in some cases, the address of another course the same person has open. Do that only when you
trust everyone whose packages you upload.

Use a domain that shares nothing with the LMS's: `lms-content.example.net` next to
`lms.example.com`, not `content.lms.example.com`. A browser counts names under one domain as the
same site: it sends cookies along with their requests, and content at `content.example.com` can
set cookies that reach `lms.example.com`. The API refuses a content host that
is the host of `LMS_WEB_URL`, `LMS_PUBLIC_URL` or `OIDC_ISSUER`, or above or below one; it then logs
`scorm courses off` with the reason and runs without them. It can only compare with what is set, so
set `LMS_PUBLIC_URL` too.

A host name for each package does not keep their cookies apart: one can set cookies that all of
them receive, and enough of those make every package fail to load until they are cleared. Only the
[Public Suffix List](https://publicsuffix.org/) stops that, once your content domain is on it.
Until then, a package should not keep anything private in a cookie. The LMS itself uses none here.

One attempt may keep 10 MB of data, in SCORM and in cmi5 (its documents). Courses rarely need 1 MB, but SCORM lets them keep far more,
and all of it is read and written again at every save. Set `SCORM_MAX_DATA_MB` (1 to 100) to change
that. A course that goes over it gets SCORM's own error for a failed save, and the learner sees a
notice; what was saved before stays, and saving goes on once the data fits again.

A cmi5 attempt may keep as much again in statements, and at most 10,000 of them. The LMS refuses a
request that would go over that, with a 413 and a `too-many-kept` line in the API's log. Only the
statements that cmi5 needs, such as completed, passed and failed, always have room when a course
sends them without others, so a learner can still finish.

Packages are stored unpacked in the S3 bucket under `scorm/` and `cmi5/`. An upload is written to the API's
temporary folder first, so that needs 512 MB of room for each upload at one time. The bucket needs room
too: see [free disk space](#free-disk-space) for Compose, and [Render](#render) for its disk. A launch's
address holds a secret that works for 12 hours, and that of a package in the preview of a course one
for 2 hours. The API leaves them out of its logs and traces; a proxy's own access log should leave
out paths that start with `/s/`, `/p/` or `/cmi5/` on the content host, with their query.

Packages play in the preview of a course only while the API has
[`CONNECTOR_SECRETS_KEY`](#encryption-keys). Without it learners still play them.

The content host also answers cmi5 content at `/xapi/`. The proxy must pass on the `Authorization`,
`X-Experience-API-Version`, `If-Match` and `If-None-Match` headers, and leave `OPTIONS` requests to
the API. This is not a general learning record store: it takes only what a launched cmi5 course
says about its own learner.

## Learning tools (LTI)

A course can open an outside tool, such as an AI coach, over LTI 1.3. This is off until
`LMS_PUBLIC_URL` and `LTI_KEY_ENCRYPTION_KEY` are both set on the API. Until then the API logs
`LTI is off:` with the reason at start, and everything else works. [How it works](architecture/lti.md).

| Variable on the API               | What it is                                                                                       | Default                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------ |
| `LMS_PUBLIC_URL`                  | Public address under which `/lti` reaches the API: `https`, unless it is this machine            | None                           |
| `LTI_KEY_ENCRYPTION_KEY`          | 32 random bytes in base64. A secret: it encrypts the LMS's signing keys                          | None                           |
| `LTI_KEY_ENCRYPTION_KEY_PREVIOUS` | The key before, only while [changing it](#change-the-lti-key). A secret                          | None                           |
| `LTI_FRAME_ANCESTORS`             | Web app's origin, such as `https://learn.example.org`. More than one are separated by commas     | The origin of `LMS_PUBLIC_URL` |
| `CONTEXT_INSTALL_MODE`            | `connected` lets names, emails and roles reach a tool whose admin allows each. Otherwise none do | `internal-only`                |

1. Send `/lti` and everything under it to the API at the address you choose. That can be the web
   app's own address, with those paths sent to the API, or an address of the API's own.
   Tools fetch keys and send scores there, so it must be reachable from where they run.
2. Set `LMS_PUBLIC_URL` to that address, without `/lti`. Choose it once: tools know the LMS by it,
   so after a change every tool must be set up again.
3. If the web app has another address, set `LTI_FRAME_ANCESTORS` to the web app's.
4. Make a key and keep it where you keep the database password:

   ```sh
   openssl rand -base64 32
   ```

5. Restart the API. With Compose, use [the command below](#restart-the-api-with-compose). The
   `LTI is off` line is gone from its log.

| Platform                  | Where the settings go                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Compose                   | The root `.env`. Compose passes them to `api`                                                              |
| Coolify, Dokploy          | Add them to `api` in the file you pasted                                                                   |
| Helm                      | `config`, and the two keys in the API Secret. See [the chart](../deploy/helm/README.md#learning-tools-lti) |
| Render, Railway, CapRover | The environment of `api`                                                                                   |

### Restart the API with Compose

`docker compose restart` keeps the settings the container was made with.
[These lines](upgrade.md#restart-with-new-settings) make a new container with what `.env` says now, and
keep the version you installed.

### Change the LTI key

With Compose, "restart" below means [that same command](#restart-the-api-with-compose). A plain
`docker compose restart` would seal the new signing key with the old encryption key, and LTI would
stop once the old one is gone.

1. Move the value of `LTI_KEY_ENCRYPTION_KEY` to `LTI_KEY_ENCRYPTION_KEY_PREVIOUS`, put a new one
   in its place and restart the API.
2. As an admin, call `POST /admin/lti/keys/rotate`. Where companies sign themselves up, all of them
   use this key, so this call works only while `LTI_KEY_ENCRYPTION_KEY_PREVIOUS` is set.
3. Ten minutes later the new signing key is in use. Empty `LTI_KEY_ENCRYPTION_KEY_PREVIOUS` and
   restart the API.

## AI assistants (MCP)

Learners can ask Claude or ChatGPT about their own courses. The assistant can only read, unless you
also let it [create drafts](#let-assistants-create-draft-courses), and only
what the learner who signed in and agreed can see: their profile, skills, courses and progress.
People who make courses can also have it read the courses of your company, drafts too. People
who can view others, such as admins, managers and auditors, can have it find people, groups and
teams, with names and emails, and read their progress and scores: a manager of a team only of their
own. The tools for people and those for progress start off: an admin turns them on under
**Settings → Connections → Claude and ChatGPT**.
That data goes to the assistant's provider, so this is off until you turn it on. Leave it off
where data must not leave your network. [How it works](architecture/mcp-server.md).

1. **Turn it on for the server.** Set these on the API:

   | Variable              | What it is                                                                                | Default |
   | --------------------- | ----------------------------------------------------------------------------------------- | ------- |
   | `MCP_ENABLED`         | Only `true` turns it on                                                                   | `false` |
   | `MCP_RESOURCE_URL`    | The LMS's public `https` address with `/mcp`, such as `https://learn.example.org/mcp`     | None    |
   | `OIDC_ISSUER`         | The public address of sign-in, such as `https://id.example.org/realms/lms`                | None    |
   | `MCP_ALLOWED_ORIGINS` | Only for browser pages of your own that call `/mcp`. Claude and ChatGPT need nothing here | None    |

   With Compose, put the `MCP_` settings in the root `.env` and
   [restart the API](#restart-the-api-with-compose). `OIDC_ISSUER` comes from `KC_HOSTNAME` there,
   which [HTTPS on one server](#https-on-one-server) already sets.
   With Helm, see [the chart](../deploy/helm/README.md#ai-assistants-mcp).

2. **Send two addresses to the API:** `/mcp` and `/.well-known/oauth-protected-resource/mcp`, on the
   host in `MCP_RESOURCE_URL`. [HTTPS on one server](#https-on-one-server) already does this. The
   assistant's provider must reach both, and sign-in, from the internet.

   Then check. The first answers 401, the second names your `/mcp` address:

   ```sh
   curl -i -X POST https://learn.example.org/mcp
   curl https://learn.example.org/.well-known/oauth-protected-resource/mcp
   ```

   **To save people typing a client ID,** send the API two more addresses. HTTPS on one server does
   this too:
   - `/mcp/register`, on the same host.
   - `/.well-known/oauth-authorization-server/realms/lms`, on the sign-in host. If your realm isn't
     `lms`, end it with your realm's path. Send only this one there, and leave the rest to Keycloak.

   Without them, everything still works and people type the client ID.

3. **Register each assistant with Keycloak, once.** Without this, "Connect" fails for everyone.
   The commands are in [Connect Claude](connect-claude.md) and [Connect ChatGPT](connect-chatgpt.md),
   along with what to enter in the assistant. With the two extra addresses in step 2, the URL is
   enough. Otherwise a new connector needs the client ID, `lms-claude` or `lms-chatgpt`: with the
   URL alone it tries to register itself, which Keycloak refuses.
   If you registered them with an earlier version,
   [update the consent text](architecture/mcp-server.md#update-the-consent-text), so that people who
   manage courses or can view other people read what they share.
4. **Choose what your organisation allows.** An admin opens **Settings → Connections → Claude and ChatGPT**
   in the LMS. Once the server allows them, **Assistants**, **ChatGPT** and **Claude** all start on. Switch off
   what you don't want. The link for the assistant and the steps to connect it are on the same page.

After that each learner connects and agrees on their own. The learner app does not show the
address or the steps, so pass them on yourself.

If the settings don't fit, the API still starts with `/mcp` off and logs which one is wrong.

### Let assistants create draft courses

People who manage courses can then ask Claude or ChatGPT to start a course. It arrives as an
unpublished draft, and a person checks and publishes it.

1. Run the registration command in step 3 above again for each assistant. It adds the permission to
   create drafts. **Do this first:** without it nobody can connect.
2. Set `MCP_WRITE_ENABLED=true` on the API and restart it.
3. An admin turns on **Create drafts** in **Settings → Connections → MCP**.
4. Anyone already connected disconnects and connects again, and agrees to it.

From step 2 on, everyone who connects is asked to agree to "Create draft courses for me": learners
too, and people of companies that left **Create drafts** off. It gives them nothing, because their
role or their company still says no. On a server with many companies, tell people before you turn it on.

[Who has to agree, and why](architecture/mcp-server.md#letting-assistants-write).

## Email (invites)

You can skip email. Until you set it up, each invite gives you a link to copy and pass on.
Setup asks for it once, with a **Skip** button. You can add or change it later.

On an install with one organization and company sign-up off, an admin with `platform.manage`
can open **Settings → Company → Email**. Choose **Google Workspace or Gmail**, **Microsoft 365** or
**Another provider**. Enter the account details and the name and address people should see
on the email. Choose **Send me a test email** to try the settings without saving them. The test
goes only to you, up to five times in 15 minutes. Choose **Save** to start sending invites or
**Remove** to go back to sharing links.

The API needs [`CONNECTOR_SECRETS_KEY`](#encryption-keys) to save the settings. It encrypts the
password with that key. Leave the password blank to keep it for the same server and user name.
If either changes, enter the password again. Without the key setup leaves the step out and the page
says what is missing.

The mail server can be on the internet or on your own network, such as 10.x or 192.168.x. The page
refuses this server itself and the addresses where a cloud keeps a server's credentials. To send
through a mail server on the same machine, [set it on the server](#set-email-on-the-server).

**An install that several companies share** never uses an account saved here. Once company sign-up
is on or a second company exists, set `SMTP_*` and `MAIL_FROM` on the server.

**Settings on the server take precedence.** When the API has `SMTP_*` and `MAIL_FROM` in its
environment, the page says email is set up on the server. To manage email in the LMS again,
clear those variables on the API and restart it. Any settings saved in the LMS apply again.

**Forgot password?** and [emailed sign-in codes](#sign-in-with-an-emailed-code) come from
Keycloak. They still need `SMTP_*` and `MAIL_FROM` on the `auth` service. See
[Forgotten passwords](#forgotten-passwords).

Once email is set up, the LMS automatically sends [sign-in notices](mail-queue.md#sign-in-changes).
These emails have no links. With mail settings saved in the LMS, the API can send them even
without `LMS_WEB_URL`.

An admin can also [email learners about new courses](course-emails.md),
[remind them of due dates](due-reminders.md), and
[email team managers once a week](due-reminders.md#weekly-emails-to-team-managers).

An invite gives a person their place in the LMS. It makes their sign-in account too only when
[that is set up](#accounts-made-by-an-invite). Otherwise, unless your organisation's own sign-in
(school or company) already knows them, an administrator of the bundled sign-in server
[creates their account first](#accounts-for-other-people), with the same email address and without
the `lms-admin` role, which is only for admins and auditors who must use a one-time code.

### Set email on the server

| Variable on the API | What it is                                                                     | Default                          | Example                                 |
| ------------------- | ------------------------------------------------------------------------------ | -------------------------------- | --------------------------------------- |
| `SMTP_HOST`         | Mail server's host name or IP address, without a scheme, port or path          | None                             | `smtp.example.org`                      |
| `SMTP_PORT`         | Mail server's port                                                             | None                             | `587`                                   |
| `MAIL_FROM`         | [Sender](#sender-address) of every email: an address, or a name with one       | None                             | `Example School <no-reply@example.org>` |
| `SMTP_USER`         | Login name. Leave it and the password out for a server with no login           | None                             | `lms-mailer`                            |
| `SMTP_PASSWORD`     | Password for that login. [Keep it in a secret](#keep-the-password-in-a-secret) | None                             | `<mail password>`                       |
| `SMTP_SECURE`       | `true` or `false`. See [encryption](#encryption)                               | `true` on port 465, else `false` | `false`                                 |
| `LMS_WEB_URL`       | Web app's public address. Every invite link starts with it                     | None                             | `https://learn.example.org`             |

The API reads these once, at start, so restart it after a change. An empty value counts as not
set.

- **None of the first six set.** The API uses the settings saved in **Settings → Email**.
  Without any saved settings, the admin gets a link to pass on for each invite.
- **`SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM` and `LMS_WEB_URL` set.** Invites are emailed. Add
  `SMTP_USER` and `SMTP_PASSWORD` when the server needs a login.
- **Anything in between.** The API stops at start and names what is missing, for example
  `Mail is half set up: SMTP_PORT, MAIL_FROM missing.` It also stops for `SMTP_USER` without
  `SMTP_PASSWORD` or the other way round, for email settings without `LMS_WEB_URL`, and for a
  value of the wrong shape, such as a port that is not a number. The message names the setting
  and never repeats its value.

The API needs the web address even while email is off. The one-click installs supply it for you.
Elsewhere, set `LMS_WEB_URL` on the API. Without a web address the API makes no invite: inviting
and sending an invite again answer that the web address is not set, and at start the API logs
`invites are off: LMS_WEB_URL is not set on the API`. Only an API started with
`NODE_ENV=development` or `test` uses `http://localhost:3000` instead.

| Platform                  | Where the settings go                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| Compose                   | The root `.env`. Compose passes them to `api` and `keycloak`                                          |
| Coolify, Dokploy          | The project's environment variables. The one-click file passes them to `api` and `auth`               |
| Helm                      | `config`, and the password in the API Secret. See [the chart](../deploy/helm/README.md#email-invites) |
| Render, Railway, CapRover | The environment of `api`. For [forgotten passwords](#forgotten-passwords), set them on `auth` too     |
| One container             | The app's environment. The API and Keycloak share these settings. Keep `SMTP_PASSWORD` in a secret    |

### Encryption

- **Port 465.** The connection uses TLS from the first byte.
- **Any other port**, such as 587. The connection starts unencrypted and must switch to TLS
  (STARTTLS) before anything is sent, with or without a login: neither a password nor an invite
  link crosses a network unencrypted. A server that does not offer STARTTLS gets no email, and the
  invite shows as failed.
- **A mail server on the same machine** (`localhost`, a name ending in `.localhost`, `127.0.0.0/8`
  or `::1`) is the one exception: without a login, the API sends to it unencrypted. A mail catcher
  reached by a service name, as in Compose, is not this machine: it must offer STARTTLS, or be
  addressed as `localhost`.
- **`SMTP_SECURE`** overrides the port: `true` for TLS from the first byte on another port,
  `false` for STARTTLS on 465. Most servers need neither.

The server's certificate must be valid for `SMTP_HOST` and come from an authority the API image
trusts. No setting turns that check off. An email that fails for it has a reason that starts with
`ETLS` in the API log.

### Keep the password in a secret

`SMTP_PASSWORD` opens your mail server. Keep it where the install keeps its other secrets, never
in a file that is committed or shared.

- **Compose.** In the root `.env`, next to `POSTGRES_PASSWORD`. Git ignores that file. Let only
  the account that runs Compose read it, with `chmod 600 .env`. Put a password that holds `$` or
  `#` in single quotes.
- **Helm.** In the API Secret. The chart refuses it under `config`, which becomes a ConfigMap,
  not a Secret.
- **Render, Railway and CapRover.** As a secret value on `api`, and on `auth` for
  [forgotten passwords](#forgotten-passwords).
- **Coolify and Dokploy.** In the project's environment variables. Keep it out of the Compose file.

The API's log lines about invites hold ids only: no password, address or link.

### Test it

1. Start the API with the settings and check that it stays up. It does not connect to the mail
   server at start, so a wrong host or password shows only when the first email goes out.
2. As an admin, invite an address of your own that is not in the LMS yet.
3. Open the email. It says what the person joins as, and has one button and the
   same link under **Open this link**. The link works for up to 7 days.
4. Follow the link and sign in with that address. This needs its sign-in account, as said at the
   top of this section.

Giving the person a new role before they sign in ends the old link, even for a role over one team.
An admin who can manage them can choose **Send invite** under **People** straight away.
When a link expires or ends this way, the person keeps their roles and any password they already
chose. Choosing **Cancel invite** under **People** also deactivates the person.

When an email cannot be sent, the invite is still made. The admin sees that the email failed for
that address, gets the link to copy and can send the invite again. The API log has an
`invite mail failed` line with a `reason`. A number after the code, as in `EAUTH 535`, is the mail
server's own answer.

| Reason starts with                            | What to check                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------ |
| `EDNS`, `ESOCKET`, `ECONNECTION`, `ETIMEDOUT` | `SMTP_HOST`, `SMTP_PORT` and the network between the API and the server              |
| `ETLS`                                        | The [encryption](#encryption) settings and the server's certificate                  |
| `EAUTH`                                       | `SMTP_USER` and `SMTP_PASSWORD`                                                      |
| `ESENDER`                                     | The server refused the sender. Check the sender address or `MAIL_FROM`               |
| `EENVELOPE`                                   | The server refused the recipient. Check the address on the invite                    |
| `DEADLINE`                                    | The mail server did not finish within 10 seconds                                     |
| `SKIPPED`                                     | Not tried: an earlier email of the same request did not get through, or time ran out |

To try it without sending real email, run an SMTP catcher: a test server that takes email and
shows it instead of delivering it. Most take unencrypted connections with no login, and the API
sends that way only to its own machine (see [encryption](#encryption)). So run the catcher on the
machine the API runs on, address it as `localhost`, and leave `SMTP_USER` and `SMTP_PASSWORD`
unset.

```dotenv
SMTP_HOST=localhost
SMTP_PORT=1025
MAIL_FROM=no-reply@example.org
```

On Compose, `localhost` inside `api` is the container itself, and a catcher reached by its service
name is another machine: it gets no email unless it offers STARTTLS with a certificate the API
trusts. To use a plain catcher there, let it share the network of `api` (`network_mode: service:api`
on the catcher), which makes it `localhost` for the API.

### Sender address

Set `MAIL_FROM` to an address on a domain your mail server may send for. A name in front is
optional, as in `Example School <no-reply@example.org>`; in `.env`, put that form in double
quotes. SPF and DKIM records for the domain are yours to set up with your mail and DNS providers.
Without them, invites often land in spam.

## Sign in with an emailed code

People enter their email address, get a 6-digit code by email and sign in with it. The password stays
one click away: **Use your password** opens the password page and sends no code. That page has **Email me a
code instead**. This is off by default.

1. Set up the [mail server on Keycloak](#turn-it-on), as for forgotten passwords.
2. Set `LMS_EMAIL_CODE=true` on Keycloak. On Compose, also set
   `KEYCLOAK_IMAGE=ghcr.io/creatium-ai/open-lms-keycloak:main`, because this needs a small add-on that
   Keycloak's own image does not have. Render and Railway use our image already.
3. Restart Keycloak. The sign-in page then says **Send code** within a minute.

With Helm you run Keycloak yourself: use our image, or build the add-on with
`deploy/keycloak/email-code/build.sh` and put it in Keycloak's `providers` folder as
`lms-email-code.jar`.

- **The code** works once, for 10 minutes, in the browser that asked for it. After five wrong tries the
  person needs a new one. A wrong code counts as a wrong password for Keycloak's brute-force
  protection.
- **At most five codes** go to one person in half an hour.
- **At most 100 wrong codes** are taken from one network address in half an hour, for all people together.
- **An authenticator app is asked for** after the emailed code only on an install that
  [requires it](#require-it-of-every-admin).
- **On an install that [requires two-step sign-in](#require-it-of-every-admin),** an admin with a password gets a
  code only once that step is set up. The first time they sign in with their password. Otherwise anyone who reads
  the mailbox could set up that step and be the admin. "Forgot password?" has the [same rule](#who-can-use-it).
- **Accounts with a password here** get a code, and so do accounts the LMS made without one. The LMS marks
  those with the realm role `lms-signs-in-by-code`. An account that merely has no password gets none. Someone who was invited
  gets one too, also before they open their invite: until then their account has the role `lms-invited`. Not in
  a company with [its own sign-in service](#give-each-sign-in-service-its-company), which alone says who may come in. People
  who sign in through a directory, a school, a company or Google get none either: closing the account there
  must be enough.
- **To change their password or authenticator** people sign in again first. That code goes only to the
  address of the account they are signed in to.
- **Keycloak's own administrators** always use their password.
- **Use your password** stands on the LMS's own sign-in page for everyone, whether they have one or not. It needs
  our Keycloak image from the same version or later. With an older one it stands only on Keycloak's page.
- **The page never says** whether an address has an account. If a person gets no email, look for
  `The sign-in code for user` in Keycloak's log.

Whoever can read a person's email can sign in as them, as with **Forgot password?**. To protect your
admins from that, [require two-step sign-in](#require-it-of-every-admin).

**The roles `lms-signs-in-by-code` and `lms-invited`** come with a new install. On an older one the start script
adds them, when [accounts made by an invite](#accounts-made-by-an-invite) are set up. They give no rights in the
LMS. Assign one to the account itself: through a group or another role it does not count. Keycloak puts the first
in place of the second when an invited person's code is right. To stop someone's emailed codes, take
both away and make sure they have a password.

The add-on uses parts of Keycloak that can change between versions, so build it again for each
Keycloak version. Our image does that. To turn off emailed codes, remove `LMS_EMAIL_CODE` and
restart Keycloak. [Company sign-up passes](#let-a-company-sign-itself-up) still work.

## Forgotten passwords

With a mail server set, Keycloak's password page has a **Forgot password?** link. The person enters their
email address, opens the link in the email and creates a new password. Keycloak does all of this,
so the mail settings go on Keycloak too. Without them there is no such link, and an administrator
can reset passwords in the [Keycloak console](#create-the-account-by-hand) where available.
The [one-container trial](#one-container) has no admin console.

### Turn it on

Give Keycloak the [same mail settings as the API](#email-invites). `SMTP_HOST`,
`SMTP_PORT` and `MAIL_FROM` turn the reset on. With only some of these three it stays off.

| Platform                  | Where the settings go                                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Compose                   | The root `.env`. Compose passes them to `api` and `keycloak`                                                                      |
| Coolify, Dokploy          | The project's environment variables. The [one-click file](../deploy/one-click/docker-compose.yml) passes them to `api` and `auth` |
| Helm                      | Your own Keycloak: the chart does not run it. See [the chart's guide](../deploy/helm/README.md#forgotten-passwords)               |
| Render, Railway, CapRover | The environment of `auth` as well as `api`. Add `SMTP_PASSWORD` as a secret value                                                 |
| One container             | Set the mail settings once on the app for both the API and Keycloak, then redeploy                                                |

1. Restart Keycloak with the new settings. On Compose, run
   [these lines](upgrade.md#restart-with-new-settings). On Coolify and Dokploy,
   redeploy the Compose project. On Render, Railway and CapRover, redeploy `auth`.
   Wait for `LMS password reset turned on.` in the Keycloak log. Keycloak adds the steps one by
   one. The first start takes a minute or more, longer on a small server. People can sign in
   meanwhile. Later starts take seconds.
2. On Keycloak's password page, select **Forgot password?** and enter your own address.
3. Open the link in the email and create a new password.

A setting that does not fit is named in the log, without its value, and nothing changes. The
connection to the mail server is [encrypted](#encryption) as for invites, and Keycloak has to trust
the server's certificate.

This needs the administrator Keycloak was started with. If you
[replaced it](#replace-the-temporary-administrator), the new one needs `manage-realm` on the
`lms-realm` client.

**Turning the reset on replaces a mail server or email theme that you set by hand in the realm,**
even if the reset was off. Each later start sets them again, so change the mail server in these
settings and not in the console.

The page and its messages come with the `open-lms` login theme. On an older realm, open **Realm
settings → Themes** and check that **Login theme** is `open-lms`. With another theme, add the
messages `resetOtherSignInMessage` and `resetAdminWithoutCodeMessage` to it.

### Who can use it

The link in the email works once, for 30 minutes. The page gives the same answer whether or not an address has
an account, so it tells nobody who is on the list. A person learns that they cannot reset their
password here only after they open the link.

Keycloak sends one account at most one such email every 30 seconds, and says nothing when it skips
one. It does not limit how many different addresses one visitor enters. If your sign-in page is open
to the internet, limit requests to `/realms/lms/login-actions/reset-credentials` at your proxy.
For one container, the public path is `/auth/realms/lms/login-actions/reset-credentials`.

| Person                                                   | What happens                                                |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| Signs in with a password                                 | Creates a new one                                           |
| Has set up a one-time code, and the install requires it  | Enters a code first. The reset never removes or replaces it |
| Is an admin without one, and the install requires it     | [Refused](#admins-without-a-one-time-code)                  |
| Signs in through a school, company or LDAP directory     | Refused. They change their password there                   |
| Signs in with an emailed code and made no password       | Refused. They sign in with a code                           |
| Has a password here and is linked to a school or company | Creates a new one here. The link stays as it is             |
| Was invited and has no password yet                      | Refused. They use the link in their invite                  |

If a one-time code was lost too, see [recover a lost authenticator](#recover-a-lost-authenticator).

**Other devices are signed out** when the new password is saved, and a connected AI assistant has to
be connected again. A person who unticks **Sign out on my other devices** keeps both. It is the same
wherever Keycloak asks for a new password.

**The new password** has at least 8 characters. Turning the reset on adds that rule only to a realm
with no password policy, and a policy of your own stays as it is. The rule holds for every password
created from then on. Existing passwords keep working.

### Admins without a one-time code

On an install that [requires a one-time code](#require-it-of-every-admin), someone with the `lms-admin`
role who has not set one up is refused. Otherwise anyone who can read their email could take over an
admin account. **On any other install nothing refuses them, and that risk is real.**

Another person resets it:

1. Check who is asking, by phone or in person.
2. In the [Keycloak console](#create-the-account-by-hand), open **Users**, select the person and
   choose **Credentials → Reset password**. Leave **Temporary** on.
3. Give them the password by phone or in person. At the next sign-in they create their own and set
   up a one-time code.

**If you are the only admin,** do the same for yourself. The Keycloak administrator from the install
is a separate account, so it still works when your LMS account does not. If you have lost that
password too, [Keycloak's admin recovery](https://www.keycloak.org/server/bootstrap-admin-recovery)
makes a new administrator. It needs access to the server. Set up your code right after you sign in,
so that next time the link is enough.

### A reset you set up by hand

If you had already turned on **Forgot password** in Keycloak yourself, it is left as it is, with your
own mail server, link time and steps. The log says
`LMS password reset left alone: it was set up by hand.` To use the one described here:

1. In the `lms` realm, turn off **Forgot password** under **Realm settings → Login**.
2. Restart Keycloak with the mail settings, and wait for `LMS password reset turned on.`

This replaces the realm's own mail server and email theme. A flow you made yourself stays in the
list under **Authentication**, but is no longer used.

### Turn it off

In the [Keycloak console](#create-the-account-by-hand), turn off **Forgot password** under **Realm
settings → Login** in the `lms` realm. It works at once and stays off through restarts and upgrades:
each start says `LMS password reset left alone: an administrator turned it off.` Invite emails go
on. To get the reset back, turn it on in the same place. If the mail settings changed in the
meantime, restart Keycloak after that.

Taking the mail settings away from Keycloak and restarting it turns the reset off as well. The log
says `LMS password reset turned off.`, and it comes back with the settings. This way needs the
Keycloak administrator. On Compose, Coolify, Dokploy and one-container installs, removing the
shared settings also stops invite emails.

Either way the link leaves the sign-in page, and links already sent stop working. The password rule
stays.

## Encryption keys

An install has two keys of its own, apart from its passwords. Each is needed only for what it
protects, and each is made with `openssl rand -base64 32`. Use a different value for each.

| Variable on the API      | What it encrypts in the database                    | Needed for                                                                             |
| ------------------------ | --------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `LTI_KEY_ENCRYPTION_KEY` | The keys the LMS signs LTI launches with            | [Learning tools](#learning-tools-lti)                                                  |
| `CONNECTOR_SECRETS_KEY`  | Saved mail password, AI provider and connector keys | [Email](#email-invites), [an AI provider](ai-provider.md), [connectors](connectors.md) |

A new install on Render, Railway, CapRover, Coolify or Dokploy makes `CONNECTOR_SECRETS_KEY` itself.
Read it in the environment variables of `api`. On Coolify and Dokploy it is
`SERVICE_REALBASE64_INSTALLKEY` in the project's environment variables.

**Back up both, apart from the database.** A database backup holds only what they encrypted. If
one is lost, what it encrypted cannot be opened again.

## Install time

The [smoke test](../scripts/smoke.sh) times a disposable Compose stack from before image
pulls and builds through the [web sign-out check](../scripts/__tests__/web-sign-in-test.py).
The default `INSTALL_BUDGET_SECONDS` is 900. It checks migrations, sample data, storage
reachability, discovery and a temporary password-grant client's `GET /admin/scim/tokens`
response (HTTP 200). It also exercises web sign-in and renewal over HTTP.

The [smoke override](../deploy/compose/smoke.yml) keeps the API's second-factor check off.
The separate [admin OTP workflow](../.github/workflows/admin-otp.yml) tests both the default and
an install that requires it, including HTTP 403 after enrolment and 200 with a fresh code.

## When a server stops

An upgrade, a changed setting or a restart stops the API and the web app. From then on they take
nothing new, and they end what they have begun: a page, an upload, a list of invites. A server with
nothing to do stops within a second or two.

| Install       | How long they may take                                                          | Set by                                       |
| ------------- | ------------------------------------------------------------------------------- | -------------------------------------------- |
| Compose       | 60 seconds                                                                      | `stop_grace_period` of `api` and `web`       |
| Helm          | 65 seconds. For the first 5 a pod still answers, until no new requests reach it | `terminationGracePeriodSeconds`              |
| One container | 55 seconds, or what your host gives if that is less. Docker gives 10            | Your host, or `docker run --stop-timeout 60` |

The host cuts off any work still in progress when time runs out.

- **A list of invites** can take longer than the shutdown period if the database is slow. Some
  invites may remain unsent.
- **An upload** may take one hour. The person sees an error and sends the file again.
- **An answer from an AI provider** may take two minutes. The person asks again.

So upgrade when few people upload. To let every upload end, set the time to 3700 seconds. An upgrade
then waits for up to an hour whenever somebody is uploading.

In one container the file store and sign-in stop last, but after 7 seconds at the latest, so that they
can close properly when the host gives only 10. An upload that is still running then fails,
and so do sign-in accounts that a list of invites has yet to make.

## Two-step sign-in for admins

**Nobody is asked for a code from an authenticator app unless you
[require it of every admin](#require-it-of-every-admin).** A password, an emailed code or a company's
sign-in alone gets a person in, whatever role or authenticator their account still has.

**This is what you give up:** whoever can read an admin's email can get into the admin pages, with an
[emailed code](#sign-in-with-an-emailed-code) or [Forgot password?](#forgotten-passwords). For an admin
who signs in through a school or company, whoever controls that sign-in can do the same. Admins can read
and change everyone's records. If that is too much for your install, require the code.

A new install starts without the step, also when you import the realm file by hand. Keycloak follows the
setting at each start. The log says `LMS authenticator step turned off.` once it took the step out, and
`turned on.` once it put it there. It removes nobody's authenticator or role. A
person who set one up before can remove it under **Your account**, in the menu under their picture, when
the LMS makes [accounts by an invite](#accounts-made-by-an-invite). With steps of your own in the `lms`
realm instead of ours, the log says `left alone` and Keycloak goes on asking what you told it to.

**Keycloak needs the setting too.** Our Compose file, the one-click files and the one-container image
pass it on. Elsewhere, such as on Kubernetes, set `REQUIRE_ADMIN_MFA` on Keycloak to the same value as on
the API. Keycloak without the variable keeps the steps it has, so on an older install an admin with
`lms-admin` or an authenticator is still asked. Render is the exception: `auth` without it counts as `false`, so set `true`
on both `api` and `auth` there.

**What counts as a fresh sign-in:** for five minutes after it, people can create or change their password
and turn two-step sign-in off, at most five times in a quarter of an hour. A renewed session does not
count. The API reads the time from `auth_time` in the access token, which the `basic` client scope of
`lms-web` adds. Someone whose account a school, a company, Google or a directory looks after changes
nothing here. Changing a password does not end other sessions: end those in Keycloak under **Sessions**.

### Require it of every admin

Set `REQUIRE_ADMIN_MFA` to `true`, best before the first sign-in. It is off when missing, empty or
`false`. Any other value counts as on, so a typing mistake does not turn it off. It is read at start, so
restart after a change. Then nobody it applies to can turn it off for themselves.

- **Compose:** set it in the root `.env`.
- **Helm:** set `config.REQUIRE_ADMIN_MFA: 'true'`, and the same variable on your Keycloak. With an
  image other than ours, run [the script](../deploy/keycloak/apply-authenticator-step.sh) once instead,
  with `REQUIRE_ADMIN_MFA=true` and `kcadm.sh` on `PATH`. Set `KEYCLOAK_URL`, `KEYCLOAK_ADMIN_USER` and
  `KC_CLI_PASSWORD` too.
- **Render, Railway and CapRover:** set it on `api` and on `auth`, then redeploy both. On Railway `auth`
  takes it from `api`. `auth` needs it because it makes the first admin's account.
- **Coolify and Dokploy:** set it once in the project's environment variables. The file passes it to
  both services.
- **`create-first-admin.sh` in the Keycloak container:** put `REQUIRE_ADMIN_MFA=true` in front of it.

**On a new install, wait for `LMS authenticator step turned on.` in Keycloak's log** before the first
sign-in. Someone who signs in earlier isn't asked for a code, and the API keeps them out of the admin
pages until they sign in again.

**Never set `true` on `api` alone.** The API then asks for a code, but Keycloak never has the first admin
set one up, so they cannot open the admin pages.

**On an install that already has admins,** first assign `lms-admin` to every one of them as below and
have them enrol, starting with your own account. An admin without it cannot open the admin pages once
the setting is on, also when they set up a code themselves.

- **School accounts** must [enrol and verify the device before role assignment](sign-in-saml.md#two-step-sign-in-after-saml).
  End all sessions immediately after assignment and recheck the devices.
- **Local accounts** get `lms-admin` in the same step: when you create the account for an
  admin in `lms`, open its **Role mapping → Assign role** and assign `lms-admin` right away.
  For an account that already exists, open it under **Users** and do the same. Then have the
  person [enrol an authenticator](#enrol-an-authenticator). With
  [accounts made by an invite](#accounts-made-by-an-invite) set up, giving the LMS role does this for a
  local account that exists, and Keycloak has the person set up a code at their next sign-in.

Apply this to each LMS `admin`, `it_admin` and `auditor`. The API withholds these roles until the
access token lists `otp` in `amr` (authentication methods used). Other roles still work. Unless
[accounts made by an invite](#accounts-made-by-an-invite) is set up, giving someone the role in the LMS
does not assign `lms-admin`, so a Keycloak administrator has to. With it set up, that is left only
for a school account, or when the page that gave the role says so: Keycloak did not answer in
time, or the person has no account yet. The API then logs `sign-in code left to do by hand` with the
person's ID and the reason. Removing the LMS role never removes `lms-admin`, and a role that comes
from a directory sync or a sign-in group never assigns it. Until it is assigned, `GET /me` answers
with `adminNeedsCode` (`local`, or `school` after a school sign-in). If no other role
opens the admin area, it tells them their role needs a one-time code and to ask
whoever runs sign-in. A code they set up themselves counts only once the account has `lms-admin`.

#### An admin with several LMSs

Where [one account can be in several LMSs](#several-lmss-with-one-account), an LMS never assigns
`lms-admin` to an account that is used in another one. The person does that without help: the admin
pages offer **Set up a one-time code**, then **Turn on and sign in**, which assigns `lms-admin` to their
own account. It needs [accounts made by an invite](#accounts-made-by-an-invite). It is for accounts that sign in with a
password or an emailed code. For one that signs in through Google, a school or a company, assign the
role by hand as above. While an account is an admin's in any of its LMSs, nobody can turn its code off.

The same goes for an `admin` or `auditor` role given by a CSV file. With
[accounts made by an invite](#accounts-made-by-an-invite) set up, the import assigns `lms-admin` to the
local accounts it finds once the people are saved. It takes seven seconds at most, and its answer
says who is left to do by hand. Without it, assign the role yourself.

### Stop requiring it

Set `REQUIRE_ADMIN_MFA` to `false` in the same places, on Keycloak too, and restart both. From then on
nobody is asked for a code, also not the admins you have already. Their role in Keycloak and their
authenticator stay, so requiring it again later asks them as before.

### Enrol an authenticator

1. Sign in at `<Keycloak URL>/realms/lms/account/`. If there is no setup prompt, choose
   **Account security → Signing in → Set up Authenticator application**.
2. Scan the private QR code in an app that supports time-based codes (TOTP, SHA1, six
   digits, 30 seconds).
3. Enter the code to save the device. A code still works for 30 seconds after it changes.
4. Sign out. For a school account, complete the [device and role checks](sign-in-saml.md#two-step-sign-in-after-saml)
   before signing back in.
5. Sign in to the LMS with a fresh code and verify the expected admin role.

A local account that opens the LMS admin area while still signed in from the setup is sent
through sign-in once, and Keycloak asks for a code without the password. If Keycloak asks for
no code, because the install requires one and `lms-admin` is not assigned, the admin area says so and sends nobody again.
A school account is never sent: its device is checked first.

### Recover a lost authenticator

1. Have another Keycloak administrator verify the person's identity through a trusted channel.
2. In **Users**, select the person. For a school account, remove `lms-admin` first.
3. End all their sessions under **Sessions**.
4. Remove the lost device under **Credentials**.
5. [Enrol the replacement](#enrol-an-authenticator). Previously issued tokens can remain
   valid until they expire.

## Sign-in settings

Set `OIDC_ISSUER` and `OIDC_AUDIENCE=lms-web` on the API. The issuer must match the
token's `iss` exactly. `OIDC_JWKS_URL` points to the public signing keys (JWKS). Leave
it empty to find the key URL through the issuer on first use. The `sign-in issuer found`
log appears before key retrieval.

### Optional issuer discovery at startup

Use only on a trusted private network where you can set the API environment directly.
The web app still needs its explicit issuer. Clear `OIDC_ISSUER` on the API and set,
for example, these values on a network with a service named `keycloak`.

```dotenv
OIDC_JWKS_URL=http://keycloak:8080/realms/lms/protocol/openid-connect/certs
OIDC_AUDIENCE=lms-web
```

Compose sets the API issuer from `KC_HOSTNAME` and fixes the audience and key URL.
Changing these three API variables requires a Compose service override. Helm requires
`config.OIDC_ISSUER` and rejects `config.OIDC_REALM`. Only key discovery is optional there.

The API reads `.well-known/openid-configuration` at the private realm URL. For a custom
key path the realm defaults to `/realms/lms`. Override its name with `OIDC_REALM`.
[Allowed hosts](../apps/api/src/config.ts) include single-label names, `.internal`,
`.svc.cluster.local`, loopback and private IPs. The API refuses redirects. The reported
issuer must use HTTPS except on loopback and match the realm path, including any prefix.

Discovery retries with delays from one to 30 seconds. Sign-in routes return 503 until
the issuer is known. The API keeps that issuer until restart. The
[MCP endpoint](architecture/mcp-server.md) requires an explicit issuer even with
`MCP_ENABLED=true`. Otherwise `/mcp` stays off and `/ready` reports `"mcp":false`.

## Session length

Keycloak imports these defaults from [the realm](../deploy/keycloak/lms-realm.json) on first
start. Use whole seconds up to 2147483647. Each idle timeout must be at least **300** seconds
and no longer than its matching maximum. Each maximum must be at least **900** seconds.
Access tokens must last **60–3600** seconds and fit within **both** the SSO and Remember Me
idle timeouts, even when Remember Me is off.

| Keycloak setting      | Default       | Environment variable           | What it controls                                       |
| --------------------- | ------------- | ------------------------------ | ------------------------------------------------------ |
| SSO session idle      | 1800 (30 min) | `LMS_SSO_IDLE_SECONDS`         | Time since the last authentication or token refresh    |
| SSO session max       | 36000 (10 h)  | `LMS_SSO_MAX_SECONDS`          | Total sign-in time, even with regular activity         |
| Remember Me idle      | 1800 (30 min) | `LMS_REMEMBER_ME_IDLE_SECONDS` | Inactivity limit when the user selects Remember Me     |
| Remember Me max       | 36000 (10 h)  | `LMS_REMEMBER_ME_MAX_SECONDS`  | Total sign-in time with Remember Me                    |
| Access token lifespan | 300 (5 min)   | `LMS_ACCESS_TOKEN_SECONDS`     | Lifetime of a newly issued access token                |
| Offline session idle  | 1800 (30 min) | `LMS_OFFLINE_IDLE_SECONDS`     | Time an offline token can go unused before revocation  |
| Offline session max   | 36000 (10 h)  | `LMS_OFFLINE_MAX_SECONDS`      | Hard limit even if the offline token is used regularly |

Remember Me is off by default. Refreshing a token resets the idle timer. The API can
accept a previously issued token until it expires, plus five seconds of clock tolerance.
The `lms-web` client has no `offline_access` scope.

### Apply changes

[The session script](../deploy/keycloak/apply-session-length.sh) updates all seven settings
and enables the offline maximum. Include every override you want to keep. Unset values
use the defaults above.

- **Compose** reads the root `.env` when creating `keycloak`. [Upgrade older installs](upgrade.md)
  first. [Restart](upgrade.md#restart-with-new-settings) after edits.
- **Render, Railway and CapRover** use the settings on `auth`. Redeploy after editing them.
- **Helm** uses external Keycloak. After editing `keycloakSession`, [run `helm upgrade`](../deploy/helm/README.md#upgrade-and-migrate)
  **before** `helm get notes open-lms -n lms`. Run the command in the new notes from
  the repository root with `kcadm.sh` on `PATH`. Export `KEYCLOAK_URL` (server URL)
  and `KEYCLOAK_ADMIN_USER` (master administrator) first.

On the bundled image or Compose, any session variable triggers an update at each start.
Compose and Render supply all seven. Look for `LMS session lengths applied.` in the logs.
A failed update leaves Keycloak running. Check the values and administrator credentials.

#### Replace the temporary administrator

1. In `master`, create a permanent administrator with the `admin` role.
2. Confirm you can sign in with the new account before retiring the temporary one.
3. For automatic updates, create a dedicated `master` user with a permanent password
   and no pending required actions.
4. On the `lms-realm` client, grant `manage-realm` for session settings, the
   [fixed email](#upgrade-an-existing-realm) and [forgotten passwords](#forgotten-passwords). Also grant
   `manage-clients` for automatic `lms-web` redirects, or [maintain redirects manually](#web-sign-in).
   For [accounts made by an invite](#accounts-made-by-an-invite), grant `manage-clients` and
   `manage-users`.
5. Configure the update account. Changing an environment variable does not reset a password.
   - On `auth`, replace `KC_BOOTSTRAP_ADMIN_USERNAME` and `KC_BOOTSTRAP_ADMIN_PASSWORD`.
   - On Compose, set `KEYCLOAK_ADMIN_PASSWORD` in `.env`. The username is fixed to `admin`.
     Override `KC_BOOTSTRAP_ADMIN_USERNAME` under `services.keycloak.environment` in your
     Compose file if the name changes.
6. Redeploy Keycloak with the new credentials stored as secrets.
7. Verify the update logs before deleting the temporary user.

To retry only the session update, run `bash /opt/keycloak/bin/apply-session-length.sh`
in `auth` with `KEYCLOAK_ADMIN_USER` set. On Compose, replace `admin` below with your
administrator's username. Enter the password when prompted.

```sh
docker compose --env-file .env -f deploy/compose/docker-compose.yml \
  exec -e KEYCLOAK_ADMIN_USER=admin keycloak bash /opt/keycloak/bin/apply-session-length.sh
```

### Upgrade an existing realm

Startup imports [lms-realm.json](../deploy/keycloak/lms-realm.json) only for a new realm.
Every start also makes sure that only an administrator can change an account's email, because the
LMS knows people by it. Look for `LMS fixed email applied.` in the logs. For a Keycloak of your own,
run [the script](../deploy/keycloak/apply-fixed-email.sh) once with `kcadm.sh` on `PATH`. Set
`KEYCLOAK_URL`, `KEYCLOAK_ADMIN_USER` and `KC_CLI_PASSWORD` first. It needs `manage-realm`.
To correct someone's address, change it under **Users** in the Keycloak console.

The session script does not install sign-in flows, and the
[password reset](#forgotten-passwords) installs only its own. Before upgrading the API, open the
`lms` realm in the [Keycloak console](#create-the-account-by-hand) and check the following.

1. Create the `lms-admin` realm role if missing. Check that `lms-web` is a public client
   with Standard flow on, implicit flow and direct grants off, PKCE `S256` and the
   [correct web addresses](#web-sign-in).
2. Under **Authentication**, set the OTP policy to TOTP, SHA1, six digits and 30 seconds.
   Set **Look around window** to 1, so a code that has just changed is still accepted.
   Enable **Configure OTP** under **Required actions** with **Default action** off.
3. Under **Authentication → Flows**, create or update the top-level basic flow **LMS browser**.
   The other four rows are basic subflows. Add each row's steps from left to right.

   | Flow                  | Steps in order                                                           |
   | --------------------- | ------------------------------------------------------------------------ |
   | **LMS browser**       | **LMS identify** required, **LMS admin OTP** conditional                 |
   | **LMS identify**      | Cookie, Identity Provider Redirector, **LMS forms**, all alternative     |
   | **LMS forms**         | Username Password Form required, **LMS voluntary OTP** conditional       |
   | **LMS voluntary OTP** | User Role (`lms-admin` negated), User Configured, OTP Form, all required |
   | **LMS admin OTP**     | User Role (`lms-admin`), OTP Form, both required                         |

4. On the **LMS admin OTP** form, configure **LMS OTP evidence** with reference `otp`
   and maximum age `36000` seconds. Leave the voluntary form without a reference.
5. Bind **Browser** to **LMS browser**.
6. Under **Clients → lms-web → Client scopes**, add the **Authentication methods** mapper
   (`oidc-amr-mapper`) to the dedicated scope with **Add to access token** on.
7. Remove `offline_access` from the client's assigned scopes. Revoke old grants under
   **Users → select user → Consents**.
8. Enable **Save events** and **Include representation** under **Realm settings → Events →
   Admin events settings**.
9. [Apply the session limits](#apply-changes). Replace the old offline idle value `604800`
   with `1800` before using the ten-hour maximum. Check **Offline Session Max Limited**
   under **Realm settings → Sessions**.
10. For school sign-in, [install the separate LMS after SSO flow](sign-in-saml.md#add-the-flow-to-an-existing-realm).
11. [Set up two-step sign-in](#two-step-sign-in-for-admins) for each existing admin.
12. End existing admin sessions under **Users → select user → Sessions**.
13. Verify a fresh admin sign-in with a new code before restricting the console again.

To add a Google, Microsoft Entra or Okta button, follow [the short guide](sign-in-providers.md).
To connect a directory, see [LDAP or Active Directory](sign-in-ldap.md),
[SAML](sign-in-saml.md) and [group-to-role mappings](group-role-mappings.md).
