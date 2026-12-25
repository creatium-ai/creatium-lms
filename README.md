# Creatium LMS

**The LMS your company owns.** Build courses, invite your team and see who has finished. It's free and open source, and your
people's data stays with you.

**[Try it free](https://lms.creatium.com/sign-up)** ·
**[Install it yourself](#install-it-yourself)** ·
**[Read the guides](https://lms.creatium.com/docs)**

![The learner's home page: the course to continue, progress in numbers, and four courses](docs/screenshots/learner-home.webp)

An LMS (learning management system) is where a company keeps its training: the courses, the people
who take them, and their progress.

## What you can do

- **Build a course.** Write pages, add videos and PDFs, or upload SCORM and cmi5 packages from other
  authoring tools.
- **Let people practice.** Add AI coaches, roleplays and assessments with a link.
- **Invite your team.** Send invites by email or import a list, then assign courses with due dates.
- **See who has finished.** Progress for each person, team and course, and a file for your reports.
- **Make it yours.** Your logo, your colors and your pictures.
- **Sign in your way.** An emailed code, a password, Google, Microsoft, Okta, SAML or LDAP.

| Add a lesson                                                                                                   | See how everyone is doing                                                                             |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| ![Eight kinds of lessons to choose from, such as a page, a video or a coach](docs/screenshots/add-lesson.webp) | ![A course with the people who take it, and how far each one is](docs/screenshots/course-people.webp) |

## Two ways to use it

|                  | On your own cloud or server        | On our servers                                |
| ---------------- | ---------------------------------- | --------------------------------------------- |
| **Price**        | Free                               | $3 per learner per year, free while we launch |
| **You need**     | An account with a cloud host       | An email address                              |
| **Your data is** | In your own account                | With us, separate from every other company    |
| **Start**        | [Install it](#install-it-yourself) | [Sign up](https://lms.creatium.com/sign-up)   |

## Install it yourself

The LMS is free. You pay only your cloud host.

**The easiest way** is Render. Press the button, sign in to Render and follow the steps:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/creatium-ai/creatium-lms)

**On Google Cloud**, this button opens a guide in your browser that takes you through it:

[![Open in Cloud Shell](https://gstatic.com/cloudssh/images/open-btn.svg)](https://shell.cloud.google.com/cloudshell/editor?cloudshell_git_repo=https://github.com/creatium-ai/creatium-lms&cloudshell_git_branch=main&cloudshell_tutorial=deploy/google-cloud/tutorial.md&show=terminal)

Both are the quickest way to try it. For your whole company, use one of these:

- [Your own server](https://lms.creatium.com/docs/own-server), with Docker
- [Kubernetes](deploy/helm/README.md), with a Helm chart

There are also guides for [Railway](docs/deploy.md#railway),
[Coolify and Dokploy](docs/deploy.md#coolify-and-dokploy) and
[other hosts](docs/deploy.md). If you'd like help, [Claude or ChatGPT can take you through
it](https://lms.creatium.com/docs/deploy-with-ai).

## Questions

**Is it really free?** Yes. There is no limit on people or courses when you run it yourself.

**Who can see our data?** When you run it yourself, only you. Courses, people and progress stay in
your own database.

**Do our SCORM courses work?** Yes, SCORM 1.2 and SCORM 2004, when you run it yourself. On your own
domain, packages need [an address of their own](docs/deploy.md#scorm-and-cmi5-courses) first. On our
servers, packages are coming.

**Is it finished?** It's new and gets better every week. [What is ready](https://lms.creatium.com/docs/status)
says what works today and what is coming.

**Something is wrong. Where do I say so?** [Open an issue](https://github.com/creatium-ai/creatium-lms/issues).
For a
security problem, [report it privately](https://github.com/creatium-ai/creatium-lms/security/advisories/new)
instead.

## For developers

- [Run it from the source code](docs/development.md), with the layout, commands and checks
- [How it's built](docs/architecture.md): TypeScript, Next.js, Express and PostgreSQL
- [How to contribute](CONTRIBUTING.md)

## License

[AGPL-3.0](LICENSE). You may use, change and share it. If you change it and let others use it over a
network, share your changes too.
