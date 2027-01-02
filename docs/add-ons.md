# Add-ons

An add-on is an [outside tool](architecture/lti.md) that comes as one file from its maker. An admin adds the
file, sees on one page what the add-on wants, and ticks what it may have. The add-on runs on the server of
its maker: none of its code runs in the LMS, and it never gets a session, a cookie or access to the database.

## Turn it on

Add-ons are off for the whole server. Whoever runs it lists the hosts of the makers it allows:

```sh
LTI_ADDON_HOSTS=quiz.example.com,lab.example.org
```

- A name below a listed host counts too: `eu.quiz.example.com` is fine with the list above.
- Every address in the file has to be on the list: the domain, where people are sent, the key and the webhook.
  The name in a file proves nothing, its addresses do.
- An entry needs at least two parts, such as `example.com`. With an entry that is not a host name, add-ons are
  off and the API says so at start.
- Do not list a host where anybody can have a page, such as that of a hosting service.

The [settings for outside tools](deploy.md#learning-tools-lti) have to be there too. An admin can still add
any outside tool by hand: the list is about files only.

## Install one

An admin (`platform.manage`) opens **Settings > Connections > Outside tools** and chooses **Add from a file**. It
is then there for that company alone, with keys and ids of its own. A company has one of each, by its domain.

The page names every host the add-on runs at, as its addresses say, and the one its webhook messages go to. It says so
too when none of them is at the `domain` of the file.

Always: a random ID for each learner, the name of the course, and scores for its own lessons. Each of these
only with a tick, and no tick is set:

| What                                       | When the file asks for it                           |
| ------------------------------------------ | --------------------------------------------------- |
| Name, email address or role of the learner | `claims` has `name`, `email` or the LTI roles claim |
| Who is in a course it is used in           | `scope` has the LTI names and roles service         |
| With their email addresses                 | the same, and `claims` has `email`                  |
| Enrollments, completions and certificates  | `open_lms_addon.webhook` names them                 |

Its [webhook](webhooks.md) covers the whole company, and has the same random ids as its lessons. There is never a
name or an email in a message. An add-on that also gets names can tell who a message is about, and the page says
so. Nothing about people can be allowed where `CONTEXT_INSTALL_MODE` is not `connected`.

Values of its own that the file wants sent back each time it opens (`custom_parameters`) are in one closed line of
the page, **Extra values it asks for**.

If the secret was lost on its way, choose **New secret** at **Webhooks**, and give that one to its maker ([how it
works](webhooks.md#make-a-new-secret)). Do not remove the add-on for it. Adding the same file a second time changes nothing.

What the admin allowed is in the audit log (`addon.installed`). The addresses and the key of an add-on cannot be
changed by hand. Its name, its custom parameters and what it may know can.

## Update one

An add-on is updated only when an admin chooses a newer file from its maker: **Update from a file** in its menu, or
**Add from a file**. The LMS never looks for one by itself. The file is for the add-on with the same `domain`.

The page says what changes before anything is updated:

- **It asks for more.** What the file before did not ask for is named at the top, with no tick set. What you allowed
  before stays ticked. An update that you agree to without a new tick gives the add-on nothing new.
- **It asks for less.** What it no longer asks for goes, also where an admin had allowed it by hand.
- **Other addresses, another key or another maker.** The page names each new host, also that of the key. Every address has to be on the
  list of the server, as at the first time. With another key, the access it holds ends. Lessons, courses and
  library items that open at its old address move to the new one. Of those that were chosen in the tool, the ones it gave an address of
  their own keep it. So do older ones, for which that is not known. The page says how many stay.
- **Another address for its webhook.** The page names its host when it is a new one. The webhook is replaced, and its maker needs the new secret, which is shown once.
  Messages that wait for the old one are deleted. With the same address the secret stays.

It keeps its name here, its lessons, its scores, its random IDs and its pause. Its extra values become those in the
file. If somebody changed the add-on between the page and your answer, nothing is updated. The log has
`addon.updated`, with what it may know from then on. To go back, choose the file before.

An add-on whose `domain` changes is another add-on.

## Use it in a course

An add-on has a card of its own in **Add content**, with its name, its icon and who makes it. The lesson is a
lesson in an [outside tool](architecture/lti.md) like any other: **Choose content** is there if its file offers it,
and it can count as an assessment. In the course and for learners it goes by the name of the add-on, and before it
opens learners read who makes it. The name is that of the tool, which an admin can change.

A card shows up once the course pages are opened anew. A stopped add-on has none; its lessons keep their name.

## Pause or remove one

Both are in the menu of the add-on on **Outside tools**. The page names what stops and what stays before anything
happens.

|                                      | Paused                      | Removed                           |
| ------------------------------------ | --------------------------- | --------------------------------- |
| Opening it, by learners and authors  | Stops                       | Stops                             |
| Its scores, and reading who is there | Refused, its access ends    | Refused, its access ends          |
| Webhook messages                     | Wait for three days at most | Deleted with the webhook          |
| Lessons, and what learners finished  | Stay                        | Stay                              |
| What you allowed, and its addresses  | Stay                        | Gone: a new install gets new ones |
| What it already knows about people   | Stays with its maker        | Stays with its maker              |

An add-on that a course or the library still opens cannot be removed. Pause it, and change the course first. A
learner whose course needs a paused add-on cannot finish it until you turn the add-on back on.

When you turn one back on, the messages that still wait are sent. Tick **Do not send the messages that still
wait** to drop them instead.

## When a host leaves the list

An add-on stops as soon as the API runs with a list that lacks one of the hosts in its file, in both directions:
nobody can open it, it gets no access and its scores are refused, and nothing is sent to it. That is so for every
company on the server. The admin sees it on **Outside tools**, on **Webhooks** and in the overview of the
settings. Put the host back and it goes on as before, unless an admin has paused it. With an empty list, all
add-ons stop.

When `CONTEXT_INSTALL_MODE` is not `connected`, an add-on opens without names and its webhook sends
nothing. What waits for it is given up after three days.

Tools that were added by hand do not follow the list and cannot be paused.

## When a company moves to another server

An add-on moves with its pause, and the new server's own list decides. If `LTI_ADDON_HOSTS` of the new server
lacks one of its hosts, it is stopped there. Its webhook stays behind, as its secret opens only on the old
server: add the address again at **Webhooks** and choose the add-on. Its maker needs the new addresses too.

## The file

It is a JSON file of at most 64 KB, in the format LTI has for the registration of a tool, and one part of ours:

```json
{
  "client_name": "Example quiz",
  "initiate_login_uri": "https://quiz.example.com/login",
  "redirect_uris": ["https://quiz.example.com/launch"],
  "jwks_uri": "https://quiz.example.com/keys",
  "scope": "https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly",
  "https://purl.imsglobal.org/spec/lti-tool-configuration": {
    "domain": "quiz.example.com",
    "description": "Short quizzes after a lesson.",
    "target_link_uri": "https://quiz.example.com/launch",
    "claims": ["sub", "name"],
    "messages": [
      { "type": "LtiDeepLinkingRequest", "target_link_uri": "https://quiz.example.com/choose" }
    ]
  },
  "open_lms_addon": {
    "maker": "Example Learning",
    "icon": "data:image/png;base64,iVBORw0KGgo...",
    "webhook": {
      "url": "https://quiz.example.com/lms",
      "events": ["course.completed"]
    }
  }
}
```

`icon` is optional: a square PNG of at most 256 pixels and about 24 KB, in the file itself. The LMS draws it anew and
keeps only its pixels. The address of a picture is refused, as it would tell its site who looks at it.

Every address starts with `https://`. A file with another one is refused when it is chosen, and the page names the parts to
change.

It holds no secrets, and no version: the LMS compares what the file says. The page shows the maker's part of them, the addresses and the secret of the webhook, once the
add-on is there. Anything else in the file is left out and not kept.

## Make one

The [sample](sample-add-on/server.mjs) is a made-up add-on to copy from: one question, and a button that finishes the
lesson. It is one file with nothing to install, and it runs on a server of yours, never in the LMS.

1. Put your own host in [quiz.json](sample-add-on/quiz.json), in place of `quiz.example.com`, and have it on the list of
   the server.
2. Point that host at a server of yours, and choose the file at **Add from a file**. Allow **Course completed** to see
   webhook messages too.
3. Run the sample there with what the page showed:

   ```sh
   ADDON_URL=https://quiz.example.com LMS_ISSUER=https://learn.example.com \
   LMS_CLIENT_ID=... LMS_DEPLOYMENT_ID=... WEBHOOK_SECRET=... \
   node docs/sample-add-on/server.mjs
   ```

4. Add its lesson to a course, and open it as a learner.
5. Choose [quiz-next.json](sample-add-on/quiz-next.json) at **Update from a file**. It wants the learner's name and
   certificates too, so the page asks again.

What a real one needs besides: its own key kept in a safe place (the sample makes a new one each time it starts), a
place to store what it knows, and the addresses of more than one LMS. Keep these checks of the sample: the signature, issuer,
client and deployment of each launch, a `state` and a `nonce` that work once, and the signature and time of each webhook message.
