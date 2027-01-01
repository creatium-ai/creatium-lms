# Connectors

A connector lets the LMS read a little from a company system, so a coach can later talk about the
learner's real work. Connectors are off by default, only ever read, and keep three things about each
record: its title, its link, and who may read it. They never keep its content.

An admin picks which connectors are offered. Each learner then connects their own account, and what
is read from it is shown to that learner only.

| Provider         | What is read                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------- |
| Google Drive     | Names of up to 300 files they opened in the last 90 days                                 |
| OneDrive         | Names of up to 300 files that changed in the last 90 days                                |
| Notion           | Names of up to 300 pages they picked for the LMS, latest edited first                    |
| Google Calendar  | Names of their meetings from two weeks back to two weeks ahead                           |
| Outlook Calendar | The same as Google Calendar                                                              |
| Jira             | Names of up to 300 issues per site that they have, made or watch, from the last 90 days  |
| Linear           | Names of up to 300 issues assigned to them, from the last 90 days                        |
| GitHub           | Names of up to 150 issues and 150 pull requests they take part in, from the last 90 days |
| Salesforce       | Names of up to 300 accounts and opportunities they viewed in the last 90 days            |
| HubSpot          | Names of up to 150 deals and 150 companies they own, latest changed first                |

The LMS calls each provider that is set up over the internet, and nobody else. Leave connectors off
on an install that must not reach outside its network.

## Turn connectors on

1. Make a key that encrypts the sign-ins in the database: `openssl rand -base64 32`. If you already
   set one for [AI providers](ai-provider.md), keep it: both use the same key.
2. Set `CONNECTORS_ENABLED=true` and `CONNECTOR_SECRETS_KEY` to that value, or
   `CONNECTOR_SECRETS_KEY_FILE` to a file that holds it. With Helm, put the key in the API Secret.
   With Compose, a file also has to be mounted into the `api` container.
3. Restart the API. `/ready` shows `connectors: false` when the key cannot be used, and the log
   names the setting to fix.

Keep a copy of this key apart from the database backup. Without it, a restored database holds
sign-ins nobody can open, and each account has to be connected again.

To stop using connectors, disconnect each one first, then set `CONNECTORS_ENABLED=false`. Turning
them off alone stops every read, but the sign-ins and records stay in the database, and the routes
that delete them are gone.

## Offer a connector

People sign in through an app at each provider. It is one of these two:

- **The ready-made app of the server.** Whoever runs the server sets it up once, for every company on
  it. An admin then turns the provider on without entering anything. See
  [ready-made apps](ready-made-apps.md).
- **The company's own app**, as below. A company that saves its own always uses that one.

The LMS project itself has no app at any provider, so sign-ins and tokens never pass through it.

People come back from the provider to the return page of the web app: the scheme, host and port of
`LMS_WEB_URL`, then `/connections/return`. A path in `LMS_WEB_URL` is left out. Set
`CONNECTOR_RETURN_URL` only when it has another address, and enter that one at the provider. One of
the two must be set, and it must be https, except on localhost.

For a company's own app, make the app at the provider, and add it as an admin of the LMS, in the
admin area under **Settings > Connections > Connectors**: choose **Connect** on the provider's card,
and enter the client ID and the client secret. On a server with ready-made apps, choose **Use your own apps** first.

Linear and GitHub open with the form filled in, so nothing else is needed there. At the others, use
**Copy address** and paste it as the return address. GitHub's form is for your own GitHub account:
install the app in the company's organization afterwards, and transfer it there if it should own it.

When an app is saved, the LMS asks the service whether it knows it. Google, Linear, Notion, GitHub and
Salesforce say when it does not, and then nothing is saved. Jira, HubSpot and Microsoft do not say, and
no service tells whether the return address is right. So connect your own account once to check.

When a service refuses the app later, such as for a secret that expired, its card says **Not
working** and **Check the secret** after the next read. Enter a new one with **Edit**, and people are read again within
a minute.

Learners see only the connectors that were added there, and the API refuses every other one.
Removing one, from the menu on its card, disconnects everyone who used it and deletes their tokens
and what was read, along with the client ID and secret. Adding it again brings none of that back, so
people connect again. When another admin changed one since the page was opened, nothing is saved and
the page says so.

A sign-in works only with the app it was made through. So with another client ID, everyone is asked
to connect again at once. With only a new secret, people stay connected.

