# LTI 1.3 launch (5.4)

The LMS is an LTI 1.3 **platform**: a course, or a lesson in one, can launch an outside tool (an
AI coach, a roleplay, any LTI 1.3 tool), and the tool sends scores back through Assignment and Grade
Services (AGS) 2.0. Nothing here is specific to one kind of tool.

The protocol checks are pure functions in `packages/standards/src/lti`. The tables and queries
are in `packages/db/src/lti`. The endpoints are in `apps/api/src/lti`, served beside the JSON API
at `/lti` (like SCIM), because LTI has its own wire formats.

## Setting it up

| Setting                           | What it does                                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------- |
| `LMS_PUBLIC_URL`                  | The issuer tools know the LMS by, and the base of every LTI URL: https, unless it is localhost |
| `LTI_KEY_ENCRYPTION_KEY`          | 32 bytes, base64: encrypts the platform's private keys                                         |
| `LTI_KEY_ENCRYPTION_KEY_PREVIOUS` | Opens keys sealed under the key before                                                         |
| `LTI_FRAME_ANCESTORS`             | Web app origins that may start and frame a launch; empty is `LMS_PUBLIC_URL`'s                 |
| `LTI_ADDON_HOSTS`                 | Hosts of the [add-ons](../add-ons.md) an admin may install; empty is none                      |
| `LTI_ALLOW_HTTP_TOOLS`            | `true` allows http tool addresses, for development only                                        |

Until the first two are set, `/lti/*`, the admin LTI routes and the launch of an LTI course
answer 503 `lti_unavailable`, and the API logs why at start. So does a save that would add a tool to
a course, a lesson or the library, or change one: `details` names it. What opens a tool already stays,
and `GET /lti-tools` still names the tools, with `isOff`.

An admin (`platform.manage`) registers a tool in Settings > Connections > Outside tools, or at
`POST /admin/lti/tools` with its login initiation URL, redirect URIs (matched exactly), target
link URI, a key set URL or a pasted public key, custom parameters, and which of name, email and
roles the tool may receive. Custom parameters are the same for every learner and are sent as
they are written: no variable such as `$Person.name.full` is filled in, which LTI 1.3 allows a
platform. The answer carries what to enter at the tool: issuer, client id, deployment id, and
the authentication, token and key set URLs. Registering, changing and removing a tool, and
rotating the platform key, are recorded with the audit helper. A tool that a course, a lesson or
an item offered in the library still opens cannot be removed. A tool's
[webhooks](../webhooks.md) go with it. A change of the tool's key drops the access tokens it was given.

**Add-ons.** With `LTI_ADDON_HOSTS` set, a tool can also come as one file ([guide](../add-ons.md)).
`POST /admin/lti/addons/read` says what is in the file and keeps nothing. `POST /admin/lti/addons` reads it
again, takes only what the file asks for and the admin allows, and adds the tool and its webhook together.
All addresses in the file must be on listed hosts, and cannot be changed by hand afterwards.
`PUT /admin/lti/addons` takes another file of an add-on that is there, by its domain. `read` answers what it would
change and `seen`, which stands for the add-on as it was compared; the update is refused (409) once that is another one.
`PUT /admin/lti/addons/:toolId/paused` stops one or lets it go on. Whether it is stopped, by an admin or
because a host left the list, is asked at each launch, sign-in, token, service call, choice and webhook
message (`addonStop` in `packages/db/src/addons/stopped.ts`). `GET /lesson-addons` gives a course author the
kinds of lesson they bring: name, maker and icon. Such a lesson is stored as any other lesson in an outside tool.

`POST /admin/lti/tools/:id/test` calls a saved tool's login address and key set and says whether
they answer and whether a key there is usable. It says no more than that, for ten calls a minute:
a reason would tell what else is on the network. Only a learner's launch proves the rest.

