# Guides

Every guide to Creatium LMS, by what you want to do. The short ones, with steps to follow, are on
[the website](https://lms.creatium.com/docs). The ones under [Details](#details) are here, for whoever
runs the server.

**New here?** Start with [your first hour](getting-started.md), then
[choose where it runs](#install).

## Install

| Guide                                                                | Best for                                      |
| -------------------------------------------------------------------- | --------------------------------------------- |
| [Your own server](https://lms.creatium.com/docs/own-server)          | Your whole company, on one machine            |
| [Kubernetes](https://lms.creatium.com/docs/kubernetes)               | Your whole company, on a cluster              |
| [Render](https://lms.creatium.com/docs/render)                       | A trial, and the easiest to start             |
| [Google Cloud](https://lms.creatium.com/docs/google-cloud)           | A trial in your own Google Cloud project      |
| [Railway](https://lms.creatium.com/docs/railway)                     | A trial from a template you make once         |
| [Coolify and Dokploy](https://lms.creatium.com/docs/coolify-dokploy) | A trial on your own server, with a web panel  |
| [Install with AI](https://lms.creatium.com/docs/deploy-with-ai)      | Letting Claude or ChatGPT take you through it |

## Set up

| Guide                                                            | What it covers                                  |
| ---------------------------------------------------------------- | ----------------------------------------------- |
| [After the install](https://lms.creatium.com/docs/after-install) | The first admin, the setup and the first course |
| [Settings](https://lms.creatium.com/docs/settings)               | What each setting does                          |
| [Name, logo and coach](https://lms.creatium.com/docs/brand)      | Your brand on every page                        |
| [Invites by email](https://lms.creatium.com/docs/email)          | Sending invites from your own address           |
| [Sample data](https://lms.creatium.com/docs/sample-data)         | A made-up company, to look around with          |

## Make courses

| Guide                                                                    | What it covers                               |
| ------------------------------------------------------------------------ | -------------------------------------------- |
| [Create a course](https://lms.creatium.com/docs/courses)                 | Modules, lessons and due dates               |
| [The library](https://lms.creatium.com/docs/library)                     | Using one item in many courses               |
| [Videos and packages](https://lms.creatium.com/docs/videos-packages)     | Uploads, SCORM and cmi5                      |
| [Coaches and outside tools](https://lms.creatium.com/docs/outside-tools) | AI coaches, roleplays and LTI tools          |
| [Connectors](https://lms.creatium.com/docs/connectors)                   | Reading from tools your company already uses |

## Look after people

| Guide                                                            | What it covers                           |
| ---------------------------------------------------------------- | ---------------------------------------- |
| [People, teams and groups](https://lms.creatium.com/docs/people) | Invites, imports and who belongs where   |
| [Roles](https://lms.creatium.com/docs/roles)                     | Who may see and do what                  |
| [Analytics](https://lms.creatium.com/docs/analytics)             | Who has finished, and a file for reports |
| [Audit log](https://lms.creatium.com/docs/audit-log)             | Who changed what, and when               |

## Let people sign in

| Guide                                                             | What it covers                         |
| ----------------------------------------------------------------- | -------------------------------------- |
| [Google, Microsoft, Okta](https://lms.creatium.com/docs/sign-in)  | A button on the sign-in page           |
| [SAML](https://lms.creatium.com/docs/saml)                        | Your company's or school's own sign-in |
| [LDAP and Active Directory](https://lms.creatium.com/docs/ldap)   | Passwords from your directory          |
| [Account sync (SCIM)](https://lms.creatium.com/docs/account-sync) | People added and removed for you       |
| [Roles from groups](https://lms.creatium.com/docs/group-roles)    | A role for everyone in a sign-in group |
| [Two-step sign-in](https://lms.creatium.com/docs/two-step)        | A code from an app, for admins         |

## For learners

| Guide                                                             | What it covers                                   |
| ----------------------------------------------------------------- | ------------------------------------------------ |
| [For learners](https://lms.creatium.com/docs/learner-guide)       | A short tour you can send to your people         |
| [Accessibility](https://lms.creatium.com/docs/accessibility)      | What works with a keyboard, and what doesn't yet |
| [Claude and ChatGPT](https://lms.creatium.com/docs/ai-assistants) | Asking about your courses from there             |

## Keep it running

| Guide                                                            | What it covers                         |
| ---------------------------------------------------------------- | -------------------------------------- |
| [Backups](https://lms.creatium.com/docs/backups)                 | Saving everything, and getting it back |
| [Upgrades](https://lms.creatium.com/docs/upgrades)               | Moving to a newer version              |
| [Troubleshooting](https://lms.creatium.com/docs/troubleshooting) | What to do when something doesn't work |

## Details

The long versions, with every setting and command.

**Install and run**

- [Every way to install, and every setting](deploy.md)
- [The Helm chart](../deploy/helm/README.md)
- [Back up and restore](backup.md)
- [Upgrade a Docker Compose install](upgrade.md)
- [What the install runs, and its licenses](third-party-services.md)
- [Sample data](sample-data.md)

**Sign-in**

- [Google, Microsoft Entra and Okta](sign-in-providers.md)
- [SAML 2.0](sign-in-saml.md)
- [LDAP and Active Directory](sign-in-ldap.md)
- [SCIM 2.0](scim.md)
- [Sign-in groups and roles](group-role-mappings.md)

**Features**

- [The library](library.md) and [due dates](course-due-dates.md)
- [The question bank](question-bank.md)
- [Online meetings](online-meetings.md) for classroom sessions
- [Renewing a certificate](certificate-renewal.md)
- [The wiki of a course](course-wiki.md)
- [Assign courses from a spreadsheet](assign-from-a-spreadsheet.md)
- [Update courses from another system](courses-from-another-system.md)
- [Write a book with chapters](books.md)
- [Community](community.md)
- [Messages between people](messages.md)
- [A course as a file](course-file.md)
- [Analytics](analytics.md) and the [audit log](audit-log.md)
- [Looks for the learner's pages](learner-themes.md)
- [Languages](languages.md)
- [Connectors](connectors.md) and [ready-made apps](ready-made-apps.md)
- [AI provider](ai-provider.md)
- [Add-ons](add-ons.md), outside tools that an admin adds from one file
- [Webhooks](webhooks.md), to tell another system what happens here
- [Connect Claude](connect-claude.md) and [connect ChatGPT](connect-chatgpt.md)

**Build with it**

- [Run it from the source code](development.md)
- [How it's built](architecture.md)
- [The API document](api-document.md)
- [Browser tests](../e2e/README.md)
- [Make a release](releasing.md)
- [How to contribute](../CONTRIBUTING.md)

**How parts are designed**

- [Opening a coach or roleplay](architecture/context-launch.md), and [what it learns about the
  learner](architecture/context-packet.md)
- [The learner profile](architecture/learner-profile.md)
- [LTI 1.3](architecture/lti.md)
- [Claude and ChatGPT (MCP)](architecture/mcp-server.md)
- [Accounts for invited people](architecture/invite-sign-in-accounts.md)
- [Learning paths, in the API only](learning-paths.md)
- Decisions: [one repository](adr/0001-repo-layout.md), [one organization per SCIM
  token](adr/0002-scim-tokens.md)

Something missing or wrong in a guide?
[Tell us](https://github.com/creatium-ai/creatium-lms/issues/new/choose).