### Google Drive (`google_drive`)

1. In a Google Cloud project of the company, turn on the Google Drive API. On the consent screen,
   choose **Internal** if everyone has an account in the company's Google Workspace. Otherwise the
   app needs Google's verification and a security assessment, because the scope below is one Google
   calls restricted. Until then at most 100 people can use it, and while the app is in **Testing**
   each of them has to connect again after 7 days. For most companies only **Internal** works.
2. Add the scope `https://www.googleapis.com/auth/drive.metadata.readonly`. With it, Google does not
   hand over what is in a file.
3. Make an OAuth client of the type **Web application**, with the return address as its authorized
   redirect URI.

### OneDrive (`onedrive`)

1. In Microsoft Entra, register an app for accounts in **any organizational directory**. The LMS
   uses Microsoft's shared sign-in address, which refuses an app for a single directory.
2. Add the return address as a redirect URI of the type **Web**, and make a client secret. It
   expires, so note the date: people cannot be read after it until a new one is saved.
3. Add the delegated Microsoft Graph permissions `Files.Read` and `offline_access`.

The LMS goes through the names in the drive to find the files that changed lately, up to 100,000
items. A larger drive cannot be read: its connection shows as failed, because half a read could show
files that were deleted since.

Microsoft has no permission for names alone. `Files.Read` would let the LMS open the person's own
files, but it only ever asks for the list.

### Notion (`notion`)

1. In Notion, make a connection of the OAuth kind for the company's workspace, with the return
   address as its redirect URI. It does not need Notion's marketplace review.
2. Of its capabilities, leave only **Read content** on.

Each person picks the pages the LMS may see when they sign in. Names of other pages are never read.

### Google Calendar (`google_calendar`)

The app made for Google Drive can serve this too: turn on the Google Calendar API in the same
project, and add the scope `https://www.googleapis.com/auth/calendar.events.readonly`. Save the
client ID and secret once more for Google Calendar.

### Outlook Calendar (`outlook_calendar`)

The app made for OneDrive can serve this too: add the delegated Microsoft Graph permission
`Calendars.ReadBasic`, which leaves out the text and the attachments of a meeting. Save the client
ID and secret once more for Outlook Calendar.

In both calendars, private, cancelled and declined meetings are left out.

### Jira (`jira`)

1. In the Atlassian developer console, make an OAuth 2.0 app with the return address as its callback
   URL.
2. Add the Jira API with the scope `read:jira-work` and no other.
3. Under **Distribution**, turn on sharing. Until then only the person who made the app can use it.

Someone who can use several Jira sites gets the issues of all of them.

### Linear (`linear`)

In the settings of the company's Linear workspace, make an OAuth application with the return address
as its callback URL. The LMS asks for the scope `read` only.

### GitHub (`github`)

1. In the company's GitHub organization, make a **GitHub App**, not an OAuth app: an OAuth app has
   no way to only read private repositories.
2. Give it the return address as its callback URL, keep **Expire user authorization tokens** on, and
   turn its webhook off.
3. Give it the repository permissions **Issues** and **Pull requests**, both read-only.
4. Install it for the repositories people work in. Nothing is read from any other.

### Salesforce (`salesforce`)

1. In Salesforce, make an external client app (or a connected app) with OAuth turned on and the
   return address as its callback URL.
2. Give it the scopes `api` and `refresh_token`, and require PKCE.

Salesforce has no read-only scope: `api` allows whatever the person may do there. The LMS calls one
read and nothing else. To have Salesforce enforce that too, use a permission set that only reads.
Sandboxes are not supported, because they sign in at another address.

### HubSpot (`hubspot`)

1. In the company's own HubSpot account, make an app with OAuth, for that account only (`private`
   distribution), and with **user-level access** (`isUserLevel: true`). Then HubSpot itself limits
   each sign-in to what that person may see.
2. Give it the return address, and these required scopes and no others:
   `crm.objects.companies.read`, `crm.objects.deals.read`, `crm.objects.owners.read`.
3. People need the HubSpot permission **Marketplace Access** to connect. Without it, HubSpot shows
   them an error page.

The LMS asks for the records the person owns and for nothing else, so someone who owns none has an
empty list. HubSpot's docs do not mention PKCE; the state and the client secret still protect the
sign-in.

### What happens then

