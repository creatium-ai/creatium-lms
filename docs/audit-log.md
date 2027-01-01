# Audit log

The audit log says who changed what, and when. Open it at **Settings > Company > Audit log**. Admins, IT
admins and auditors can read it. Nobody can change or delete a record from the LMS.

## What is recorded

- People: added, added or changed by a file, changed, deactivated and reactivated, by hand or by the directory sync
- People who created or changed their own password, also the first one from an invite, or turned two-step
  sign-in on or off. Never the password. An authenticator set up in Keycloak itself is recorded when the
  person next opens **Your account**
- People who connected or disconnected a Google account to sign in with, or their own account at a connector
- People who made, renewed or turned off the link that shows their due dates in a calendar. Never the link
- People who made a badge of theirs public, or took its page away again. Never the address of the page
- Every file made of [a person's data](#the-file-of-a-persons-data), by an admin or by the person
- Roles: given and removed, for the whole organization or for one unit. That includes the
  [first admin](deploy.md#create-the-first-admin) of an install, and a role taken back with that setting
- Sign-in groups that give a role
- Groups: made, changed and deleted, by hand or by the directory sync, and how many people were added
  or removed. Each person added or removed by hand has a record too, so you can find it by person
- Teams and divisions, and the people placed in them
- The company's own fields: made, changed, put in another order and deleted, and who sees them. When a
  person's value changes, the record says in which field, never what the value is. When a field or one of
  its choices is deleted, the record says how many people had it, not who
- Courses: created or copied, changed, published, unpublished, deleted, restored, and deleted for good.
  A deleted course is deleted for good after 30 days, and then no one is named. The record of a deletion
  lists the ids of the enrollment rules and learning paths the course was in
- What a course asks for as feedback after it. The answers are not in the audit log
- People enrolled in a course by hand or by a file, one record for each person and course, and enrollments
  taken back by hand
- A course marked as completed for somebody by hand, and that completion undone
- Dates of a classroom session that are added, changed or canceled, and who was marked present, absent
  or excused
- An entry of a collection that someone who manages courses approved or removed: whose it was and in which
  lesson, never what was written in it
- A person who began a course again to [renew their certificate](certificate-renewal.md)
- Certificates from elsewhere: added, given a file, removed, accepted and declined. The record has the id of the
  certificate, never its title
- Pictures made for a course by AI: who asked for one, or that it was made for a new course
- Course packages (SCORM and cmi5), changes to a course's modules, lessons brought back into it, and
  enrollment rules
- Video uploads, and the course a video is put in or taken out of
- Captions of a video: added, replaced and removed
- Learning paths: their courses, and who they are assigned to
- Items in the content library
- Someone's own account at a connector, when it ends because they left or because the server has had no app for it for a week
- What a coach or roleplay may read about a learner
- LTI tools and keys, add-ons and what each was allowed, directory sync tokens, Claude and ChatGPT settings, and the first setup
- The brand: its look, logo, pictures and learner theme
- The AI coach, and the AI provider and model. Never the key
- Connectors, and the apps people connect through. Never a key or a secret
- Webhooks: added, changed, removed, tested and given a new secret, with the host of the address. Never the secret
- The mail server, course emails, due date reminders, and weekly emails to team managers
- The organization itself: created, renamed, closed, reopened, and moved to or from another server
- The sign-in service that opens the organization, set or removed by whoever runs the server. The record
  does not name the service

A change that nobody in the organization made, such as one by whoever runs the server, stands under
"The system".

A record names the fields that changed, never what was in them. "Changed: name" does not say the
old or the new name.

There are four exceptions:

- When a course, a learning path, a team or division, a group, or a field of your own is deleted, the
  record keeps the name it had, so you can still see what it was. A person's name is never kept.
  What was deleted before this was added stays without a name.
- When somebody marks a course as completed by hand, the record keeps the day and the reason they
  wrote. Both stay in the log for good, also after the completion is undone.
- A renamed course category keeps the old and the new name.
- A change to the mail server keeps the server's name and the address mail is sent from.

## What is not recorded

- Saving something that is as it was. Saving a due date again is recorded only if it reached someone who
  was missed before
- Which people the directory sync puts in a group or takes out: only how many
- Who an enrollment rule or a learning path enrolls. The rule or the path itself is recorded
- The text of a lesson page. Which lessons a course has, and changes to a published course, are recorded
- That someone signed in, also for the first time
- Whether a learner lets coaches use their data. Each answer is kept in a history of its own, which is part
  of [the file of a person's data](#the-file-of-a-persons-data)
- Reading: opening a page, or a coach reading a learner's data, leaves no record. Only the file of a
  person's data does

## Earlier versions of a lesson page

Authors who can manage courses can read and restore earlier versions. Saves by one author
within 30 minutes of the first save count as one version. Restoring always starts another.
When a draft has its own page, history shows versions of both pages. Restoring from the
published page keeps the previous draft so you can restore it in turn.
When a save gives a lesson or a library item a new page, as in a published course, it always
keeps a version, so 50 quick saves of that kind replace every older one.
The LMS keeps up to 50 earlier versions for up to 90 days after replacement, with their
pictures. A deleted course hides them until it is restored. Once it is deleted for good
nobody can open them, and the cleanup removes them with the page.
The LMS also removes versions when a lesson leaves its course or a library item changes
from a page to another kind of content.
Versions belong to the company and stay out of personal data exports. Deleting a writer's
account removes their name from the history.

## Find a record

Filter by kind of action, then by one action of that kind, by who made the change, by who it was made to, and by day. The filters
are in the address, so you can send a filtered view to another admin. A search that takes too long
stops and offers the last 7 days.

Records stand under their day, newest first, on your own clock. A page holds 25, 50 or 100 of them,
and its foot says how many the filters leave. In a log so big that counting takes over a second,
it says only which records are on the page.

## Save as a file

**Export CSV** saves every record the filters leave, not only the page on screen.

- One file holds up to 10,000 records. With more, or when the search takes too long, nothing is
  saved and the page asks you to narrow the search. The file is never cut short without saying so.
- Times are in UTC. Actions have their stored names, such as `role.given`.
- The last column names the course someone was enrolled in or taken out of, the group they were
  added to or removed from, or the course a new one was copied from.
- Text that a spreadsheet could run as a formula starts with an apostrophe, so it stays text.
- An export is written to the API's own log ("audit log exported"), not to the audit log.
  An export of the learners of a course, or of every course, is a record of its own.

A script can get the same file from `GET /audit-events/export`, with the filters of
`GET /audit-events` and the token of someone who may read the log:

```bash
curl --fail -H "Authorization: Bearer $TOKEN" \
  "$API_URL/audit-events/export?action=role.given&from=2026-12-01T00:00:00Z" -o audit-log.csv
```

## The file of a person's data

**Download their data** on a person's page, and **Download my data** in a learner's settings, save
one ZIP: a page to read, and JSON files with the same in full. The record says who made it and about
whom. It does not keep the file. The record is saved once the file is made, so it's also there if the
download breaks off after that.

A script can get it from `GET /people/:id/data-export` with the token of someone who may manage
people, or from `GET /me/data-export` with one's own. A company can make one file at a time and the
server two, until each is sent, and one person up to 10 in 15 minutes. A download is cut off when
nothing of it is taken for 30 seconds, or after 10 minutes. A request turned away because it is busy
does not count toward the limit.

A file can be 50 MB at most, as the server holds it in memory until all of it is read. Above that the
answer is 413 `payload_too_large`, and nothing is recorded. Only saved lesson data can get that large.
Whoever runs the server can then take the person's rows from the database.

Which tables go into it, and why the others do not, is one list in
`packages/db/src/person-data`. A test fails for a new table with a person in it that is not there.
