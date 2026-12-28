# MCP server (8.1–8.5)

Learners can use their LMS from AI assistants such as Claude and ChatGPT. The API serves the
[Model Context Protocol](https://modelcontextprotocol.io) at `POST /mcp`, so an assistant can
ask who the learner is, read their profile, and check their enrolled courses and progress.
People who make courses can also have it read the courses of their company, drafts too. Once an
admin turns that on, people who can view others, such as admins, managers and auditors, can have it
find people, groups and teams, and read how their learning goes.

The tools are not written separately. They are the API's own routes, flagged with one line.
Each tool call runs through the same route steps as the HTTP request, so a tool can't skip
sign-in or an access rule.

## Request flow

```
 Assistant (Claude, ChatGPT)
        │  POST /mcp   Authorization: Bearer <access token>
        ▼
 /mcp: sign-in, assistant verifier and learner lookup    no token → 401 + WWW-Authenticate: Bearer
        │                                          stranger, deactivated → 403
        ▼
 body: the API's JSON parser, 1 MB                 too large → 413, bad JSON → 400
        │
        ▼
 McpServer (SDK; stateless, one per request)
        │
        ├─ tools/list → flagged routes the caller's access allows, less the groups that are off
        │
        └─ tools/call → the route's own steps, run as the caller:
                 verified learner → access rule → params/query/body (zod) → handler → response shape
                        │
                        ├─ ok    → the response JSON as text content
                        └─ error → tool error: { error: { code, message, details?, requestId } }
```

Code: `apps/api/src/mcp/` (endpoint, server, tool list, tool call, the switch) and the `mcp`
flag in `apps/api/src/http/route.ts` and `http/mcp-flag.ts`.

- **Transport:** Streamable HTTP, stateless, with JSON answers. There is no session store, so
  any API instance can answer any request. `GET` and `DELETE /mcp` answer 405 after sign-in,
  since a stateless server has no stream to open or session to end.
- **Origin:** checked first, before sign-in, against `MCP_ALLOWED_ORIGINS` (see the switch
  below), as the MCP spec requires against DNS rebinding. A request whose `Origin` is not on
  the list gets 403 with a JSON-RPC error. A request with no `Origin` passes: assistants'
  connectors call from their servers, and browsers always send one on a cross-site POST. The
  check is ours (`apps/api/src/mcp/origin.ts`), not the SDK's `enableDnsRebindingProtection`,
  which is deprecated and skips an empty list.
- **Body:** read after sign-in by the same reader as the routes: 1 MB and 50,000 values at
  most, JSON only.
  A JSON array (a JSON-RPC batch) gets 400 with `-32600` Invalid Request before the SDK sees
  it: the current MCP spec dropped batching, and one POST must not fan out into many calls.
- **Server:** the SDK's `McpServer`. Each request registers only the tools its caller may call,
  each with its route's `params`, `query` and `body` zod schemas as one input schema.
- **Tool calls:** a call's arguments fill the route's path params (by name) and its query (the
  rest), or its body when the tool writes. The SDK checks them with the route's schemas, then the route checks them again as it
  checks any request.
- **Errors:** a refusal or failure from the route comes back as an MCP tool error carrying the
  API's error code and the request id. It never carries a stack trace or SQL. An unknown tool,
  or one the caller may not call, is a tool error saying it was not found. Arguments the schemas
  refuse get the SDK's own tool error.
- **Logs** (`apps/api/src/mcp/events.ts`): ids, codes, counts and the reason for a failure,
  never arguments, results, names, emails or tokens. A reason is what the API logs for any
  failed request: it leaves out SQL and values, and names a person by subject only. A fault of
  ours (5xx) is logged as an error, with where it happened. One line each:
  - `mcp tool call`: tool name, caller id, request id, status, and the error code and reason
    on failure;
  - `mcp tools listed`: caller id, request id and the number of tools offered;
  - `mcp sign-in refused`: the request id, the error code and the reason, such as a token
    with no email or sign-in keys that could not be fetched;
  - `mcp origin refused`: the request id and the origin's host, never a path or query;
  - `mcp batch refused`: caller id and request id;
  - at start-up, `mcp endpoint on at /mcp` or `mcp endpoint off`.

  The usual request line for `POST /mcp` is written too.

## Connector setup

Choose [Claude (8.3)](../connect-claude.md) or [ChatGPT (8.4)](../connect-chatgpt.md).
These guides require a release with assistant OAuth and `scripts/register-mcp-client.mjs`.
The install administrator registers each client once. Every learner grants access individually.
[Install the LMS](../deploy.md#ai-assistants-mcp) has the same steps in short.

1. Confirm that the assistant provider may receive the learner data listed below. Keep
   `MCP_ENABLED=false` on air-gapped installations or where external sharing is forbidden.
2. Set `OIDC_ISSUER` to the public realm issuer, such as `https://id.example.org/realms/lms`.
   Set `MCP_RESOURCE_URL=https://learn.example.org/mcp` with the installation's own HTTPS host.
   This exact URL is the token audience and the address to enter in either assistant.
3. Route `/mcp` and `/.well-known/oauth-protected-resource/mcp` to the API at that host.
   Preserve the request path, Authorization header and response WWW-Authenticate header.
   The provider must reach the API, issuer discovery and token endpoint. The learner's
   browser must reach the sign-in page. Keep administrative endpoints private.
4. For the guide's registration command, use a trusted admin environment at the repository
   root with the same issuer and resource settings. Supply a short-lived realm administration
   token as `KEYCLOAK_ADMIN_TOKEN` via a secret manager. Clear it after registration.
   Never give it to learners, the assistant or the running API.
5. Enable `MCP_ENABLED=true` on the API and apply the configuration. As a signed-in web user,
   check that `GET /me/mcp-connection` returns the expected `url` and `enabled: true`.
   Without a token, `POST /mcp` should return 401 with a discovery challenge. Fetch the
   metadata URL and verify that `resource` matches the public MCP URL and
   `authorization_servers` includes the issuer. Stop on a mismatch.
6. An admin opens **Settings → Connections → Claude and ChatGPT** in the LMS. **Assistants**, **ChatGPT** and
   **Claude** start on. Switch off what the organisation does not allow.

## Tools

`apps/api/src/mcp/catalog.ts` is the list for people: each tool's group, a short label and whether it
reads or changes. The groups are `learning`, `courses`, `people` and `progress`. A group shows once it
has a tool. An organisation can turn each one off: see [Organization access](#organization-access).

| Tool                      | Route                       | What the assistant gets                                               |
| ------------------------- | --------------------------- | --------------------------------------------------------------------- |
| `get_current_user`        | `GET /me`                   | The learner's name, email, organisation, roles, permissions           |
| `get_my_learning_profile` | `GET /me/profile`           | Job role, teams, level and target per skill, and weaknesses           |
| `list_my_courses`         | `GET /me/courses`           | Enrolled courses, availability, status and a cursor for the next page |
| `get_course`              | `GET /me/courses/:courseId` | One course, its completion rule and attempt, without a launch URL     |
| `get_my_progress`         | `GET /me/progress`          | Counts by status or a single course with `?courseId=<uuid>`           |

Three more are only for people with `courses.manage`. For anybody else they aren't in the list,
and a call by name is "not found".

| Tool                    | Route                                | What the assistant gets                                                         |
| ----------------------- | ------------------------------------ | ------------------------------------------------------------------------------- |
| `list_courses_i_manage` | `GET /courses`                       | ID, title, published or not, and a link to open it; the search of the API list  |
| `get_course_content`    | `GET /courses/:courseId/content`     | Details, modules and lessons in order, and the revision of the course and pages |
| `get_lesson_page`       | `GET /lesson-pages/:pageId/markdown` | One written page as Markdown, with its revision                                 |

Six more read people, groups and teams. They are the group `people`, which is off until an admin turns
it on. Then admins, managers of the whole company and auditors have all six. The manager of a team has
the four that know about teams, and sees only their own teams and the people in them.

| Tool                 | Route                        | Who             | What the assistant gets                                                 |
| -------------------- | ---------------------------- | --------------- | ----------------------------------------------------------------------- |
| `find_people`        | `GET /people`                | Over a team too | ID, name, email, status, roles, and teams; the search and filters       |
| `get_person`         | `GET /people/:id`            | Over a team too | ID, name, email, status, and roles over the whole company               |
| `list_groups`        | `GET /groups`                | Whole company   | ID, name and how many people                                            |
| `list_group_members` | `GET /groups/:id/members`    | Whole company   | ID, name, email and status of each person                               |
| `list_teams`         | `GET /org-units`             | Over a team too | ID, name, division or team, the teams above it, and how many are inside |
| `list_team_members`  | `GET /org-units/:id/members` | Over a team too | ID, name, email and status of each person, and the IDs of their teams   |

Five more read how learning goes, for the same people: admins, managers of the whole company and
auditors, and the manager of a team for that team and those below it.

| Tool                   | Route                                      | What the assistant gets                                                                         |
| ---------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `get_progress_summary` | `GET /progress/summary`                    | Active learners, courses given and completed over 7, 30 or 90 days, each day, the period before |
| `list_course_progress` | `GET /progress/courses`                    | ID, title, published or not, how many have it and completed it                                  |
| `list_course_learners` | `GET /progress/courses/:courseId/learners` | ID, name (or email without one), status, dates, progress, time spent and scores of each person  |
| `get_person_progress`  | `GET /progress/people/:id/courses`         | The same facts for each course of one person                                                    |
| `list_team_progress`   | `GET /progress/units`                      | ID, name, the teams above it, courses given and completed                                       |

The rest change something. They are in the group `courses`, can be called only
when [all four sides agree](#letting-assistants-write), and work only on a course that is not published:

| Tool                    | Route under `/courses`                    | What it does                                                             |
| ----------------------- | ----------------------------------------- | ------------------------------------------------------------------------ |
| `create_draft_course`   | `POST /drafts`                            | Adds an empty, unpublished course: a title, a description and objectives |
| `update_course_details` | `POST /:courseId/draft/details`           | Changes the title, description, objectives or category                   |
| `add_module`            | `POST /:courseId/draft/modules`           | Adds an empty module                                                     |
| `rename_or_move_module` | `POST /:courseId/draft/modules/:moduleId` | Gives a module another title or place; its lessons stay in it            |
| `add_page_lesson`       | `POST /:courseId/draft/page-lessons`      | Adds a lesson with a page, written in Markdown                           |
| `update_page_lesson`    | `POST /:courseId/draft/pages/:pageId`     | Writes a page, or one part of a long one, anew                           |
| `add_link_lesson`       | `POST /:courseId/draft/link-lessons`      | Adds a lesson that opens a web page, and can say what people do there    |
| `rename_or_move_lesson` | `POST /:courseId/draft/lessons/:lessonId` | Gives a lesson another title or place                                    |

`mcp/catalog.ts` has a group, a name for people and "reads" or "changes" for each tool. A test fails
for a tool that is not in it.

**Breaking change.** Refresh `tools/list` and update saved calls from `whoami` to
`get_current_user` and from `my_profile` to `get_my_learning_profile`. The old names have
no aliases. The HTTP routes and response formats are unchanged.

### Reading a learner's courses

For “How far am I through onboarding?”, call `list_my_courses` first. Pass its `nextCursor` as
`cursor` until the course is found or the cursor is null. The default page size is 25 and
`limit` accepts 1–100. Use `course.id` for `get_course` or for a single-course progress read.
The caller's token determines the learner and organisation. Neither can be supplied as a tool argument.

`get_my_progress()` counts all visible enrolments in one query, including completed
courses that were later unpublished. Removed enrolments are excluded. The counts are
`total`, `notStarted`, `inProgress` and `completed`. Retries count once. With `courseId`,
the same API returns `courseId`, `state`, `completedAt` and `attempt`, and `itemCounts` for a
course made of modules. A course stays completed when lessons are added later: `completed` is then
lower than `total`. It is also lower when an admin marked the course as completed by hand. The
answer then has `completedByHand: true` and the day as `completedDay`, without the name or the reason. An unstarted course has a
null attempt. An attempt includes progress from 0 to 1 and time spent in seconds. Use the course state for completion because a video can meet its
completion threshold below 100%. These reads neither launch a course nor change its progress.

### Reading the courses of a company

- **Which courses:** those the course pages show the same person: every course of their own company,
  drafts of other authors too. The company comes from the token, never from an argument.
- **Revisions:** `revision` is the one that saving the modules needs, and `pageRevision` (or the
  `revision` of `get_lesson_page`) the one that saving a page needs. `detailsRevision` stands for
  the title, description, objectives and category, and changes only when one of them does. `canChange` is false while
  the modules can't be saved.
- **Links stay links:** a coach, a role-play and an outside tool are answered by their address. An
  uploaded video or package only by its kind. `activity` says what people do at a link that is more
  than a web page to read.
- **Length:** an answer holds up to 100,000 characters. A longer page comes in parts of whole
  blocks: `nextBlock` is where the next one starts, and it goes back as `from`. Each part carries
  the `revision`, so an assistant that sees another one starts again. A course that is too long
  keeps every lesson and leaves out their descriptions and addresses, and `leftOut` says so.
- **What authors wrote is data.** It comes as the content of a field, and each tool's description
  tells the assistant not to take it as instructions.
- **Logs:** `course content read` and `lesson page read as markdown`, with ids, revisions and counts.

### Reading people, groups and teams

- **Who sees whom:** the route's own rule decides, as on the People and Teams pages. A person or a
  team outside a manager's teams is "not found", the same as one that doesn't exist or belongs to
  another company. The groups of a company are not made of teams, so only somebody who may see
  everyone has them.
- **What is left out:** how someone is doing in their courses, invites, dates, and what a sync or
  a sign-in server knows about a person. Progress has tools of its own.
- **Emails** are in the answers, as they are on the same pages.
- **Pages:** `limit` takes up to 100, and `nextCursor` goes back as `cursor`.
- **Names are data.** Each description tells the assistant not to take them as instructions.
- **Logs:** the line `mcp tool call`, with the tool and the caller. Never who was found, or the
  words of a search.

### Reading progress

- **Who sees whom:** as on the Analytics pages. The figures of a manager of teams count only
  the people of those teams, and a course that none of them has isn't listed. A manager of the whole
  company sees everyone. A person, team or course outside that is
  "not found".
- **What is left out:** the picture of a course, the ids of enrolments and attempts, and whether
  somebody was given a course by hand. An email comes only for a person without a name, as on the page.
- **Who can't open it:** `overdue` counts somebody whose access has ended too, as the page does.
  `endsAt` is when it ended or ends. The `status` in `list_course_learners` marks somebody
  deactivated, who is never overdue and whom the counts of `list_course_progress` leave out.
- **Only some people:** ask `list_course_learners` with `status` as `finished`, `not_finished` or
  `late`, as in the filter of the page, and with a team (`unitId`) or a group (`groupId`).
- **Scores** name the lesson they belong to.
- **Length:** an answer holds up to 100,000 characters here too. Only scores make one longer, so a
  page that would be keeps every person or course, leaves out the scores, and `leftOut` says so. The
  same `cursor` with a smaller `limit` has them: one course of 200 scored lessons still fits.
- **Pages and logs** are as above.

### A page as Markdown

`apps/api/src/lesson-pages/markdown/` writes it, and `__tests__/forms.ts` there is the one list of
every form. Blocks are an empty line apart. A sign in the text that means something in Markdown has
a backslash before it, so a sign without one is always ours. There is never HTML in it.

| On the page                    | In Markdown                                                     |
| ------------------------------ | --------------------------------------------------------------- |
| Heading 2 and 3                | `##` and `###`                                                  |
| Bold, italic, underline        | `**bold**`, `*italic*`, `++underline++`                         |
| Link                           | `[words](https://…)`                                            |
| Hard break                     | A backslash at the end of the line, also in a heading           |
| List, numbered list, quote     | `-`, `1.`, `>`; what is in a list item is indented to its words |
| Two lists of one kind in a row | The second has the other mark, `*` or `1)`, and so on in turn   |
| Line                           | `---`                                                           |
| Picture                        | `![description](picture:<pictureId>)`                           |
| Video                          | `@[video](https://…)`                                           |
| Empty paragraph                | `[empty line]`                                                  |
| Anything else, such as a table | `[a table: not shown here, kept as it is]`, in its place        |

`GET /lesson-pages/:pageId` refuses a stored page that this version doesn't know in full.
The Markdown route doesn't: a page saved by a newer version still answers, with a note.

### Changing a draft

- **The same rules as the editor.** The changes go through the services that save the editor's work,
  so the limits, the audit log and the rules for what people have started are the same.
- **Made from what was read.** Every change sends back a revision: `detailsRevision`, `revision` or
  `pageRevision`. When it is no longer the current one, nothing is saved and the answer says to read
  again. Each answer has the new one, so a list of changes needs no read in between.
- **Drafts only.** Whether the course is published is asked while its row is held, so it can't be
  published between the look and the save.
- **The Markdown is read back** by `lesson-pages/from-markdown/`. What a page has no place for, such as
  a table or HTML, is refused line by line, with how to write it instead. Nothing is left out in silence.
- **What the assistant didn't see stays.** A long page is changed one part at a time: `from` and
  `nextBlock` have to be the ones that part was read with. A note such as
  `[a table: not shown here, kept as it is]` stands for something it can't change and has to stay.
  A person changes that in the LMS.
- **What a link is.** `activity` of `add_link_lesson` is one of the editor's: `video`, `assessment`,
  `roleplay`, `coach` or `simulation`. It only says what is at the address; nothing is made there. The
  link opens in a new tab. A person decides in the LMS whether it shows inside the course page and may
  use the microphone.
- **The link** in each answer opens the course for a person to check.
- **Logs:** `draft course changed`, with the change, the ids, the new revision and the assistant.

## Simulated assistant sign-in (8.3 and 8.4)

Run `pnpm --filter @open-lms/api test src/mcp/__tests__/assistant-oauth.test.ts`.
The official MCP client follows the LMS challenge to protected-resource metadata and a
loopback authorization server. The fixture simulates a signed-in learner granting consent
to each pre-registered client. It checks the redirect, scope and S256 proof before exchanging
a single-use code for a signed access token. The LMS verifies that token with the test issuer's
public keys over HTTP.

The suite lists and calls all five tools of a learner, denies access to courses belonging to a peer and
another organisation, and checks enrolment and attempt rows in a migrated PGlite database.
It also exercises anonymous calls, web and assistant token boundaries and the disabled
endpoint. Live sign-in, consent and callback handling in each real connector still require
manual verification.

## Adding a tool

Add `mcp` to a read route, and a line for people to `mcp/catalog.ts`. For one that writes, see
[Letting assistants write](#letting-assistants-write).

```ts
api.route({
  method: 'get',
  path: '/me/profile',
  access: 'signed-in',
  response: LearnerProfile,
  mcp: {
    name: 'get_my_learning_profile',
    description: "The signed-in learner's own learning profile…",
  },
  handler,
});
```

- Use verb-first `snake_case`. Use `get_` for one resource and `list_` for a collection.
  Make the caller's scope clear in the name when the result is personal.
- The server advertises these LMS reads as read-only, non-destructive, idempotent and
  limited to LMS data. These hints do not grant access. Keep permission checks on the route.
- Write the description for the assistant: say what the tool returns and when it helps.
- The tool's arguments are the route's `params` and `query`, which must be `z.object`s so the
  SDK can list their fields.
- An argument's pattern must also work outside JavaScript, so without `\p{…}`. An assistant that
  can't read it may refuse every tool. A test checks it.
- The tool shows only to callers the route's `access` allows, and only while its group is on.
- The line in the catalog has its group and a label that says what it does, such as `reads('courses', 'Read a written lesson')`.
  A flagged route without one fails `mcp/__tests__/catalog.test.ts`.
- The app refuses to start when a flag breaks a rule:
  - only `get` routes may carry `mcp`, and `post` routes whose flag says `writes: true`;
  - a route that writes must need a permission, not just sign-in;
  - `access` must not be `public`;
  - a path with an ID is allowed only when it is in the short list in `http/mcp-flag.ts`, with the
    access and the ID schema written there, and no other field that could shadow the ID;
  - tool names match `^[a-z][a-z0-9_]{2,63}$` and are unique;
  - with MCP on, `params`, `query` and `body` are `z.object`s.
- `apps/api/src/__tests__/app.test.ts` lists the tools, so adding one is a deliberate change there too.

Course and protocol integration tests live in `apps/api/src/mcp/__tests__/` alongside the shared MCP client.

## The switch (8.5)

`MCP_ENABLED` is off by default, and only `true` turns it on. When it's off, `/mcp` isn't
mounted, and it answers the normal 404. Nor is the MCP SDK loaded: `endpoint.ts` imports
`answer.ts`, the one module that uses it, only when it mounts `/mcp`. Set it in `.env` or in
the compose file's `api` environment. An air-gapped install leaves it off.

A missing or bad MCP setting never stops the API. With `MCP_ENABLED=true` and no usable
`MCP_RESOURCE_URL` or `OIDC_ISSUER`, for example after an upgrade from a version that did
not need them, the API starts with `/mcp` and its discovery document off. It writes one
error line that names the setting, and `/ready` shows `"mcp": false` among its checks while
staying ready (200). With good settings, or with MCP off, `/ready` does not list it.

`MCP_ALLOWED_ORIGINS` lists the browser origins `/mcp` answers, comma-separated and exact
(`scheme://host[:port]`). It is empty by default, which refuses every request that carries an
`Origin`. Add an origin only for a browser-based client the install trusts; connectors and
command-line clients send none.

## Letting assistants write

An assistant acts on what it reads, and what it reads may be written by someone else. So it only
works on things that wait for a person: it never publishes, assigns or deletes, and never changes
what learners see. A tool that writes is offered, and can be called, only when all four of these agree:

| Who decides      | How                                                             | Starts    |
| ---------------- | --------------------------------------------------------------- | --------- |
| The installation | `MCP_WRITE_ENABLED=true` on the API                             | Off       |
| The organization | The switch for drafts in **Settings → Connections → MCP**       | Off       |
| The person       | Agrees to it when they connect                                  | Not asked |
| Their role       | The route's own permission, `courses.manage` for a draft course | By role   |

A new draft touches nobody's work. A change to a draft that is there may touch a colleague's. So
the installation and the person say yes to the second one apart:

|                                     | New drafts                    | Changes to drafts that are there                                                        |
| ----------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------- |
| On the API                          | `MCP_WRITE_ENABLED=true`      | `MCP_EDIT_ENABLED=true` too. Alone it does nothing, and the API says so when it starts. |
| Scope                               | `mcp:write`                   | `mcp:edit`                                                                              |
| What the consent screen says        | "Create draft courses for me" | "Change draft courses for me, including other authors' drafts"                          |
| How a route is marked               | `writes: true`                | `writes: 'edit'`, the only kind of tool that writes and takes an id                     |
| What the organization's switch says | **Create drafts**             | **Create and change draft courses**, for both, once the server has both                 |

- The person's agreement is a scope in the assistant's token. Each of the two counts only beside
  `mcp:read`, only for its own tools, and only while the installation's switch for it is on. Neither
  needs the other. A normal web route refuses a token that has one.
- The organization's switch and the person's role are read again on every request, so turning
  either off stops tokens already given out.
- Someone who connected before a switch of the installation was turned on did not agree to what it
  allows. The list has none of those tools for them until they connect again. When their agreement is
  the only thing missing and the assistant calls one by its name all the same, the call changes nothing
  and asks them to connect again (`mcp/step-up.ts`):
  - The scopes it asks for are those they agreed to already and the one the tool needs, no others.
  - Claude gets the MCP specification's `403` with `error="insufficient_scope"` and those scopes. It
    can then ask by itself and repeat the call.
  - ChatGPT gets the same in the tool's answer, under `_meta["mcp/www_authenticate"]`, where it looks.
    Each tool names its scopes in `_meta.securitySchemes` for that.
- The audit log says which assistant a change was made through, beside the person who asked for it.
- The tools say that they are not read-only, and which of them write over something (`replaces`), so
  an assistant that asks before it acts will ask.
- One yes to `mcp:edit` covers all its tools and every draft of the company, those of colleagues too, as in the editor.

**Before turning either setting on, run the [registration command](#connector-setup) again for each
assistant.** It adds the scopes that a client registered earlier lacks and changes nothing else.
Assistants ask for every scope the API lists, and Keycloak refuses the whole sign-in
(`invalid_scope`) for one that its client lacks. So without this nobody can connect, not even to
read. The order is safe the other way round: a scope that is registered and not listed is never
asked for. That is why `MCP_EDIT_ENABLED` is a setting of its own: an installation that has
`MCP_WRITE_ENABLED` on already goes on as before after an upgrade.

## Organization access

The installation switch is the upper limit. A missing organization policy preserves the
previous behavior for an enabled installation. It permits both registered clients. When
the server is off or its configuration is invalid, no organization can enable the endpoint.

| Route                    | Caller             | Behavior                                                                                                                                                |
| ------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/mcp`         | `platform.manage`  | Returns the installation state and URL, the saved organization and client switches and version, and `groups`: each with its tools and whether it is on. |
| `PATCH /admin/mcp`       | `platform.manage`  | Accepts only `enabled`, `chatgpt`, `claude`, `write`, `groups` and the current `version`. A stale write returns 409. An unavailable server returns 403. |
| `GET /me/mcp-connection` | Signed-in web user | Returns a URL only if the server, organization and at least one provider are enabled, with the groups and tools this person is offered now.             |

Only the signed-in admin's organization is editable. The database rechecks permission
and writes the policy and audit event together. The audit event names changed fields.
Clients keep their saved preferences when the organization switch is off.
Saving the same preferences at the current version leaves the version and audit log unchanged.
During rolling upgrades, wait until every API replica enforces the policy before changing access.

**Groups of tools.** `learning` and `courses` start on. `people` and `progress` start off for every
organisation, also for one that had assistants on before there were groups: they show an assistant
other people's names and results, so an admin turns them on. `MCP_GROUPS_OFF_AT_FIRST` in
`packages/db/src/schema/mcp-settings.ts` is the one place that says so.

`PATCH /admin/mcp` takes `groups: [{ id, on }]`, with only the groups to move. One that isn't named
keeps the state it has, so a page that was opened before an update can't turn on a group it never
showed. The same group twice, or a group that has no tool on this server, is refused with 400.

A tool of a group that is off isn't listed, and a call by name is "not found", the same as for a tool
that doesn't exist. It works from the next request, with the token the assistant already has. The
pages of the LMS don't change. The audit event names the groups turned off and on, and the line
`mcp settings saved` in the log has the ids of those that are off.

Every assistant request checks the verified client and current policy, including requests
using a previously issued token. A denied request cannot link a first-time account.
Disabling access blocks new requests. It does not revoke the provider grant or remove
data already shared. Discovery remains public on an enabled installation.

## Risks of turning it on

- **What reaches the assistant:** whatever the learner's assistant asks for, its provider
  receives. Through `get_current_user` and `get_my_learning_profile` that is the learner's name, email, organisation,
  roles, job role, teams, and skill levels, targets and gaps. Course tools also share enrolments,
  course metadata, link host, attempt IDs, timestamps and progress. For people who make courses it is
  also the courses of their company: titles, descriptions, lesson addresses and whole written pages,
  published or not. Once an admin turns on the tools for people, it is also names, emails, roles,
  groups and teams of the people that admins, managers and auditors may see. Once an admin turns on
  the tools for progress, it is also how each of them does in their courses: progress, dates, time
  spent and scores. **Progress names people too, with the tools for people off:** each learner comes
  with their name, or with their email when they have no name, and with the names of the teams.
  Each group of tools has a switch of its own. Turn MCP on only where the rest may leave the
  install for the assistants people use.
- **Token isolation.** The assistant receives a bearer token for the exact MCP resource.
  A normal web token is refused here. The API rejects assistant grants on normal signed-in
  routes, even when a token also names the web audience. Existing web clients retain their
  normal issuer, access-token and audience checks.

## Assistant authorization (8.3 and 8.4)

The install administrator registers each connector with the sign-in server. The API does
not host a sign-in page, accept passwords or issue tokens.

1. Set `OIDC_ISSUER` to the realm issuer, `OIDC_AUDIENCE` to the existing web audience and
   `MCP_RESOURCE_URL` to the public HTTPS address ending in `/mcp`. HTTP is allowed for
   loopback tests only. The API never derives these addresses from forwarded headers.
   `OIDC_ISSUER` must be set explicitly: an issuer
   [discovered at start-up](../deploy.md#optional-issuer-discovery-at-startup) is not
   advertised to assistants.
2. In a trusted admin shell, supply the realm admin bearer token through
   `KEYCLOAK_ADMIN_TOKEN` only during registration. Run
   `node scripts/register-mcp-client.mjs --client <client-id> --redirect <exact-callback>`
   once for each provider. Use `lms-claude` or `lms-chatgpt`. The script creates the
   `mcp:read` scope and a public authorization-code client with S256 PKCE and consent,
   named "Claude" or "ChatGPT" on the consent screen.
   Its tokens always carry the `email` scope: the API links an invited person on their
   first sign-in by the verified email in the token, and without it a learner who connects
   an assistant before opening the LMS is told that no account matches.
   Keycloak refuses a whole sign-in when it asks for a scope the client does not have, so
   the client also gets two optional scopes: `offline_access`, which Claude adds to get a
   refresh token, and `profile`, which ChatGPT asks for with the other OpenID Connect
   scopes. Offline sessions keep the realm's limits
   ([session length](../deploy.md#session-length)).
   A different existing configuration stops registration for administrator review.
   After an upgrade that is often the text of the consent screen:
   [update the consent text](#update-the-consent-text).
   The web client must never be granted this scope.
3. Route the MCP endpoint and its discovery URL to the API. Set `MCP_ENABLED=true`.
   A request without credentials receives a 401 Bearer challenge pointing at
   `/.well-known/oauth-protected-resource/mcp`. The metadata gives the install's name
   (`LMS_NAME` with "LMS" after it, else "Your LMS", which an assistant can show for the connector), resource, issuer and scope. The assistant discovers the issuer, sends the learner to sign in
   and asks for consent. The client exchanges the authorization code using its verifier.
   Assistants look for the sign-in server's details at
   `/.well-known/oauth-authorization-server/realms/lms` on the sign-in host first. Keycloak has
   nothing there. Where the proxy sends that address to the API, the answer is Keycloak's own
   addresses with `/mcp/register` as the place to get a client ID. That endpoint creates
   nothing: it matches the callback to an assistant and returns `lms-claude` or `lms-chatgpt`,
   already registered in step 2, or refuses. Keycloak still checks the exact callback, signs
   the learner in and issues the token. Without that route, the assistant reads Keycloak's own
   document and someone types the client ID. An issuer that is not a Keycloak realm gets
   neither address.
4. The API checks the signature, issuer, token type, expiry, subject, exact single
   resource audience, registered client ID in `azp` and `mcp:read` scope. The verified
   learner goes through each tool's normal access checks. An assistant cannot select a
   different principal. Callers of the existing manual token flow must switch to an
   assistant token before upgrading an enabled deployment.

### Update the consent text

The consent screen names what an assistant can read. For people who manage courses that includes
their organization's courses, with other authors' unpublished drafts. For people who can view
others, such as admins, managers and auditors, it includes the people they may see, and how those do
in their courses. Both only count once an admin has turned them on. An `mcp:read` scope that was
registered by an earlier version says less. The script never changes a scope that exists, so do this
once, before you turn on the new version:

1. In the Keycloak console, choose the realm, then **Client scopes**, then **mcp:read**.
2. Put this in **Consent screen text**, exactly, and choose **Save**:

   ```text
   Read my LMS account, skills, courses and progress. If I manage courses, also read my organization's courses, including other authors' unpublished drafts. If I can view other people and my organization allows it, also read their names, emails, roles, groups and teams within my access. If I can view their progress and my organization allows it, also read their names or emails, progress and scores.
   ```

3. Run the registration command again for each assistant. It ends without an error when the scopes
   and the client are as they should be.

New connections show the new text. Keycloak doesn't ask people again who agreed before. To ask
everyone again, delete the clients `lms-claude` and `lms-chatgpt` under **Clients** and register
them again: that also takes back what people agreed to, so each of them has to connect again. For
one person, open **Users**, the person, then **Consents**, and choose **Revoke**.

### Roles and sign-in groups

An assistant sign-in reads the roles already stored for the person. It never syncs
[sign-in groups](../group-role-mappings.md).

- **Why:** only the web client (`lms-web`) has the groups mapper, so an assistant token never
  carries groups. The web sign-in reads a token without groups as "this person is in no
  groups" and withdraws the roles a group mapping gave them. If `/mcp` did the same, every
  assistant call would remove those roles and write an audit record, and the next web request
  would give them back with another.
- **How:** `/mcp` loads the person with `loadAssistantPrincipal`
  (`apps/api/src/auth/principal.ts`), which reads them by subject alone. The web routes keep
  `loadPrincipal`, which follows the groups in the token. Anything else that wires
  `assistantAccess` must pass the assistant loader too.
- **Not the mapper:** the groups mapper is deliberately left off the assistant clients. It
  would send the person's group names to the assistant's provider.
- **For 24 hours:** a mapped role counts for an assistant for 24 hours after the person's last web
  sign-in. An assistant can stay connected for weeks, and nothing in its token would tell the LMS
  that the person has left the group. Each mapped role keeps the time of that sign-in in
  `role_assignments.signed_in_at`, read from `auth_time` in the web token, so a renewed session
  does not count. Without `auth_time` the time stays empty, and the role doesn't count for an
  assistant. Roles given by hand or by a directory have no limit.
- **What the person sees:** the tools of that role are gone from the list, and `get_current_user`
  answers `rolesNeedSignIn: true`. After they sign in and open the LMS in a browser, the same
  connection has the role again. Someone with several LMSs has to open the first one, which is the
  one an assistant uses.
- **What follows:** a change in someone's group membership reaches their assistant after
  their next web sign-in, or after those 24 hours. Someone whose first sign-in is from an assistant
  holds no mapped roles until they use the web. Editing or deleting a mapping still withdraws its
  roles at once.
- **After an upgrade:** nobody's time is known yet, so mapped roles count for an assistant again from
  the person's next visit to the web, or their next sign-in if the last one is over 24 hours old.

The signed-in learner reads `GET /me/mcp-connection` to get
`{enabled, url, providers, writes, groups}`.
The list contains only providers allowed by the learner's organization, in the order
`claude`, `chatgpt`. Both use the same URL. When the installation or organization disables
MCP, or neither provider is allowed, `enabled` is false, `url` is null,
and `providers` and `groups` are empty.
`groups` has only the tools this person's role opens and the organization left on, and says nothing of
the switches themselves. `writes` is true only when one of those tools changes a draft that is there, so
the course page offers "Edit with Claude or ChatGPT" only then. A new draft alone does not count.
The web app does not show it to learners, so an admin passes the address on. The API still checks access on every MCP request.
With MCP off at installation, discovery and the MCP endpoint are absent and the API requires
no connector configuration.

## Out of scope

- Directory listings.
- Tools that publish, assign, change or delete. [What an assistant may add](#letting-assistants-write)
  waits for a person.
- Hiding the `address` and `phone` scopes from the realm's advertised metadata
  (`include.in.openid.provider.metadata=false`), so ChatGPT cannot ask for scopes the
  assistant clients lack. The realm file leaves both to Keycloak's built-in scopes, so the
  setting would go in through a full `clientScopes` list in that file or through the admin
  API. Either is realm-wide and also touches `lms-web`, so it needs its own change, checked on
  a real Keycloak. Until then a sign-in that asks for either scope is refused whole.
- Refresh token rotation for the assistant clients, which the MCP spec asks of public clients.
  Keycloak's switch (`revokeRefreshToken`) is realm-wide, so it would change the web client's
  sessions too and needs its own change. Offline sessions are capped by the realm meanwhile.