People then connect and disconnect on their own, under **Settings** in the learner menu. The audit
log shows an admin who did and when, but no route shows them what anyone's account holds. Removing
the app disconnects everyone; delete the app at the provider too.

The sign-in uses a one-time state and PKCE. It works for ten minutes, once, and only for the person
who started it. Disconnecting deletes the token and the titles here, and asks the provider to forget
the token where it can. It does not do that at OneDrive, Outlook, Notion, Jira and GitHub, or for any
ready-made app, so there people can also remove the app in their own account settings. The same is done within a minute for
someone who is deactivated or removed; if they come back, they connect again.

To move to another account at a provider, disconnect first. Connecting over the old one replaces it
here, but the first account keeps the app in its own list of connected apps.

## What coaches may use

Above the Connect buttons, Settings says that coaches and roleplays may use the names and links once
an account is connected. Pressing Connect there is the learner's yes, and it is kept on that
connection. An arrow beside a connected account opens a switch that takes the yes back or gives it
again, for that account only.

- A connection made before that line existed has no yes. The learner turns the switch on.
- Connecting again keeps the answer that was given. Disconnecting removes it.
- A calendar has no switch: a coach gets nothing from it.
- The learner's consent for `crm`, `docs` or `tickets` follows from these answers. Each change of it is
  recorded, with the version of the line (`COACHES_NOTICE`), and so is a yes to a newer version. A
  source is a no once none of its connections has a yes. An answer that changes only one of several
  connections, such as Linear off while Jira stays on, is kept on that connection and has no record of
  when it was given.
- A no to a whole source (`PUT /me/consents/:source`) turns off every account it covers.

A yes alone sends nothing. An admin also has to allow accounts, deals, documents or tickets for each
coach or roleplay, under **What it may read**. See
[the context packet](architecture/context-packet.md).

## Copy a file for a course, or for work to hand in

Where Google Drive or OneDrive is set up, people who make courses can copy a PDF, Word or PowerPoint
file from it, as a lesson or for the library. The LMS keeps its own copy, with the limits and checks of
an upload. It does not follow later changes of the file.

People who learn can do the same for an assignment that takes files: **From Google Drive** and **From
OneDrive** are beside the button for a file of their device. What they pick is kept as an upload there
would be, with the same kinds of files, the same check of the content and the same limits: 5 files for
each version, 5 MB for a file and 50 MB for a person. This needs no media storage.

It is a sign-in of its own each time, apart from an account the person may have connected. The LMS
asks for no lasting token. The one it gets is kept encrypted for ten minutes at most, and is deleted
as the one copy it is good for begins, or when the person cancels. It is never kept as a connected
account, and no coach can use it.

| Service      | What is asked for | What it opens                                                                                                   |
| ------------ | ----------------- | --------------------------------------------------------------------------------------------------------------- |
| Google Drive | `drive.file`      | Only the files the person picks in Google's own window                                                          |
| OneDrive     | `Files.Read`      | The person's own files. Microsoft has no smaller one. The LMS lists them, and opens only the one that is picked |

To set it up, use the same app and the same return address as above, and add:

- **Google Drive:** in the Google Cloud project, turn on the **Google Picker API** next to the Google
  Drive API, and add the scope `https://www.googleapis.com/auth/drive.file`. A document of Google
  Docs, Sheets or Slides is no file, so Google makes a PDF of it, up to 10 MB. A file that others shared
  with the person can be picked too, unless its owner lets nobody copy it.
- **OneDrive:** nothing more. Files that others shared, or in SharePoint sites, are not listed: they need
  the wider `Files.Read.All`, which the LMS does not ask for.

Both use the web address of the LMS in a new window, so a browser has to allow it. This was built and
tested with stand-ins. Try it once with a real account before you tell people about it.

## Routes

They exist only while connectors are on. The `/admin` ones need `context.manage` (the admin and IT
admin roles). The `/me` ones need no role and act on the caller's own account only. The `/cloud-files`
ones need `courses.manage`. The `/me/cloud-files` ones are the same for people who learn, and need no
role.

