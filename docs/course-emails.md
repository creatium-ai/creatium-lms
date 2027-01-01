# Emails about new courses

Learners can get an email when they get a course. It is off until an admin turns on **Course
emails** under **Settings → Email** (`platform.manage`). The audit log keeps each change. Where
companies sign up themselves, each company has its own switch.

It needs [email](deploy.md#email-invites) and `LMS_WEB_URL` on the API. Without them the page says
what is missing.

## When it is sent

The email goes out about 10 minutes after somebody gets a course: from an admin, or by a rule or a
learning path, for a group, a team or everyone. Courses they get in those minutes are in the same
email, with their names and due days. Somebody who loses a course and gets it back gets an email
again.

- People added by hand or from a file get it after their invite was emailed, and while that invite
  still works. After it ran out or their address was changed, the email waits for a new invite and goes
  out once, with what is still true then. Without one, they get it once they sign in.
- People from a directory (SCIM) do not wait for an invite.
- An email about a course that is not published waits until it is, also when that changes right before
  sending. It goes out about a minute later, and the other courses do not wait for it.

## Who gets none

This is checked again right before sending.

- Anyone whose account is turned off, or whose company is closed. When that is undone within a day, the
  email still goes out.
- People who completed the course, lost it, or whose access to it ended before the email went out.
- People who [turned these emails off for themselves](notice-choices.md).
- Anyone, for a course they got while this was off. So turning it on, or upgrading, sends nothing
  about the past.
- Anyone, for the courses that come with sample data or with a company that
  [moves in](deploy.md#an-lms-that-moves-to-its-own-server). The switch does not move along.

Turning it off also drops the emails that still wait.

## On the server

The emails wait in the [mail queue](mail-queue.md): up to 30 a minute from each API server, and tried
again for 12 hours when the mail server is down, and for up to 41 hours when it refuses them. The page
says how many people an email has not gone out to in the last 7 days, and how many it may not have
reached. The API log says why.

## For developers

Two triggers on `enrolments` (`course_emails_added` and `course_emails_restored`) add the row, in the
transaction that gives the course. So they also see what the rules do inside the
database. `readCourseLetter` in `packages/db/src/course-emails` reads what the email says when it is
sent.