**Which addresses the API calls.** The key set and the test go through one fetch
(`apps/api/src/lti/tool-fetch.ts`). It never follows a redirect, and it never calls this server
itself (unless `LTI_ALLOW_HTTP_TOOLS` is on), a link-local address or a cloud's metadata address;
the check is on the address of the connection, so a name cannot change its answer in between.
Private networks (10.x, 172.16.x, 192.168.x) are allowed, because a tool may well run inside the
company. An admin who may add tools can therefore learn whether an https address there answers.

A course author (`courses.manage`) picks a tool from `GET /lti-tools` and sets the course's
content to `{ "kind": "lti", "toolId": "…", "url": "…" }`; the URL is optional and is
filled in with the tool's target link when the course is saved. Such a course is completed by the
tool (`tool_reports`). `hasResults` in that list says whether a tool ever sent this organisation a score
with the activity completed, also when newer work on the same lesson has replaced that score: the
attempt keeps when it was completed. Where a second tool sent something for that attempt, this proves
nothing for either. No part of LTI says so beforehand, and where lessons open in order, the next one
waits for that score: the web app tells the author of a course in order.

**A tool as a lesson.** A lesson of a course made of modules takes the same content, in
`PUT /courses/:courseId/modules`, and so does an item of the library, which is copied into a
course with its tool. The tool has to be registered by the same organisation and not removed; the
save holds it, so a removal waits. The address it will open has to be https, unless
`LTI_ALLOW_HTTP_TOOLS` says otherwise: that is looked at where the address is final, the same for a
lesson that is sent, one that is copied from the library, and one that takes the address of its
tool. A lesson that keeps what it opens is not looked at in a save, but its launch does so again
and opens nothing over http. The same is so for a course that is a tool as a
whole, which stays one: it is not divided into modules.

**The signed launch** goes to one of the redirect addresses of the tool. That address is looked at
again before anything is signed or sent, for a lesson and for a whole course: one that was saved
while http was allowed gets nothing, neither the launch nor an error, once it is not.

| Table            | For a tool as a lesson                                                          |
| ---------------- | ------------------------------------------------------------------------------- |
| `course_items`   | `lti_tool_id`, set exactly when the kind is `lti`; the address is `content_url` |
| `library_items`  | the same                                                                        |
| `lti_launches`   | `item_id`, the lesson that was opened; empty for a whole course                 |
| `lti_line_items` | `item_id` in place of `course_id`: a score column is of one or the other        |

A lesson's score column names no course. During an update an API from before runs beside the new
one, and it reads and writes score columns by tool and course: so it never takes a lesson's for
the course's own.

## Choosing content (Deep Linking 2.0)

An administrator can set the optional **Content picker address** (`deepLinkUrl`) on a tool.
Use its Deep Linking target, which can be the ordinary launch address. Clear it to turn picking
off. The same address rules and registration audit apply. Existing registrations stay off.
Only a tool with `canChoose` in the author list offers **Choose content**. A pasted address
still works. Picking fills in the form. Nothing in the course or library changes until Save.

```
 Author's browser                 LMS API                            Tool
 POST /lti-tools/:toolId/choices → check courses.manage, registration
                     ← startUrl, launchId, startKey (no-store)
 popup POST /lti/start          → spend key and bind browser
                     ← 303 to registered login ──────────────────→ login
 GET|POST /lti/auth             ← same OIDC request as a learner launch
                                  spend cookie and check author
                     ← form_post LtiDeepLinkingRequest ───────────→ picker
 POST /lti/return/:id           ← signed JWT with data and one choice
                                  verify, recheck, spend once
                     ← static close page
 GET /lti-choices/:choiceId     → check author and organisation
                     ← status and, on success, title and address
 normal save with choiceId      → copy the verified parameters
```

| Table                                      | Purpose                                                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `lti_tools`                                | Optional `deep_link_url`                                                                                  |
| `lti_choices`                              | Session with start and browser hashes, random data, author, organisation, tool, response nonce and result |
| `courses`, `course_items`, `library_items` | `lti_params` holds the tool, exact address, whether the tool gave none, and selected custom parameters    |