| Route                                                                            | What it does                                                     |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `GET /admin/connector-apps`                                                      | The apps people sign in through, and how many people use each    |
| `PUT /admin/connector-apps/:provider`                                            | Saves or replaces the company's app                              |
| `PUT /admin/connector-apps/:provider/ready-made`                                 | Turns it on with the server's ready-made app                     |
| `DELETE /admin/connector-apps/:provider`                                         | Removes the app and everyone's connection through it             |
| `GET /me/connectors`                                                             | What the caller can connect, and its status                      |
| `POST /me/connectors/:provider/sign-in`                                          | The address to send the browser to                               |
| `POST /me/connectors/finish`                                                     | Finishes a sign-in with the `state` and `code` that came back    |
| `DELETE /me/connectors/:provider`                                                | Disconnects the caller's own account                             |
| `PUT /me/connectors/:provider/coaches`                                           | Whether coaches may use what is read from it                     |
| `POST /me/connectors/:provider/sync`                                             | Asks for a new read of it now                                    |
| `GET /cloud-files`                                                               | Where a file can be copied from                                  |
| `POST /cloud-files/:provider/sign-in`                                            | The address to send a new window to                              |
| `POST /cloud-files/open`                                                         | Trades the `state` and `code` that came back for a ticket        |
| `POST /cloud-files/list`                                                         | One folder of OneDrive                                           |
| `POST /cloud-files/close`                                                        | Forgets a pick that was left                                     |
| `POST /cloud-files/copy`                                                         | Copies the picked file, and ends the sign-in                     |
| `/me/cloud-files`, and `/:provider/sign-in`, `/open`, `/list`, `/close` under it | The same, for work to hand in                                    |
| `POST /me/attempts/:attemptId/hand-in-files/:fileId/copy`                        | Keeps the picked file for the next version, and ends the sign-in |

| Status               | Meaning                                                                        |
| -------------------- | ------------------------------------------------------------------------------ |
| `not_connected`      | No account is connected                                                        |
| `syncing`            | Connected; the first read has not finished                                     |
| `connected`          | The last read finished                                                         |
| `failed`             | The last read failed. It is tried again within the hour                        |
| `needs_reconnecting` | The sign-in is refused, lacks a permission, or cannot be opened. Connect again |

Connecting and disconnecting are in the audit log. No token or client secret is ever shown, logged
or returned.

## What keeps the data right

- A read replaces the stored records only once it is complete. A failed read deletes nothing.
- Records are not shown when the last complete read is over 24 hours old, or when the provider
  refuses the sign-in, because who may read them could have changed.
- Several API servers can run at once: one of them takes each connection, and a read that was
  overtaken by a disconnect or a new sign-in cannot save.

## Change the encryption key

1. Set `CONNECTOR_SECRETS_PREVIOUS_KEY` to the old key and `CONNECTOR_SECRETS_KEY` to a new one, and
   restart every API server.
2. Each connection is encrypted with the new key at its next read, within the hour. One that needs
   reconnecting is not read, so connect it again. While only some servers have the new key, one can
   show as needing it for a while; it recovers by itself within the hour.
3. The secret of a provider's app is encrypted with the new key only when it is used: when someone
   connects an account, or when an account connected through it is read. **An app that nobody used
   since step 1 still needs the old key.** Before you remove that key, start connecting an account
   at each such provider, or save its app again.
4. The same key encrypts AI provider keys. If you saved one, also follow
   [the steps for those](ai-provider.md#change-the-install-key).
5. Remove `CONNECTOR_SECRETS_PREVIOUS_KEY`. Nobody can connect through an app that was missed until
   its secret is saved again.

## Add a provider

The calls to providers people sign in to come from [Corsair](https://github.com/corsairdev/corsair),
an open-source catalog (Apache-2.0) with a package for each of its many providers. The LMS uses its
read endpoints and sign-in addresses only. Sign-in, encryption, storage and who sees what stay in
the LMS, and Corsair's database, hosted service and tunnel are not used.

1. Add the provider's `@corsair-dev/<name>` package to `packages/connectors`, at an exact version.
   Check the name: look-alike packages exist.
2. Describe it with `catalogProvider`, as `linear.ts` does: the narrowest scopes that work (the
   package's own ones can write), the endpoint to read, and how an answer becomes a title and link.
   An endpoint that the package does not mark as a read is refused.
3. Add it to the list in `apps/api/src/modules/connectors/settings.ts`, and to this page.

For a provider that is not in the catalog, or whose package cannot do it, write a `PersonalProvider`
by hand, as `hubspot.ts` does. `records()` must throw when it cannot read everything. It names no
readers: the LMS gives its records to the person who connected.
