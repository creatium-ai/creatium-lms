# Webhooks

A webhook tells another system that something happened in the LMS, as soon as it did. It is off until an
admin adds an address at **Settings > Connections > Webhooks**.

## Add one

1. Get an address from the other system. It starts with `https://`.
2. Choose **Add webhook**, paste the address, and choose what to send.
3. Copy the secret into the other system. It is shown only this once. You can
   [make a new one](#make-a-new-secret) later.
4. Choose **Send a test**, and look for it in the other system.

**Ids for people** is asked when you have [outside tools](architecture/lti.md) or a
[directory sync](scim.md). If the address belongs to an outside tool, choose that tool: each person then
has the same id in the messages and in its lessons. Choose **This is the system that manages our people**
only for that system. It can then tell who each person is.

You can have five. An address is not changed later: remove it and add the new one, which gets a secret of
its own. What is sent can be changed.

If somebody else changed a webhook while you had the page open, your change is not saved. The page says so
and shows the webhook as it is now.

The server needs [`CONNECTOR_SECRETS_KEY`](deploy.md#encryption-keys), which encrypts the secrets.

## What is sent

| `type`              | When                                                                   |
| ------------------- | ---------------------------------------------------------------------- |
| `person.enrolled`   | Somebody gets a course, by hand, by a rule, by a file or by themselves |
| `course.completed`  | Somebody finishes a course, or it is marked as completed for them      |
| `certificate.given` | Somebody gets a certificate                                            |
| `test`              | An admin chose **Send a test**. `data` is empty                        |

```json
{
  "id": "5d0f0f5e-5a3c-4f0e-9f0c-3b7a5a0e7c11",
  "type": "course.completed",
  "timestamp": "2027-01-01T09:30:00.000Z",
  "data": {
    "personId": "0b9b7a0e-3c53-4f0b-8c0f-6e1f6d2b9a55",
    "courseId": "c5a5e1f4-9f63-4a3f-8a5e-1f0f7d8f2b10",
    "courseTitle": "Fire safety"
  }
}
```

`timestamp` is when it happened. `certificate.given` has a `certificateId` too. There is never a name, an email,
a score or an answer in a message.

`personId` is random, and not the id we have for the person. There is one exception, which an admin has to
choose:

- A webhook of an outside tool has the id the tool knows the person by, the `sub` of its LTI launches.
- Any other webhook has ids of its own. They stay the same while it is there. Two systems cannot tell from
  them that they know the same person. Remove the webhook and add it again, and everybody has a new id.

- The system that manages your people has our own id, the same as their `id` in the directory sync. This
  works only while a directory sync is in use. When its last token is revoked, nothing is sent to that
  address until there is one again. What waits is given up after three days.

So any other system can count people, but not tell who they are. Choose a tool only for an address of that
same tool: whoever reads it can match people with what the tool knows, also their names
if the tool is allowed to have them. The webhooks of a tool are removed with it.

## Check that it came from your LMS

Each message has three headers, as in [Standard Webhooks](https://www.standardwebhooks.com), so you can
check it with one of its libraries:

- `webhook-id`: the id of the message
- `webhook-timestamp`: when it was sent this time, in seconds
- `webhook-signature`: `v1,` and the signature. For a day after a [new secret](#make-a-new-secret) there
  are two, with a space between them

To check it yourself:

1. Take the secret without `whsec_` and decode it from Base64. That is the key.
2. Sign `id.timestamp.body` with HMAC-SHA256, with the body exactly as it came.
3. Encode that as Base64 and compare it with what stands after `v1,`. With two signatures, one that fits is
   enough.
4. Refuse a message whose timestamp is more than five minutes old.

### Make a new secret

Choose **New secret** if you lost the secret, or if somebody else may have seen it. The new one is shown
once.

Messages are signed with the new secret at once. For 24 hours they are signed with the old one too, so the
other system can go on checking them until you have changed it. The page says until when.

Only the last two secrets count. If you make another one within the 24 hours, the older one stops at once.
So if somebody else has the secret, make a new one twice. Then only secrets they have not seen are used, and
the other system needs the last one before it can check a message again.

## Answers and tries

- Answer with any 2xx status within ten seconds. Do slow work afterward.
- Any other answer, or none, is tried again: after 1, 5 and 30 minutes, then 2, 6, 12 and 24 hours. After
  eight tries, or three days, the LMS gives up. A test is tried once.
- **The same message can arrive twice**, also when you answered the first. Keep the `id` and drop one you
  have seen. The `id` is the same at each try.
- Messages can arrive in another order than things happened. Use `timestamp`.
- A redirect is not followed. Give the address it leads to.

The page shows the last ten messages to each address and how they went. A message is deleted 30 days after
it arrived or was given up.

## Where it may send

Only to addresses on the internet. Any other one is refused when you add it, and again each time a message
is sent. There is one answer for an address that cannot be used: "This address cannot be reached from the
internet".

Each company has its own share of a round.

Adding, changing, removing and testing a webhook, and making a new secret, is in the
[audit log](audit-log.md), with the host of the address, and with whose ids it has when they are not its
own. The rest of the address and the secret are not.

`CONTEXT_INSTALL_MODE` is about learner data for coaches and tools. It does not change what webhooks send,
except to an [add-on](add-ons.md), which is told nothing unless it is `connected` or while it is stopped.

## If the key of the server was lost

The page says that a secret can no longer be read, and nothing is sent. [Make a new secret](#make-a-new-secret)
and put it into the other system. When you [replace the key](ai-provider.md) with the old one still set, the
secrets are encrypted with the new one by themselves.