The picker sends the same pairwise subject and follows the same sharing policy as a lesson,
including `CONTEXT_INSTALL_MODE`. The role, when shared, is Instructor. There is no enrolment,
attempt, resource link or grade service in the request. The settings accept one
`ltiResourceLink` opening in a window. An omitted URL uses the registered target link.
A title, falling back to text, becomes one line of at most 200 characters. Tool HTML and error
messages are never displayed. An empty return and a signed tool error have separate statuses.

The start key and browser sign-in expire five minutes after the author starts. Authentication
gives the author 60 minutes to choose. A successful selection gives the author 24 hours from
its return to read and save it. These windows do not extend the signed response's lifetime.

The popup has no opener. The author polls through the signed-in API. A provider's opener
policy can make an open window look closed. Polling continues until a result, cancellation,
expiry or four consecutive failed reads. A cross-site form POST
cannot rely on the LMS sign-in cookie and the browser cookie was spent at authentication.
The return URL names the session. Its tool supplies the verification keys. The signed response
must name that client as issuer and this platform alone as audience, with a matching authorized
party if present. The assertion algorithm list, five-minute lifetime and minute of clock skew
apply. The message, version, deployment, and random data must match. A unique nonce per tool
and a conditional update prevent replay. The transaction checks the active author, permission
and unchanged registration again. Starting another choice prunes this company's sessions
more than a day past expiry. Neither moves nor personal downloads carry these temporary rows.

Only the initiating author may read and use the choice while it is live. Save checks the tool
and address too. After expiry or cleanup a retry must match the choice ID, tool and address
stored on the same course, library item or lesson. Two resources can share an address, so
a different expired choice requires a fresh selection. The browser cannot supply parameters.
Up to 50 string values of 1,024
characters with names up to 64 characters override registration defaults for this resource.
A new pick replaces them, even at the same address. Title edits keep them. Changing the tool
or address drops them. Launch also checks the stored binding in case an older API edited the row.
Copies from courses and the library and a company move preserve them. The learner, assistant
and MCP course descriptions have no parameters. A course file carries a choice sealed with the
install's LTI encryption key and bound to its organisation. Import restores it only where the
current or previous key opens it, the registration is live and the address is allowed. Otherwise
it appears among the omitted tools as a manually entered tool does.

## Launch

```
 Learner's browser             LMS API                                Tool
 POST /me/courses/:id/launch ─▶ course launch rules (enrolled, active,
                                published), attempt started or resumed,
                                lti_launches row with the start key's hash
   (a lesson: POST /me/courses/:id/items/:itemId/launch, the same from here on)
          ◀─ { lti: { startUrl, launchId, startKey } }   (no-store)
 POST /lti/start (form:
   launch=launchId,
   key=startKey) ────────────▶ start key spent once, browser cookie set
          ◀─ 303 to the tool's login URL: iss, login_hint, target_link_uri,
             lti_message_hint (the launch id), client_id, lti_deployment_id
 ───────────────────────────────────────────────────────────────────▶ login
 GET|POST /lti/auth ◀───────────────────────────────────────────────── auth request
                                client id, then exact redirect URI, then
                                scope, response type and mode, prompt,
                                login_hint, nonce, state; the cookie names
                                the browser; launch spent once while the
                                person is active, enrolled, the course
                                published, it or the lesson still on this tool
          ◀─ page that posts id_token (RS256, 5 minutes) and state ─────▶ redirect URI
```

- **In a new tab.** The course page posts the form above to a new tab, never to a frame: browsers
  that block third-party cookies keep a framed tool from its session. The web app's pages tell
  other sites nothing about where a visitor comes from, and a browser then posts `Origin: null`.
  So while that page has the tool open, its referrer policy is `strict-origin`: `/lti/start` sees
  the web app's origin, never the page. The id_token says the same: `document_target` is `window`,
  one of the three values LTI 1.3 Core 5.4.4 allows (`frame`, `iframe` or `window`).
- **One use, short life.** A launch lives 5 minutes. Its start key and the tool's sign-in are
  each spent by one `UPDATE … WHERE … IS NULL`, so a replay or a second tab finds nothing.
