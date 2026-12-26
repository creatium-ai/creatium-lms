# Due date reminders

Learners can get an email before and after the [due date](course-due-dates.md) of a course. It is off
until an admin turns on **Due date reminders** under **Settings → Email** (`platform.manage`). There
they also choose the days: 7 and 1 before and 1 and 7 after, unless they change it. The audit log keeps
each change. Where companies sign up themselves, each company has its own switch and days.

It needs [email](deploy.md#email-invites) and `LMS_WEB_URL` on the API. Without them the page says
what is missing.

## When a reminder is sent

- **A day begins and ends at midnight UTC**, as for the due date itself. The reminders of a day begin
  to go out within an hour after that.
- **One email a person a day**, at most. It names all of their courses that are due soon or late, the
  soonest first, each with a button. "Soon or late" goes by the days the company chose: with 7 before
  and 7 after, these are the courses due in the next 7 days or the last 7.
- **It begins with the day it is turned on.** Nobody hears about reminders of days before that. A course
  that was due 2 days earlier has its next reminder when it is 7 days late.
- **A reminder is for its own day only.** Somebody who gets a course 3 days before its due date gets
  the one of 1 day before, and none for the 7 days.
- **Somebody who had their email of the day** and then gets a course due in 7 days hears of it the next
  day.
- **A changed due date** has reminders of its own. Those of the old date are not sent any more.
- **After days in which the LMS did not run**, or had no email, only the newest reminder of each course
  is sent, and none that is more than 7 days old.

A course email and a reminder can come on the same day. They are two emails.

## Who gets none

This is checked when a reminder is added, and again right before sending.

- Anyone who completed the course, lost it, or whose access to it ended.
- Anyone whose account is turned off, or whose company is closed.
- Anyone, for a course that is not published or has no due date. The due date of a learning path has
  no reminders.

People added by hand or from a file get reminders after their invite was emailed, or once they sign
in. Until then the reminders wait, as [course emails](course-emails.md) do.

Turning the reminders off also drops those that still wait. The days are kept.

## In the API

`GET` and `PUT /admin/reminders` take and answer `enabled`, `daysBefore` and `daysAfter`. Each day is
a whole number from 1 to 60. There are at most 3 before and 3 after, each once, and at least one in
all.

## On the server

The reminders wait in the [mail queue](mail-queue.md), which sends up to 30 emails a minute from each
API server. With one server, reminders to 20,000 people take about 11 hours.

- **After a dump of the database is put back** the reminders begin again the next day, because those
  of today may have been sent already.
- **After a copy of the disk is put back** the newest reminder of each course can go out a second
  time. That looks the same as days in which the LMS did not run.

The API log says `reminders added to the queue` with the company's id and how many, and
`due dates not looked at` when the database did not answer. The next look is a minute later.

## For developers

The first API server that comes by adds the reminders of a company, once an hour, right before the
mail queue sends. `queueReminders` in `packages/db/src/due-reminders` does it in one statement for the
whole company, with the due date from `packages/db/src/courses/due.ts`. It locks no enrollment.

The `key` in the queue is the enrollment, the due date and the reminder, so each is added once.
`looked_at` in `due_reminder_settings` says until when it was looked. The next look begins with that
day. `readDueLetter` reads what the email says when it is sent.
