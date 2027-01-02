# Which emails and alerts a person gets

People choose for themselves under **Settings → Emails and alerts** in the learner app. Each switch
is one kind of notice and the way it arrives.

| Switch                           | Who sees it                                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| New courses, by email            | Everyone, while [course emails](course-emails.md) are on                                        |
| Due dates, by email              | Everyone, while [due date reminders](due-reminders.md) are on                                   |
| Late people, by email each week  | Team managers, while [weekly emails](due-reminders.md#weekly-emails-to-team-managers) are on    |
| Who finished, by email each week | Team managers, while that [weekly email](due-reminders.md#weekly-emails-to-team-managers) is on |
| New messages, on the phone       | People with the phone app, once it may send alerts                                              |
| New replies, in the inbox        | Everyone, while [Community](community.md) is on                                                 |

- **The company comes first.** What the company turned off is not sent and has no switch here.
- **Everything starts on.** Nothing changes for anyone until they turn something off.
- **Only the email or the alert stops.** Due dates stay on the home page and in the course. Messages
  still come to the inbox. Only replies in Community, which come nowhere else, leave the inbox too.
- **It counts from the next send.** An email that waits in the [queue](mail-queue.md) is checked again
  right before it goes out. Turned on again within a day, what was skipped
  can still come.
- **The phone switch is for every alert.** An alert only counts what is new in the inbox, so new
  replies in Community are in it too.
- **Nobody else changes.** The audit log says who turned what on or off.

Some emails have no switch, because people need them: invites, sign-in codes, and the notice that
their own sign-in was changed. Company policies are
shown at sign-in, not sent.

## In the API

`GET /me/notice-choices` lists what the caller gets now, each with `notice`, `channel` and `on`.
`PUT` takes one of them, and leaves the others as they are. Both act on the caller only.

## For developers

`muted_notices` has a row for each notice somebody turned off. To add a notice:

1. Add its name to `NOTICES` in `packages/db/src/schema/muted-notices.ts`, and its rule (who gets it)
   to `GIVEN` in `packages/db/src/notices/choices.ts`.
2. Ask `isMuted` where it is queued and again where it is written or sent.
3. Add it to `packages/contracts/src/notice-choices.ts`, and its words to
   `_themes/_shared/notice-copy.ts` and the audit log's `email-details.ts` in the web app.

A direct manager who is told of a [course request](manager-requests.md) gets it as a message, so **New
messages, on the phone** counts for it too.

A company message that everybody must see gets no line, so nobody can turn it off.
