<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/creatium-lms-dark.svg" />
  <img src="docs/images/creatium-lms.svg" width="340" alt="Creatium LMS" />
</picture>

### The LMS your company owns

Build courses, invite your team and see who has finished.<br />
Free, open source, and yours to run anywhere.

[Try it free](https://lms.creatium.com/sign-up) ·
[Your first hour](docs/getting-started.md) ·
[Install it](#install-it-yourself) ·
[All guides](docs/README.md) ·
[Report a problem](https://github.com/creatium-ai/creatium-lms/issues/new/choose)

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-10515A)](LICENSE)
[![Pull requests welcome](https://img.shields.io/badge/pull_requests-welcome-10515A)](CONTRIBUTING.md)

</div>

---

An LMS (learning management system) is where a company keeps its training: the courses, the people who
take them, and their progress. Creatium LMS is a complete one that you can run yourself. It carries
your brand, plays the courses you already have, and keeps your people's data where you decide.

**New here?** [Your first hour](docs/getting-started.md) takes you from an empty LMS to a course your
team can take.

## Contents

- [Why Creatium LMS](#why-creatium-lms)
- [What you can do](#what-you-can-do): [courses](#build-courses) · [people](#look-after-people) ·
  [learners](#learn) · [progress](#see-progress) · [brand](#make-it-yours) ·
  [connections](#connect-what-you-already-use)
- [Two ways to use it](#two-ways-to-use-it)
- [Install it yourself](#install-it-yourself)
- [How it works](#how-it-works)
- [Your data and security](#your-data-and-security)
- [What is ready](#what-is-ready)
- [Guides](#guides)
- [For developers](#for-developers)
- [Questions](#questions)
- [Help and contributing](#help-and-contributing)

## Why Creatium LMS

- **You own it.** The code, the database and the files can all be in your own cloud account. There is
  no limit on people or courses when you run it yourself.
- **It plays what you have.** SCORM 1.2, SCORM 2004 and cmi5 packages from other authoring tools, plus
  videos, PDFs and web pages.
- **People practice, not only read.** Put an AI coach, a roleplay or an assessment right in the course.
- **It looks like you.** Your logo, your colors, your pictures and a choice of looks for learners.
- **It fits your company.** Work accounts, your directory, teams inside teams, and roles.

## What you can do

### Build courses

A **course** has **modules**, and a module has **lessons**. You name it, fill it and publish it, in three
steps. A draft stays hidden until you publish.

| Lesson                         | What you add                           | When it counts as done                               |
| ------------------------------ | -------------------------------------- | ---------------------------------------------------- |
| **Page**                       | Text and pictures you write in the LMS | The learner says so                                  |
| **Video**                      | A link, an embed code or a video file  | Enough was watched, or the learner says so           |
| **Web page or PDF**            | Its link or embed code                 | The learner says so                                  |
| **SCORM or cmi5**              | The zip from your authoring tool       | The package reports it, with its score if it has one |
| **Coach** or **roleplay**      | Its link or embed code                 | The learner says so, or the tool reports it          |
| **Assessment**, **simulation** | Its link or embed code                 | The learner says so, or the tool reports it          |

- **Reuse:** keep an item in the [library](https://lms.creatium.com/docs/library) and add it to many courses.
- **Big packages:** a SCORM package with several lessons becomes several lessons, each with its own
  progress. [SCORM 1.2 lesson rules](docs/scorm-packages.md) can require finishing one lesson before another opens.
- **Safe changes:** edit a published course whenever you like. What learners have done is kept.
- **New versions:** people in the middle of a package finish the one they started.

Read more: [Create a course](https://lms.creatium.com/docs/courses) ·
[Videos and packages](https://lms.creatium.com/docs/videos-packages)

### Look after people

- **Add people** by email invite, from a CSV file with up to 20,000 people, or straight from your
  directory.
- **Teams** show who reports where. A team can contain other teams. **Groups** are flat lists, for a
  cohort or a project.
- **Assign** a course to a person, a team, a group or everyone. Whoever joins later gets it too.
- **For many people at once,** [assign courses from a spreadsheet](docs/assign-from-a-spreadsheet.md).
- **Due dates** can be a fixed day, or a number of days after each person gets the course.
- **When someone leaves,** turn the account off. Their history is kept.

| Role        | What they can do                                                                 |
| ----------- | -------------------------------------------------------------------------------- |
| **Learner** | Take courses                                                                     |
| **Creator** | Make and change courses                                                          |
| **Manager** | See people and their progress, for the whole company or only for their own teams |
| **Admin**   | Everything, with the settings                                                    |

Read more: [People, teams and groups](https://lms.creatium.com/docs/people) ·
[Roles](https://lms.creatium.com/docs/roles) · [Due dates](docs/course-due-dates.md)

### Learn

- Home shows the course to continue, the other courses and how far you are.
- Leave in the middle and your place is kept, also inside a package.
- Everything opens in the browser and fits a phone. There is no app to install.
- Learners see their own finished courses and time spent. Other learners can't.

You can send your team the [short tour for learners](https://lms.creatium.com/docs/learner-guide).

### See progress

- **Analytics** shows who enrolled, who finished and who is active, by day, team and course.
- **Scores** from packages and connected tools show beside each person.
- **Export** gives you a CSV file for your own reports.
- **The audit log** says who changed what, and when. Nobody can edit it in the LMS.

Read more: [Analytics](https://lms.creatium.com/docs/analytics) ·
[Audit log](https://lms.creatium.com/docs/audit-log)

### Make it yours

Change the logo, colors and pictures on the **Brand** page, without any code. Choose one of three looks
for the learner's pages:

| Look      | What it is like                                             |
| --------- | ----------------------------------------------------------- |
| **Atlas** | Light, with all courses on one board. This is the default   |
| **Paper** | Light and quiet, with one course and its modules up front   |
| **Room**  | Dark glass over a picture of a room, with a coach beside it |

Read more: [Name, logo and coach](https://lms.creatium.com/docs/brand) ·
[Looks for learners](docs/learner-themes.md)

### Connect what you already use

| What                    | How                                                                                                                                                                                                               |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sign-in**             | A code by email, a password, [Google, Microsoft Entra or Okta](https://lms.creatium.com/docs/sign-in), [SAML](https://lms.creatium.com/docs/saml), [LDAP or Active Directory](https://lms.creatium.com/docs/ldap) |
| **Your directory**      | [SCIM 2.0](https://lms.creatium.com/docs/account-sync) adds and removes people, and [groups give roles](https://lms.creatium.com/docs/group-roles)                                                                |
| **Learning tools**      | [LTI 1.3](https://lms.creatium.com/docs/outside-tools) opens a tool and gets the result back                                                                                                                      |
| **Learners' own tools** | [Connectors](https://lms.creatium.com/docs/connectors) for Google Drive, OneDrive, Google and Outlook Calendar, Notion, Jira, Linear, GitHub, Salesforce and HubSpot. They only read, and only names              |
| **Claude and ChatGPT**  | Learners can [ask about their courses](https://lms.creatium.com/docs/ai-assistants) and progress                                                                                                                  |
| **Your own systems**    | [An API](https://lms.creatium.com/docs/api) that describes itself with OpenAPI 3.1                                                                                                                                |

## Two ways to use it

|                  | On our servers                                | On your own cloud or server        |
| ---------------- | --------------------------------------------- | ---------------------------------- |
| **Best for**     | Starting today, with nothing to install       | Keeping everything in your account |
| **Price**        | $3 per learner per year, free while we launch | Free. You pay only your cloud host |
| **You need**     | An email address                              | An account with a cloud host       |
| **Your data is** | With us, separate from every other company    | In your own account                |
| **SCORM**        | Coming                                        | Yes                                |
| **Updates**      | We do them                                    | You choose when                    |
| **Start**        | [Sign up](https://lms.creatium.com/sign-up)   | [Install it](#install-it-yourself) |

## Install it yourself

### Which one is for me?

| Where                                                               | Best for                                 | What you need                                          |
| ------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------ |
| [Render](https://lms.creatium.com/docs/render)                      | A trial. The easiest                     | A Render account                                       |
| [Google Cloud](https://lms.creatium.com/docs/google-cloud)          | A trial in your own project              | A project with billing                                 |
| [AWS](docs/deploy.md#aws)                                           | A trial with a prefilled setup page      | An AWS account                                         |
| [Railway](https://lms.creatium.com/docs/railway)                    | A trial                                  | A Railway account                                      |
| [Coolify or Dokploy](https://lms.creatium.com/docs/coolify-dokploy) | A trial on your own server, with a panel | A server with Coolify or Dokploy                       |
| [Your own server](https://lms.creatium.com/docs/own-server)         | Your whole company                       | Docker, 15 GB of free disk space, two web names        |
| [Kubernetes](https://lms.creatium.com/docs/kubernetes)              | Your whole company, on a cluster         | A cluster, and the [Helm chart](deploy/helm/README.md) |

There are more in [Install the LMS](docs/deploy.md), which also has every setting.

### With one button

**Render** was ready in about 6 minutes in our test.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/creatium-ai/creatium-lms)

**Google Cloud** opens a guide in your browser. It was ready in about 10 minutes in our test.

[![Open in Cloud Shell](https://gstatic.com/cloudssh/images/open-btn.svg)](https://shell.cloud.google.com/cloudshell/editor?cloudshell_git_repo=https://github.com/creatium-ai/creatium-lms&cloudshell_git_branch=main&cloudshell_tutorial=deploy/google-cloud/tutorial.md&show=terminal)

### On your own server

<details>
<summary><b>Show the steps</b></summary>
<br />

This starts the LMS on one machine, to look at it there. You need Docker with Compose v2.

1. Get the code, and copy the settings file.

   ```bash
   git clone https://github.com/creatium-ai/creatium-lms.git
   cd creatium-lms
   cp .env.example .env
   ```

2. Run this twice, to make two different passwords.

   ```bash
   openssl rand -hex 24
   ```

3. Open `.env` and set these three.

   | Setting                   | What to put there                    |
   | ------------------------- | ------------------------------------ |
   | `POSTGRES_PASSWORD`       | The first password                   |
   | `KEYCLOAK_ADMIN_PASSWORD` | The second password                  |
   | `BOOTSTRAP_ADMIN_EMAIL`   | The email address of the first admin |

4. In the same file, keep the LMS to this machine for now.

   ```dotenv
   LMS_WEB_PORT=127.0.0.1:3000
   LMS_API_PORT=127.0.0.1:4000
   ```

5. Start it. The command waits until everything is healthy.

   ```bash
   docker compose -f deploy/compose/docker-compose.yml --env-file .env up -d --build --wait
   ```

6. Create the first admin. It prints the address to open and a password, once.

   ```bash
   bash scripts/first-admin.sh
   ```

For a public address with HTTPS, follow
[Your own server](https://lms.creatium.com/docs/own-server). It gets the certificates for you.

</details>

### After the install

1. [Create the first admin and finish the setup](https://lms.creatium.com/docs/after-install)
2. [Turn on invites by email](https://lms.creatium.com/docs/email)
3. [Set up backups](https://lms.creatium.com/docs/backups), before you invite people
4. Read [Upgrades](https://lms.creatium.com/docs/upgrades) before you move to a newer version

> [!TIP]
> Not sure how? [Claude or ChatGPT can take you through it](https://lms.creatium.com/docs/deploy-with-ai),
> one step at a time.

## How it works

From the first lesson to the last check mark:

<picture>
  <source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="docs/images/how-it-works-phone-dark.svg">
  <source media="(max-width: 600px)" srcset="docs/images/how-it-works-phone.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works-dark.svg">
  <img src="docs/images/how-it-works.svg" width="100%" alt="Five steps. Add lessons: videos, pages, SCORM, a coach or a roleplay. Build a course: put the lessons in modules, in your order. Assign it to people, a team or a group, with a due date. People learn on a laptop or a phone. See progress: who has started and who has finished.">
</picture>

### What runs on your server

A few services, and people only ever see one web address.

<picture>
  <source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="docs/images/what-runs-phone-dark.svg">
  <source media="(max-width: 600px)" srcset="docs/images/what-runs-phone.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/what-runs-dark.svg">
  <img src="docs/images/what-runs.svg" width="100%" alt="Learners, creators, managers and admins open one web address. On your server, the web app and sign-in talk to the API, which keeps its data in a database, a file store and a cache. Your directory, email, coaches and tools, and assistants are optional, and off until you turn them on.">
</picture>

| Part           | What it does                                        | Made with                              |
| -------------- | --------------------------------------------------- | -------------------------------------- |
| **Web app**    | The learner's pages, and the admin area at `/admin` | Next.js, React                         |
| **API**        | Checks who may do what, and keeps the data          | Express, Zod, Drizzle                  |
| **Database**   | Courses, people and progress                        | PostgreSQL                             |
| **File store** | Uploaded videos, packages and pictures              | SeaweedFS, or any store that speaks S3 |
| **Sign-in**    | Passwords, codes and company sign-in                | Keycloak                               |
| **Cache**      | Data that is needed only for a short time           | Valkey                                 |

The [architecture guide](docs/architecture.md) follows a learner through all of it.

## Your data and security

- **It stays with you.** When you run it yourself, everything is in your own database and file store.
- **Nothing leaves by itself.** Data goes out only when you turn on something that sends it, such as
  email, an outside tool or an AI assistant.
- **Coaches know nothing about a learner** until you allow it, for each coach and each kind of
  information.
- **Packages are kept apart.** A SCORM package is a web page with scripts, so on a real domain it plays
  from a separate address, away from the LMS.
- **Keys are encrypted.** The keys you give for tools and AI providers are encrypted in the database.
- **Two-step sign-in** can be [required of every admin](https://lms.creatium.com/docs/two-step).

Found a weak spot? Please
[report it privately](https://github.com/creatium-ai/creatium-lms/security/advisories/new).

## What is ready

Creatium LMS is new, and gets better every week.

| Ready                                       | Still being finished                                                 |
| ------------------------------------------- | -------------------------------------------------------------------- |
| Courses, modules, pages, videos, PDFs       | Connectors: built, not yet tried with a real account at each service |
| SCORM and cmi5, when you run it yourself    | SCORM on our servers                                                 |
| Library, due dates, teams, groups and roles | Claude and ChatGPT: a last check in a real workspace                 |
| Every way to sign in, and SCIM              | Numbered releases with ready images                                  |
| Analytics, CSV files and the audit log      | A bundle for servers without internet access                         |

[What is ready](https://lms.creatium.com/docs/status) is the same list, with more detail.

## Guides

| You are…                 | Start with                                                                                                                                                                                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **New to it**            | [Your first hour](docs/getting-started.md) · [How it works](https://lms.creatium.com/docs/how-it-works)                                                                                                                                                   |
| **Making courses**       | [Create a course](https://lms.creatium.com/docs/courses) · [Videos and packages](https://lms.creatium.com/docs/videos-packages) · [The library](https://lms.creatium.com/docs/library) · [Coaches and tools](https://lms.creatium.com/docs/outside-tools) |
| **Looking after people** | [People, teams and groups](https://lms.creatium.com/docs/people) · [Roles](https://lms.creatium.com/docs/roles) · [Analytics](https://lms.creatium.com/docs/analytics)                                                                                    |
| **A learner**            | [A short tour](https://lms.creatium.com/docs/learner-guide) · [Accessibility](https://lms.creatium.com/docs/accessibility)                                                                                                                                |
| **Running the server**   | [Settings](https://lms.creatium.com/docs/settings) · [Backups](https://lms.creatium.com/docs/backups) · [Upgrades](https://lms.creatium.com/docs/upgrades) · [Troubleshooting](https://lms.creatium.com/docs/troubleshooting)                             |
| **A developer**          | [Run it from the source code](docs/development.md) · [Architecture](docs/architecture.md) · [API](https://lms.creatium.com/docs/api)                                                                                                                      |

**[See every guide](docs/README.md)**

## For developers

Everything is TypeScript, in one repository.

| Folder               | What is in it                              |
| -------------------- | ------------------------------------------ |
| `apps/web`           | The learner's pages and the admin area     |
| `apps/api`           | The API                                    |
| `packages/db`        | The database schema and its migrations     |
| `packages/contracts` | The shapes the web app and the API share   |
| `packages/standards` | SCORM 1.2 and 2004, xAPI, cmi5 and LTI 1.3 |
| `packages/maker-ui`  | Components, colors and icons               |
| `deploy`             | Compose, Helm and the one-click installs   |
| `docs`               | The guides for whoever runs or changes it  |
| `e2e`                | Browser tests for desktop and phone        |

With the database and the other services running, this starts the web app and the API:

```bash
pnpm install
pnpm dev
```

[Run it from the source code](docs/development.md) has every step, from an empty machine to a passing
test.

## Questions

<details>
<summary><b>Is it really free?</b></summary>
<br />

Yes. There is no limit on people or courses when you run it yourself. You pay only your cloud host.

</details>

<details>
<summary><b>Who can see our data?</b></summary>
<br />

When you run it yourself, only you. Courses, people and progress stay in your own database.

</details>

<details>
<summary><b>Do our SCORM courses work?</b></summary>
<br />

Yes, SCORM 1.2 and SCORM 2004, when you run it yourself. On your own domain, packages need
[an address of their own](docs/deploy.md#scorm-and-cmi5-courses) first. One zip can be up to 512 MB. On
our servers, packages are coming.

</details>

<details>
<summary><b>Do we need Creatium's coaches?</b></summary>
<br />

No. A coach, a roleplay or an assessment can come from any tool that gives you a link, an embed code or
an LTI 1.3 connection. Courses work without them too.

</details>

<details>
<summary><b>Can our people sign in with their work account?</b></summary>
<br />

Yes, when you run it yourself: with Google, Microsoft Entra, Okta, SAML, LDAP or Active Directory. See
[Sign-in](https://lms.creatium.com/docs/sign-in).

</details>

<details>
<summary><b>Do we need someone technical?</b></summary>
<br />

Not to use it, and not for the one-button installs. For your whole company on your own server, you want
someone who has used Docker or Kubernetes before.

</details>

<details>
<summary><b>Can we change it?</b></summary>
<br />

Yes. The whole source code is here. If you change it and let others use it over a network, the license
asks you to share your changes too.

</details>

<details>
<summary><b>Is there an app for phones?</b></summary>
<br />

No. The learner's pages open in the browser and fit a phone.

</details>

## Help and contributing

- **Something is wrong, or you miss something?**
  [Tell us](https://github.com/creatium-ai/creatium-lms/issues/new/choose). A form asks for what we need.
- **You found a security problem?**
  [Report it privately](https://github.com/creatium-ai/creatium-lms/security/advisories/new), never in an
  issue.
- **You want to help build it?** Read [how to contribute](CONTRIBUTING.md), then
  [run it from the source code](docs/development.md). A fix to a guide is welcome too.

## License

[AGPL-3.0](LICENSE). You may use, change and share it. If you change it and let others use it over a
network, share your changes too. The Creatium name and logo are not part of that license.
