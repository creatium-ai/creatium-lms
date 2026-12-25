<div align="center">

<img src="apps/web/public/maker-icon.svg" width="72" height="72" alt="" />

# Creatium LMS

**The LMS your company owns.**<br />
Build courses, invite your team and see who has finished. Free and open source.

[Try it free](https://lms.creatium.com/sign-up) ·
[Install it](#install-it-yourself) ·
[Guides](docs/README.md) ·
[What is ready](https://lms.creatium.com/docs/status) ·
[Report a problem](https://github.com/creatium-ai/creatium-lms/issues/new/choose)

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-10515A)](LICENSE)
[![Pull requests welcome](https://img.shields.io/badge/pull_requests-welcome-10515A)](CONTRIBUTING.md)

<img src="docs/screenshots/learner-home.webp" width="880" alt="The learner's home page: the course to continue, progress in numbers, and four courses" />

<br />

</div>

An LMS (learning management system) is where a company keeps its training: the courses, the people
who take them, and their progress. This one carries your own brand, and you decide where your people's
data is kept: in your own cloud, or with us.

## Contents

- [What you can do](#what-you-can-do)
- [Get started](#get-started)
- [Install it yourself](#install-it-yourself)
- [Guides](#guides)
- [Questions](#questions)
- [Help and contributing](#help-and-contributing)

## What you can do

### Build a course from anything

Write pages, add videos, PDFs and links, or bring SCORM and cmi5 packages from your other authoring
tools. Add AI coaches, roleplays and assessments with a link, so people practice too.

<img src="docs/screenshots/add-lesson.webp" width="880" alt="Eight kinds of lessons to choose from, such as a page, a video or a coach" />

### See how everyone is doing

Invite people by email or import a list, then assign courses with due dates. See progress for each
person, team and course, and download it for your reports.

<img src="docs/screenshots/course-people.webp" width="880" alt="A course with the people who take it, and how far each one is" />

### Make it yours

Your logo, your color, your pictures, and a choice of looks for the learner's pages.

<img src="docs/screenshots/brand.webp" width="880" alt="The Brand page, with three looks for learners, the logo and the color" />

### Everything else

| Part                             | What you get                                                                                                                                                                              |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Library**                      | Keep a video, page or coach once and [use it in many courses](https://lms.creatium.com/docs/library)                                                                                      |
| **People**                       | [Teams, groups](https://lms.creatium.com/docs/people) and [roles](https://lms.creatium.com/docs/roles), so each person sees and does what they should                                     |
| **Sign-in**                      | An emailed code, a password, [Google, Microsoft or Okta](https://lms.creatium.com/docs/sign-in), [SAML](https://lms.creatium.com/docs/saml) or [LDAP](https://lms.creatium.com/docs/ldap) |
| **Accounts from your directory** | [SCIM](https://lms.creatium.com/docs/account-sync) adds and removes people for you, and [groups give roles](https://lms.creatium.com/docs/group-roles)                                    |
| **Reports**                      | [Analytics](https://lms.creatium.com/docs/analytics) with a CSV file, and an [audit log](https://lms.creatium.com/docs/audit-log) of who changed what                                     |
| **Outside tools**                | [LTI 1.3](https://lms.creatium.com/docs/outside-tools), and [connectors](https://lms.creatium.com/docs/connectors) for tools such as Google Drive and Notion                              |
| **Claude and ChatGPT**           | Learners can [ask about their courses](https://lms.creatium.com/docs/ai-assistants) from their own assistant                                                                              |
| **Phones**                       | The learner's pages [fit a phone](docs/screenshots/learner-phone.webp), in the browser                                                                                                    |

Some of this is still being finished. [What is ready](https://lms.creatium.com/docs/status) says what
works today.

## Get started

There are two ways to use it.

|                  | On our servers                                | On your own cloud or server        |
| ---------------- | --------------------------------------------- | ---------------------------------- |
| **Best for**     | Starting today, with nothing to install       | Keeping everything in your account |
| **Price**        | $3 per learner per year, free while we launch | Free. You pay only your cloud host |
| **You need**     | An email address                              | An account with a cloud host       |
| **Your data is** | With us, separate from every other company    | In your own account                |
| **SCORM**        | Coming                                        | Yes                                |
| **Start**        | [Sign up](https://lms.creatium.com/sign-up)   | [Install it](#install-it-yourself) |

## Install it yourself

### Try it first

These set up everything for you. They are made for a trial.

**Render** is the easiest. Press the button and follow the steps. It was ready in about 6 minutes in
our test.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/creatium-ai/creatium-lms)

**Google Cloud** opens a guide in your browser that takes you through it. It was ready in about 10
minutes in our test.

[![Open in Cloud Shell](https://gstatic.com/cloudssh/images/open-btn.svg)](https://shell.cloud.google.com/cloudshell/editor?cloudshell_git_repo=https://github.com/creatium-ai/creatium-lms&cloudshell_git_branch=main&cloudshell_tutorial=deploy/google-cloud/tutorial.md&show=terminal)

More: [Railway](https://lms.creatium.com/docs/railway),
[Coolify and Dokploy](https://lms.creatium.com/docs/coolify-dokploy) and
[other hosts](docs/deploy.md).

### For your whole company

| Where                                                       | What you need                                              |
| ----------------------------------------------------------- | ---------------------------------------------------------- |
| [Your own server](https://lms.creatium.com/docs/own-server) | One machine with Docker and 15 GB of free disk space       |
| [Kubernetes](https://lms.creatium.com/docs/kubernetes)      | A cluster. The [Helm chart](deploy/helm/README.md) is here |

### After the install

1. [Create the first admin and finish the setup](https://lms.creatium.com/docs/after-install)
2. [Turn on invites by email](https://lms.creatium.com/docs/email)
3. [Set up backups](https://lms.creatium.com/docs/backups)

> [!TIP]
> Not sure how? [Claude or ChatGPT can take you through it](https://lms.creatium.com/docs/deploy-with-ai),
> one step at a time.

## Guides

| You are…                 | Start with                                                                                                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Making courses**       | [Create a course](https://lms.creatium.com/docs/courses) · [Videos and packages](https://lms.creatium.com/docs/videos-packages) · [Coaches and outside tools](https://lms.creatium.com/docs/outside-tools) |
| **Looking after people** | [People, teams and groups](https://lms.creatium.com/docs/people) · [Roles](https://lms.creatium.com/docs/roles) · [Analytics](https://lms.creatium.com/docs/analytics)                                     |
| **A learner**            | [A short tour](https://lms.creatium.com/docs/learner-guide)                                                                                                                                                |
| **Running the server**   | [Backups](https://lms.creatium.com/docs/backups) · [Upgrades](https://lms.creatium.com/docs/upgrades) · [Troubleshooting](https://lms.creatium.com/docs/troubleshooting)                                   |
| **A developer**          | [Run it from the source code](docs/development.md) · [How it's built](docs/architecture.md) · [API](https://lms.creatium.com/docs/api)                                                                     |

**[See every guide](docs/README.md)**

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
[an address of their own](docs/deploy.md#scorm-and-cmi5-courses) first. On our servers, packages are
coming.

</details>

<details>
<summary><b>Can we change it?</b></summary>
<br />

Yes. The whole source code is here. If you change it and let others use it over a network, the
license asks you to share your changes too.

</details>

<details>
<summary><b>Is it finished?</b></summary>
<br />

It's new and gets better every week. [What is ready](https://lms.creatium.com/docs/status) says what
works today and what is coming.

</details>

## Help and contributing

- **Something is wrong, or you miss something?** [Tell us](https://github.com/creatium-ai/creatium-lms/issues/new/choose).
  A form asks for what we need.
- **You found a security problem?** [Report it privately](https://github.com/creatium-ai/creatium-lms/security/advisories/new),
  never in an issue.
- **You want to help build it?** Read [how to contribute](CONTRIBUTING.md), then
  [run it from the source code](docs/development.md). It's written in TypeScript, with Next.js,
  Express and PostgreSQL.

## License

[AGPL-3.0](LICENSE). You may use, change and share it. If you change it and let others use it over a
network, share your changes too.
