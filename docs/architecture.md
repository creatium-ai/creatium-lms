# How it's built

The parts of the LMS, what each one does, and what happens when someone uses it. For the settings and
the commands, see [Install the LMS](deploy.md). To run it from the source code, see
[For developers](development.md).

- [The whole picture](#the-whole-picture)
- [The parts](#the-parts)
- [What happens when a learner opens a course](#what-happens-when-a-learner-opens-a-course)
- [How each kind of lesson plays](#how-each-kind-of-lesson-plays)
- [Who may do what](#who-may-do-what)
- [Many companies on one install](#many-companies-on-one-install)
- [What can leave the server](#what-can-leave-the-server)
- [Where the code is](#where-the-code-is)
- [Read more about one part](#read-more-about-one-part)

## The whole picture

```mermaid
flowchart TB
    browser["Browser"] --> web["Web app<br/>apps/web"]
    browser --> signin["Keycloak<br/>sign-in"]
    browser --> content["Package address<br/>SCORM and cmi5 files"]
    web --> api["API<br/>apps/api"]
    content --> api
    api --> db[("PostgreSQL")]
    api --> files[("File store, S3")]
    api --> cache[("Valkey")]
    signin --> db
    directory["Your directory, SCIM"] -.-> api
    api -.-> outside["Email, LTI tools, connectors"]
    assistant["Claude or ChatGPT"] -.-> api
```

A solid line is always there. A dotted line is optional, and off until you set it up.

## The parts

| Part           | What it does                                                                 | Made with                      |
| -------------- | ---------------------------------------------------------------------------- | ------------------------------ |
| **Web app**    | One app for the learner's pages, the admin area under `/admin` and the setup | Next.js, React, MUI            |
| **API**        | Every rule and every change. The web app keeps no data of its own            | Express, Zod                   |
| **Database**   | Courses, people, progress, settings and the audit log                        | PostgreSQL, with Drizzle       |
| **File store** | Uploaded videos, unpacked packages and pictures                              | SeaweedFS, or another S3 store |
| **Sign-in**    | Passwords, codes, company sign-in and two-step sign-in                       | Keycloak                       |
| **Cache**      | Data that is needed only for a short time                                    | Valkey                         |
| **HTTPS**      | Gets and renews the certificates. Optional: you can use your own proxy       | Caddy                          |

[What the install runs](third-party-services.md) has the versions and their licenses.

## What happens when a learner opens a course

```mermaid
sequenceDiagram
    actor L as Learner
    participant W as Web app
    participant K as Keycloak
    participant A as API
    participant D as Database
    L->>W: Opens the web address
    W->>K: Not signed in yet
    K-->>W: Signed in, with a token
    W->>A: Which courses does this person have?
    A->>A: Checks the token
    A->>D: Reads only this person's courses
    D-->>A: Courses and progress
    A-->>W: The courses
    W-->>L: Home
    L->>W: Finishes a lesson
    W->>A: This lesson is done
    A->>D: Saves the progress
```

The web app and the API agree on the shape of every answer in `packages/contracts`. A field that is
missing there fails the type check, so the two can't drift apart.

## How each kind of lesson plays

| Lesson            | Where it plays                                      | Who says it's done                    |
| ----------------- | --------------------------------------------------- | ------------------------------------- |
| **Page**          | In the LMS                                          | The learner                           |
| **Video file**    | In the LMS's own player                             | The share that was watched            |
| **Link or embed** | In a frame on the page, or in a new tab             | The learner, or opening it            |
| **SCORM**         | In a frame, from the package address                | The package, through the SCORM API    |
| **cmi5**          | In a window or a frame, with its own launch address | The package, with xAPI statements     |
| **LTI 1.3 tool**  | At the tool                                         | The tool, which sends the result back |

**Why packages have an address of their own.** A package is a web page with scripts that somebody else
wrote. If it came from the same address as the LMS, those scripts could act as the signed-in person. On
a separate address the browser keeps the two apart. [SCORM and cmi5 courses](deploy.md#scorm-and-cmi5-courses)
says how to set it up.

## Who may do what

A role gives permissions, and each API route asks for one. The admin pages hide what a person can't do,
but the API is what decides.

| Role        | Permissions                                                              |
| ----------- | ------------------------------------------------------------------------ |
| **Learner** | None. Everyone can take the courses they have                            |
| **Creator** | Make and change courses                                                  |
| **Manager** | Read people and progress, for the whole organization or for chosen teams |
| **Admin**   | All of them                                                              |

A role can be given by hand, by the directory, or by a [sign-in group](group-role-mappings.md). A manager
of a team sees that team and the ones below it. To everything else the API answers "not found".

Every change to people, roles, courses and settings leaves a record in the [audit log](audit-log.md).

## Many companies on one install

One install can serve one company or many. Every company has its own people, courses, files and brand,
and its own address, such as `/acme`. Every read and every write is limited to the company of the person
who asks.

The same email address can belong to several companies. It signs in once and then picks one. See
[Company addresses](deploy.md#company-addresses).

## What can leave the server

Nothing, until you turn it on.

| What                      | Sends                                                                                                                                                            | Turned on by                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| **Email**                 | Invites, codes, password resets and sign-in notices                                                                                                              | [Your mail settings](deploy.md#email-invites)        |
| **LTI tools**             | An id. Name, email or role only when an admin allows it. The names of everyone in a course, and their emails with a second choice, when an admin allows that too | [LTI](architecture/lti.md)                           |
| **Coaches and roleplays** | Only what the admin allows and the learner agreed to                                                                                                             | [The context packet](architecture/context-packet.md) |
| **Connectors**            | A request to the service a learner connected. They only read                                                                                                     | [Connectors](connectors.md)                          |
| **Claude or ChatGPT**     | A learner's own profile, courses and progress                                                                                                                    | [Assistants](architecture/mcp-server.md)             |
| **Online meetings**       | The lesson title, and the name of each person who joins                                                                                                          | [Online meetings](online-meetings.md)                |
| **Webhooks**              | Ids, the course title and a time, never a name or an email                                                                                                       | [An admin who adds one](webhooks.md)                 |
| **Links and embeds**      | The browser opens the page you linked                                                                                                                            | Adding one to a course                               |

`CONTEXT_INSTALL_MODE` is the main switch for learner data. While it is empty or `internal-only`, no
learner data goes to a coach or a tool. It does not change what webhooks send.

## Where the code is

| Path                  | What it contains                                                                   |
| --------------------- | ---------------------------------------------------------------------------------- |
| `apps/web`            | The learner's pages, the admin area, sign-in and the website                       |
| `apps/api`            | The routes, and a folder for each larger part, such as `scorm`, `lti` and `videos` |
| `packages/contracts`  | The shape of every request and answer                                              |
| `packages/db`         | The schema, its migrations and every query                                         |
| `packages/standards`  | SCORM, xAPI, cmi5 and LTI, without any network or file access                      |
| `packages/connectors` | One file for each service learners can connect                                     |
| `packages/maker-ui`   | Components, colors and icons                                                       |
| `packages/logger`     | Logs, with private values taken out                                                |
| `deploy`              | Compose, Helm, Docker and the one-click installs                                   |

Three rules keep it easy to change:

- **Rules are apart from the web and the database.** `packages/standards` and the context packet are
  plain functions, so their tests need no server.
- **A shipped migration never changes.** A new version adds a new one, and the API runs them when it
  starts.
- **Anything new is off until it's set up.** An update never sends data somewhere new by itself.

The removed-lesson index is built concurrently by the deployment migration runner on a dedicated
database session. If the build is interrupted, the next run retries an invalid index with the
expected definition. A conflicting object stops the migration for operator review.

## Read more about one part

- [Opening a coach or roleplay](architecture/context-launch.md)
- [What a coach may learn about a learner](architecture/context-packet.md)
- [The learner profile](architecture/learner-profile.md)
- [LTI 1.3](architecture/lti.md)
- [Claude and ChatGPT](architecture/mcp-server.md)
- [Accounts for invited people](architecture/invite-sign-in-accounts.md)
- [Looks for the learner's pages](learner-themes.md)
- Decisions: [one repository](adr/0001-repo-layout.md), [SCIM tokens](adr/0002-scim-tokens.md)