- **Address.** The target link sent at the start is kept with the launch and is the one the
  id_token names, even if the course gets another in between. The id_token goes only to a
  redirect URI the tool still has when the launch is spent.
- **Nonce.** The tool's nonce is echoed once, in the id_token; the tool checks it. The id_token
  has its own `jti`. The LMS keeps no nonce list: a launch cannot be spent twice.
- **Tied to the browser.** `/lti/start` sets an `HttpOnly; Secure; SameSite=None; Partitioned`
  cookie of its own for each launch, so two tabs do not undo each other; `/lti/auth` needs it, so
  a sign-in request carried to another browser launches nothing. `/lti/start` takes POST only, so
  a link or prefetch cannot start a launch, and only from the LMS's own address or an origin in
  `LTI_FRAME_ANCESTORS`, so another site cannot sign its visitor in as somebody else.
- **The page.** The auto-post page allows only its own script, by hash, sets
  `frame-ancestors` from `LTI_FRAME_ANCESTORS`, and is sent `no-store` and `no-referrer`.
- **When it cannot go on.** The learner's browser always gets a plain page that says what to do,
  also when the fault is the install's own (500). The reason is in the log only.

## What the tool learns about the person

By default only `sub`: a random id per tool and person (`lti_subjects`), so two tools cannot
match their learners, and the LMS's own ids never leave. Name, email and the Learner role are
sent only when the admin allowed each for that tool **and** `CONTEXT_INSTALL_MODE` is
`connected`. That is the context policy's switch (`docs/architecture/context-packet.md`): an
`internal-only` install sends nothing about people out, whatever a tool's settings say.
Resource parameters override the admin's defaults. The course is the context. The resource link is what was opened:
the lesson, or the course again when that is the tool as a whole.

## Keys

The platform's RSA key is made at first use and kept in `lti_platform_keys`, its private half
sealed with AES-256-GCM under `LTI_KEY_ENCRYPTION_KEY` (the `kid` is bound in, so a sealed key
copied to another row does not open). There is no cloud KMS: the install's secret store holds
the one setting. `/lti/jwks` serves every published key with its `kid`.

To change `LTI_KEY_ENCRYPTION_KEY`, put the value it had in `LTI_KEY_ENCRYPTION_KEY_PREVIOUS`.
Without it the key made before does not open, and every launch fails with the log line
`lti launch failed`, which names the `kid`.

`POST /admin/lti/keys/rotate` publishes a new key at once and makes it sign **10 minutes**
later, longer than the 5 minutes tools are told to cache the key set. The old key signs until
then and stays published a day more. So a launch in flight during a rotation is signed by a key
every tool can already fetch, and an id_token signed just before stays checkable. One key at a
time has no end (a unique index), and rotations take turns under an advisory lock.

## Grade services

- **Token.** `POST /lti/token`: client credentials with a JWT assertion signed by the tool's
  key (RFC 7523). `iss` = `sub` = client id, `aud` = the token URL, at most 5 minutes long.
  Each assertion's `jti` is recorded in the same transaction that issues the token, so a
  replay is refused (`invalid_client`), and so is a tool whose key was changed or which was removed
  after the assertion was checked. The opaque token lives an hour and only its hash is kept.
  Granted scopes: `lineitem.readonly` and `score`.
- **Clock skew.** 60 seconds either way, for assertions. A spent `jti` is kept past its expiry
  by more than that, so the leeway cannot reopen it.
- **Rate limit.** 30 token requests a minute per tool, counted only after the assertion is
  verified, so nobody else can spend a tool's allowance. Counted per API process.
- **Line items.** One per tool and course, or per tool and lesson, made at the first launch:
  `GET /lti/line-items/:id`, and `GET /lti/contexts/:courseId/line-items`, the course's own
  container named in the id_token, where `resource_link_id` asks for those of one lesson. A list
  has 100 or as many as `limit` says, up to 1,000, and names the next page in a `Link` header with
  `rel="next"`, which the tool uses as it is. Every
  query is held to the token's tool and organisation, and to courses and lessons that still launch
  that tool.
