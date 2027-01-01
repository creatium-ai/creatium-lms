# Webhooks

With webhooks, the LMS tells your company's own systems what happens in it, as it happens: it sends
a small message to an address of yours.

> **Not ready to use.** For now an admin can add addresses through the API and send each a test.
> Nothing else is sent yet, and there is no page for it.

## Turn it on

Set two things on the API and restart it:

| Setting                 | What to put there                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `WEBHOOKS_ENABLED`      | `true`. With anything else the addresses cannot be reached through the API at all     |
| `CONNECTOR_SECRETS_KEY` | The [install key](deploy.md#encryption-keys). It encrypts the secrets in the database |

With the switch on and no key, webhooks stay off, `/ready` shows `webhooks: false` and the log says
what is missing.

## Addresses

A company can have up to 10 addresses. Whoever may change the company's settings can add, change and
remove them. Each one has:

- the events it wants: `course.completed`, `course.assigned`, or both
- whether the person's name and work email are sent too. They are not, unless it is turned on
- whether it is on

An address starts with `https://` and holds no user name or password. It may be inside your own
network, as with [outside tools](architecture/lti.md), but never the LMS server itself or the places
where clouds keep a server's passwords. This is checked at every call, on the address its name leads
to at that moment. Redirects are not followed.

The audit log keeps every change, with the host of the address and never the rest of it.

## Check that a message is from the LMS

Messages are signed as [Standard Webhooks](https://www.standardwebhooks.com) says, so any library for
it works. Three headers come with each:

| Header              | What it is                                        |
| ------------------- | ------------------------------------------------- |
| `webhook-id`        | Names the message. The same one may come twice    |
| `webhook-timestamp` | When it was sent, in seconds since 1970           |
| `webhook-signature` | One or more signatures, with a space between them |

The secret starts with `whsec_`. It is shown once, when the address is added. If you lose it, make a
new one: for 24 hours each message is then signed with both, so there is time to replace it. Only
the last two secrets count, so a second new one in that time ends the first at once.

## Send a test

A test sends this, also to an address that is turned off:

```json
{
  "id": "5f0c8a52-7c1e-4e0b-9f1d-3a2b4c5d6e7f",
  "type": "webhook.test",
  "createdAt": "2026-05-04T10:00:00.000Z",
  "data": {}
}
```

Answer with a status from 200 to 299 within 10 seconds. The test says which status came back, or that
the address is not allowed, could not be reached or took too long. What else your server answers is
not kept or shown.
