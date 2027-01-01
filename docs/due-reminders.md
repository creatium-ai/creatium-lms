# Due date reminders

Learners can get an email before and after the [due date](course-due-dates.md) of a course. It is off
until an admin turns on **Due date reminders** under **Settings → Email** (`platform.manage`). There
they also choose the days: 7 and 1 before and 1 and 7 after, unless they change it. The audit log keeps
each change. Where companies sign up themselves, each company has its own switch and days.

It needs [email](deploy.md#email-invites) and `LMS_WEB_URL` on the API. Without them the page says
what is missing.

## When a learner reminder is sent

- **A day begins and ends at midnight UTC**, as for the due date itself. Within an hour the LMS
  starts adding that day's reminders to the queue.
- **One learner reminder a day**, at most. It names all of their courses that are due soon or late, the
  soonest first, each with a button. "Soon or late" goes by the days the company chose: with 7 before
  and 7 after, these are the courses due in the next 7 days or the last 7.
- **It begins with the day it is turned on.** Nobody hears about reminders of days before that. A course
  that was due 2 days earlier has its next reminder when it is 7 days late.
- **When a learning path asks for the course sooner** than its own due date, the reminders go by the
  day of the path. That is also the day on the course's page.
- **Once the reminders of that day are over**, the next day counts: with 7 after, a path that was due 8
  days ago no longer holds back the reminders of the course's own due date. The page still shows the
  day of the path.
- **When the LMS checks every day**, somebody who gets a course 3 days before it is due gets
  the 1-day reminder and misses the 7-day one, with the usual settings.
- **Somebody who had their email of the day** and then gets a course due in 7 days hears of it the next
  day.
- **A new due day in UTC** has reminders of its own. Those of the old day are dropped. Changing
  only the time on the same UTC day does not start the reminders over.
- **After days when the LMS did not run or email was not set up**, the LMS adds only the newest
  missed reminder for each course, and none more than 7 days old.
- **If the mail server cannot be reached for more than 12 hours**, a reminder that waited all
  that time is lost. The next reminder goes out on its own day.

A course email and a reminder can come on the same day. They are two emails.

## Weekly emails to team managers

Under **Settings → Email**, turn on **Due date reminders**. Under **Weekly emails to team managers**
there are two boxes: **Who is late** and **Who finished a course**. Both start unchecked, even for
companies that already send learner reminders. Unchecking a box stops that email, and turning off the
reminders stops both. You can do this even if email stops working.

The week starts on Monday at midnight UTC. The box and the reminders must be on then. At its first
check that week, the LMS queues one email of each kind for each active team manager who has someone
to read about. If the LMS was down on Monday, it can still send that week's email. It skips emails
left over from earlier weeks.

For both emails:

- The email covers all the manager's teams and the teams below them. It leaves out the manager.
  A company-wide role alone gets no weekly email.
- A role from a [sign-in group](group-role-mappings.md) counts for 7 days after the person last signed
  in on the web. A role given directly always counts.
- Before each send, the LMS checks the manager's role and team members again. If no one is left to
  name, it sends nothing.
- A manager can [turn either email off](notice-choices.md) for themselves, and still get the other.

### Who is late

- The earliest due date counts, even if it comes from a [learning path](learning-paths.md) and the
  course has no date of its own. A person can still be late after learner reminders end.
  **Analytics** goes by the course's own dates, so it can show fewer people as late.
- It leaves out deactivated accounts, unpublished or deleted courses, completed courses, and courses
  people can no longer take.
- The email has a table with the person, the course and how late it is. It lists up to 20 people,
  starting with those who are the most days late, and up to 5 late courses for each. It says how many
  more there are and links to **Analytics**.

### Who finished a course

- It is about the week before, Monday to Sunday in UTC, also when it goes out later than Monday. So
  nobody is left out between two emails, and nobody is named twice.
- The email has a table with the person, the course and the day. It lists up to 20 people by name, and
  up to 5 courses for each. It says how many more there are and links to **Analytics**.
- A course marked as completed by hand counts on the day that was chosen. A mark made after the email
  went out, for a day before it, is in no email. A mark taken back before sending is not in it.
- Finishing a course again to renew a certificate counts on the day of the renewal.
- It leaves out deactivated accounts, deleted courses, and courses taken away from the person.

A manager can also get a separate learner reminder on the same day.

## Who gets no learner reminder

This is checked when a reminder is added, and again right before sending.

- Anyone who completed the course, lost it, or whose access to it ended.
- Anyone whose account is turned off, or whose company is closed.
- People who [turned these emails off for themselves](notice-choices.md).
- Anyone, for a course that is not published or has no due date of its own. A learning path alone
  gives a course no reminders.

People added by hand or from a file get reminders after their invite was emailed and while it still
works, or once they sign in. A queued reminder also waits if the course is no longer published. In
either case the LMS skips the reminder if more than 7 UTC days have passed since the day it was meant
to go out.

Right before sending, the LMS checks the days the company chose. If an admin removed the reminder
for 7 days before the due date, for example, the LMS skips it even if it was already in the queue.

Turning reminders off drops those still waiting and keeps the days. A reminder already on its way
may arrive. The LMS does not retry it while reminders are off.

## In the API

`GET` and `PUT /admin/reminders` return `enabled`, `managers` (who is late), `completions` (who
finished), `daysBefore` and `daysAfter`. `PUT` requires all five. Turning reminders off keeps the two
choices about managers and the days. Each day is
a whole number from 1 to 60. There are at most 3 before and 3 after, each once, and at least one in
all. The delivery counts include all three kinds of email. Each person counts once per outcome
in the last 7 days.

`PUT` replaces all five. With `was`, the same five as the caller last saw them, it does so only
while they still stand. Otherwise the answer is 409 with the path `was`, and nothing is saved. The
page always sends it, so one that was opened earlier can't turn on again what a colleague turned off.

## On the server

Reminders, [course emails](course-emails.md) and sign-in notices share the [mail queue](mail-queue.md).
Each API server sends up to 30 emails a minute in all. With one server and no other mail,
reminders to 20,000 people take about 11 hours.

- **After a dump of the database is put back** learner reminders begin again the next day and
  manager emails the next Monday. Earlier emails may have been sent already.
- **After a copy of the disk is put back** the newest reminder of each course can go out a second
  time. That looks the same as days in which the LMS did not run.

The API log says `reminders added to the queue` with the company's id and how many, and
`due dates not looked at` when the database did not answer. The next look is a minute later.

## For developers

The first API server that comes by adds the reminders of a company, once an hour, right before the
mail queue sends. `queueReminders` in `packages/db/src/due-reminders` does it in one transaction, with
one statement for each 1,000 people. The due date that counts comes from
`packages/db/src/courses/due.ts`. It locks no enrollment.

The `key` in the queue is the enrollment, the UTC due day and the number of days before or after it,
so each reminder is added once.
`looked_at` in `due_reminder_settings` says until when it was looked. The next look begins with that
day. `readDueLetter` reads what the email says when it is sent.

The weekly check uses the same batches. The keys `team_late` and `team_finished` hold the manager's ID and the
Monday in UTC. The queue stores no course or learner details for them. `readManagerLetter` and
`readFinishedLetter` read them within the manager's current teams. If the check stops before it commits, the next check
starts over. If sending stops after a worker takes an email, the queue marks it as uncertain
and does not send it again.