- **Scores.** `POST /lti/line-items/:id/scores` (`application/vnd.ims.lis.v1.score+json`).
  The newest score by its timestamp is kept, compared at microsecond precision; an older one is
  answered 204 and ignored, as AGS says. One dated more than 5 minutes ahead is refused (400): it
  would shut out every later score. `activityProgress: Completed` completes the attempt, and
  the enrolment with the first completion, as for SCORM outcomes; a score is stored as given and
  maximum. Progress only goes up: a later score cannot undo a completion, and a score for an
  already complete attempt updates the result only.
- **After a [certificate renewal](../certificate-renewal.md)** began, a score from before the person
  opened the course or lesson again is `stale`: it is of the earlier round.
- **A lesson's score** moves the attempt at that lesson, and the course is added up from its lessons
  in the same transaction, as for a video or a package. The course's own attempt is locked first,
  then the lesson's; then the lesson is looked up again, so a score that waited for a save which
  took the lesson out is answered 404.
- **Who may be scored.** A removed enrolment or a deactivated person stops new launches
  (`/lti/auth` rechecks) and later scores (403): the tool's word is not taken for someone who
  left. A `userId` the tool was never given is 400.

## What gets logged

One line per event, with ids only: never a name, an address, a score or a comment. Each also
carries the request's `reqId`.

| Message                     | Fields                                                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `lti launch refused`        | `organisationId`, `toolId`, `launchId` and reason `http_login` when a learner or picker would sign in over disallowed HTTP |
| `lti picker opened`         | `organisationId`, `userId`, `toolId`, `launchId`                                                                           |
| `lti picker returned`       | `launchId`                                                                                                                 |
| `lti picker refused`        | `launchId` when present and valid                                                                                          |
| `lti tool launched`         | `organisationId`, `userId`, `courseId`, `attemptId`, `toolId`, `launchId`, and `itemId` for a lesson                       |
| `lti launch failed`         | `launchId`, `error`, `stack` (error level): the install's own fault                                                        |
| `lti launch refused`        | `organisationId`, `itemId`, `toolId`, `launchId` and `reason`: `http_address`, a lesson from when http was allowed         |
| `lti score taken`           | `toolId`, `organisationId`, `lineItemId`, `subject`                                                                        |
| `lti score ignored`         | the same and `reason`: `stale`, a score as new or newer is kept                                                            |
| `lti score refused`         | the same and `reason`; `subject` only when the person is one the LMS knows                                                 |
| `lti tool keys unavailable` | `toolId` and `reason` (error level): why its key set could not be read, as a code such as `ENOTFOUND`                      |

`subject` is the id the tool knows the person by (`lti_subjects`). A refusal's reason is one of
`invalid_token`, `insufficient_scope`, `wrong_media_type`, `not_a_score`, `in_the_future`,
`no_line_item`, `unknown_person` or `not_enrolled`, which also stands for a lesson or course the
person never opened; what the tool sent is never repeated. A body
that is not JSON or is too large is refused before it is read, and has the request's line only.

## Who is in a course

A tool can read the people of a course it is used in, with Names and Role Provisioning Services 2.0:
`GET /lti/contexts/:courseId/memberships`. This is off for every tool.

- **The choice.** An admin (`platform.manage`) turns it on for one tool: `roster` is `off`, `names`
  or `emails`. Email addresses are a second choice. It is apart from what a launch says of the one
  person who opens the tool. An `internal-only` install gives no tool anything, whatever is chosen.
- **Turning it off** works at once. The choice is read again for every page, so a token from
  before does not help. What the tool has read already stays with it.
- **Which courses.** Only published ones where a learner can open this tool now: as a lesson that
  is not hidden, not taken out and not still waiting for its day, or as the whole course. Any other is
  answered 404.
- **Who.** The people who can open the tool there now: enrolled, access not ended, active, and its
  lesson is open to them: its day has come, what comes before it is done, and it is for them. All of
  them are told of as learners: who teaches or manages is not said. `user_id` is the `sub` of their
  launches. Someone who never opened the tool gets that id here.
