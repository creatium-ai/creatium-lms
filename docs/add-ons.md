# Add-ons

An add-on is an [outside tool](architecture/lti.md) that comes as one file from its maker. An admin adds the
file, sees on one page what the add-on wants, and ticks what it may have. The add-on runs on the server of
its maker: none of its code runs in the LMS, and it never gets a session, a cookie or access to the database.

**Do not turn this on yet.** Pausing and removing an add-on in one place comes with the next change.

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

If the secret was lost on its way, remove the tool and add the file again.

What the admin allowed is in the audit log (`addon.installed`). The addresses and the key of an add-on cannot be
changed by hand. Its name, its custom parameters and what it may know can.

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
    "webhook": {
      "url": "https://quiz.example.com/lms",
      "events": ["course.completed"]
    }
  }
}
```

It holds no secrets. The page shows the maker's part of them, the addresses and the secret of the webhook, once the
add-on is there. Anything else in the file is left out and not kept.