- **Scope.** `contextmembership.readonly`, left out of a token when the tool may not have it. The
  address is in the launch only when it may.
- **Pages.** 100 people at most, fewer with `limit`, and the next page in a `Link` header. The
  address of a page holds an enrolment's id, never a name. `role` and `rlid` are understood. The
  changes since an earlier read (`differences`) are not offered.
- **Limit.** 60 pages a minute for each tool, counted per API process.
- **Records.** The audit log keeps who changed the choice, and once a day for each course that the
  tool read it (`lti_tool.roster_read`). Each request has a log line, `lti roster read` or
  `lti roster refused`, with ids and the number of people.

## The other way round: another LMS opens a course

Here the LMS is the **tool**. An admin registers the other LMS with one course (`lti_shared_courses`),
on Settings, Outside tools. The checks are in `packages/standards/src/lti/visit.ts`, the steps in
`apps/api/src/lti/shared-visit.ts`, and the two addresses the other LMS uses are on the web app:
`/auth/lti/{id}/login` and `/auth/lti/{id}/launch`.

1. **Login.** The issuer, and the client and deployment ids where sent, must be the saved ones. The
   browser goes to the saved sign-in address with a new state and nonce. Only their hashes are kept,
   for 10 minutes. A third secret stays in an `HttpOnly` cookie of this browser.
2. **Launch.** State and cookie are used up together, before the token is read. Then the `id_token` has
   to be signed with a key from the saved key address, and name the saved issuer, client and
   deployment, our launch address, the nonce, and a time in the last 5 minutes.
3. **Account.** Registration, issuer and subject find the account, or make one with no role and a
   made-up address that gets no mail. The email the other LMS sends is not read, so nobody is ever
   matched to an account that was there. The person is enrolled in the course. A name that was missing
   is taken from a later visit. No rule or learning path for the whole company, and no course after
   a course, covers the account.
4. **Visit.** The browser gets a token for 8 hours (`lti_shared_visits`, as a hash). The API gives it
   no role and no permission whatever the account holds, and answers only the routes in
   `apps/api/src/http/only-course.ts`, for this course. It is no sign-in for anything else.
5. **This browser.** The token waits up to 10 minutes in a cookie of its own, and
   `/auth/lti/{id}/continue` lets the person in. When somebody else is signed in,
   `/auth/lti/{id}/ask` asks before it changes who is signed in.

A changed connection, or a removed one, ends every visit.

**Scores** go back only where the admin ticked it, when the course is finished: "Completed", and the
course grade out of 100 where the course has one. Once it is ticked, that is also for who came and
finished before. The `scores-to-other-lms` job sends them, and tries
again for a while when the other LMS does not answer. The score address comes from the signed launch
and must be https.

**Our key.** Each shared course has a key of its own, published at `/lti/jwks/{id}` and sealed like the
platform's. With one key for all, a company could enter the client id of another company, and its
score address, and be handed a token that is not its own. The job seals the keys anew within a
minute after `LTI_KEY_ENCRYPTION_KEY` changed.

| Message                             | Fields                                                                           |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `visit from another LMS opened`     | `sharedId`                                                                       |
| `visit from another LMS refused`    | `sharedId` and `reason`: `other_lms`, `state`, `nonce`, or what the token lacked |
| `keys of the other LMS unavailable` | `sharedId` and `reason`                                                          |

Not offered: a course inside a frame of the other LMS, choosing a course from there (Deep Linking),
its list of members, and dynamic registration.

## Out of scope

Multiple selections, non-resource Deep Linking items, line item create, change and delete
(`lineitem` scope), and the results service. Tools are registered by hand; dynamic registration
is not offered.

## Tests

No test makes a network call. A tool written in the suite (`apps/api/src/__tests__/lti-tool.ts`)
plays the tool's side of the IMS flow: it starts the login, sends the authentication request,
checks the id_token against `/lti/jwks`, signs its client assertion, gets a token and posts
scores. It also checks a picker request and signs a Deep Linking response. Key sets are served to the API through an injected `fetch`. The 1EdTech certification
suite needs network access and was not run.
