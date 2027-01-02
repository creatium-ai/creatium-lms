# Analytics

`/admin/analytics` shows how learning is going: how many people enrolled and finished, day by day,
by team and by course. It opens for anyone whose role has the `progress.read` permission.

## Who sees what

- **With `progress.read` across the organization:** everyone's numbers, and the list of courses.
- **With `progress.read` over some teams only:** the same page and file, but only about the people in
  those teams and the teams below them. A course shows when one of them is or was enrolled in it.

The API decides this. A team outside someone's reach answers 404, as a team that does not exist does.

## What the numbers mean

| Number          | Counts                                                                            |
| --------------- | --------------------------------------------------------------------------------- |
| Enrolled        | Enrollments made in the period, also those removed since.                         |
| Completed       | Enrollments completed in the period, also those removed since.                    |
| Completion rate | Of the current enrollments, how many are completed. It has no period.             |
| Active learners | People who learned in the last 7 days when 7 days is chosen, else in the last 30. |

An enrollment is current when it is not removed, its course is published and its person is not
deactivated. So **Enrolled** and the total beside the completion rate can differ: the first counts
what happened in the period, whatever became of it, the second what is there now, whenever it began.
The page says so in a line under the numbers, which a phone leaves out, and the file in its first
column. Someone enrolled in two courses counts twice in both. The list of courses also has drafts,
with the enrollments they keep, so its rows can add up to more than the completion rate counts.

- **Marked by hand:** a course that somebody marked as completed for a person counts like any other,
  on the day it was marked for. Undoing the completion takes it out of the numbers again, unless the
  person has completed the course themselves.
- **Renewing a certificate:** someone who takes a course again still counts as completed, on the first
  date. Their scores are the ones from before until a lesson has a new one. See
  [the rules](certificate-renewal.md).
- **Days:** a day is the 24 hours before the moment the page was read, not a calendar day, so time
  zones do not move the numbers. The page and the file say at what time a day ends, in UTC. Two files
  made at different times cut the days at different times, so their days can differ.
- **The period before:** "up 12% on the 30 days before" compares with the period of the same length
  just before.
- **Moving teams:** a person counts in the team they are in now, for past days too.
- **Teams:** a team's numbers include the teams below it. Someone in two teams counts in both, so the
  rows can add up to more than the total.
- **Percent:** rounded down, here and on the cards of the courses. It is 0% only when nobody is done,
  and 100% only when everyone is.
- **Fresh numbers:** the figures can be up to a minute old.

## The learners of a course, and their scores

A course in the list opens its learners, with how far each one is. The same list is on the course's
own page under **People**. When the content reported a score for somebody on the page, the list has a
**Score** column. The page of a person says the scores beside each of their courses.

| It says            | It means                                                                      |
| ------------------ | ----------------------------------------------------------------------------- |
| `85%`              | The share the content gave, rounded down. It can be below 0% or above 100%.   |
| `17 points`        | Points alone: the content did not say out of how many.                        |
| `Passed`, `Failed` | The content's own verdict, or its score against the pass mark once completed. |
| `so far`           | The score may still change: the lesson is not finished, or not fully graded.  |
| `3 scores`         | More than one lesson of the course reported a score. It opens a list of them. |

Only SCORM and cmi5 packages, LTI tools, lessons of questions and assignments have scores. A tool never
says whether someone passed. A lesson of questions has the score of the best try: "so far" while there is
another try to take. An assignment has the score its trainer gave, from 0 to 100: "so far" while the work
has to be handed in again, and final once it is accepted. Where other learners review it, it has
their points in percent once it has all its reviews, unless a trainer gives a score. Without points or
a score it has none, as a video, a page or a PDF.

The menu above the list shows all of them, or only who is done, overdue or not done. Someone is
overdue while the due date is past and the course is not done, so a person whose score says
`Failed` can be among them. Only "All learners" has the people who were removed.

The search beside it narrows the list to one team or one group. Type part of a name to find it. A
team includes the teams under it. The address of the page keeps both choices, so a link opens the
same people. Someone who manages some teams finds those teams only, and no groups, and never sees
anyone from another team. An address that does not name exactly one team or group, such as one with
an empty `team`, shows nobody, and no file is made for it.

**Export CSV** saves everyone who matches both filters across all pages. The default columns are
name, team, status, enrolled, due, late, finished, score and completed by hand.

For one course, open **CSV columns** to add **Time spent (seconds)** or **Last activity (UTC)**,
or to leave out columns. Choose **Apply**, then **Export CSV**. API clients can choose columns in
file order with `?fields=team,status,timeSpentSeconds`. List each column only once.

Someone who manages some teams gets the people of those teams, and no other team's name.
Days are in UTC. An email stands only in place of a name that is missing.
Somebody whose account is deactivated has the status
"Deactivated", also when they finished; the numbers of a course leave them out. The name of the file
says both choices. One file holds up to 10,000 people; with more, no file is made and the page says
so. Each export is in the audit log, with the course, the status, the team or group and how many
people the file holds.

**Completed by hand** is "Yes" where somebody marked the course as completed for the person, as the
page says it, and "No" for everyone else. **Finished** is then the day that was chosen for the mark.
Both stay so when the person later does every lesson themselves, until the mark is undone. Who marked
it and why is on the page and in the audit log, not in the file.

## The learning log

**Learning log**, at the top of the page, lists what people did, newest first: who started a course or
a lesson, came back to it on a later day, completed a lesson, or completed a course. Filter it by
person, by course, by step and by day. The filters are in the address.

- It starts with the update that brought it. What people did before is not in it.
- Coming back is kept once a day (UTC) for each lesson, so a long lesson does not fill the log.
- A grade that an outside tool sends is not coming back: it can be a teacher's, days later.
- It has who, where, what and when. Answers, notes, messages and scores are never in it.
- A course counts as completed once. Who takes it again to renew a certificate has the lessons of that
  round in the log, and no second completion of the course.
- A course marked as completed by hand is in the [audit log](audit-log.md), not here.
- Nobody sees more here than on the rest of this page: a manager of some teams finds only the people
  in those teams now. A deleted course is left out until it is brought back.
- Nothing is deleted by itself.
- A search that takes longer than 3 seconds stops, and the page asks to narrow it.

## Export

**Export** opens a menu with two kinds of CSV file.

**Totals** saves the chosen team and period, with every course and every team at that
level, not only the ones on the page. The first column says what a row counts: the period, the
period before, now, by team, by course or by day. The teams are
those at the top, or those right under the chosen one.

Names that a spreadsheet could run as a formula are saved as text, with a `'` in front of the `=`,
`+`, `-` or `@`. If any part cannot be read, or there are more than 10,000 teams or
courses, no file is made and the page says so.

**The people in every course** answers "who is late, in anything?" in one file: All learners, Done,
Overdue or Not done, with one line for each person and course. It always uses the default columns
with Course after Team, regardless of the columns chosen for a single course.
It holds the people of the chosen team and the teams below it, or else everyone the reader may
see. Someone who manages some teams gets only the people of those teams, and no other team's name.

The period does not count here: the file says how people stand at the moment it is made. One file
holds up to 10,000 lines. With more, no file is made, and the page asks to choose one team or only
Overdue. Each export is in the audit log, with the filter, the team and how many lines the file holds.

## Saved reports

**Saved reports** at the top of the page keeps a list of people and courses to open again, such as
everyone who is overdue in one team. A report has a name, whom it shows (the status, and a team or a
group), one course or all of them, and its columns. It keeps these choices, never the people: each time it
is opened it says how things stand at that moment.

- **Whoever opens a report sees only the people they may see**, also in a report that somebody else
  made, on the screen and in the file. Both have the same words in the same order.
- **Only the person who made it can change it.** Shared, it can be opened by everyone with
  `progress.read` who may see its team or group. To others it does not exist. Somebody with
  `platform.manage` can delete a shared report of another person, also of one who has left.
- **When its team, group or course is gone**, or is no longer theirs to see, a report lists nobody.
  It never turns into one about everyone.
- An auditor opens what others share, and saves nothing.

**Email it to me** on a report sends it every Monday, or on the 1st of each month, in UTC. Everyone
chooses this for themselves, never for others, for up to 10 reports.

- All reports of one person that are due come in one email, each with its first 20 lines, how many
  there are, the report's own columns and a link to it. It is sent as well when nobody is in a report.
- **What somebody may see is checked again right before each email is sent**: their account, their
  roles, their teams, and whether they can still open the report. Without that, nothing is sent. What
  they see in the email is what they would see on the page at that moment.
- A role that comes from a sign-in group counts for 7 days after the last sign-in, because the LMS
  does not hear sooner that somebody left the group.
- The emails go through the [mail queue](mail-queue.md). When no mail could be sent for some weeks,
  one goes out and not one for each of them. After a backup is put back they go on with the next
  Monday or 1st.

A person can have 50 reports, and a company 200 shared ones. A report goes away with the account of who
made it. Making, changing, deleting and exporting one is in the audit log, without its name.

## May not finish in time

**May not finish in time**, at the top of Analytics, lists people with a course due in the next 30
days, the soonest first. The due date is the soonest one that asks for the course: their own, that of
a rule, or that of a learning path. Someone is in the list for one or more of these reasons, and the
reason stands beside the name:

- **No activity**: nothing done in the course for 14 days, counted from the last time they got the
  course if that is later: by hand, by a rule or by a learning path.
- **Little done**: seven days or fewer are left, and less than half is done.
- **Failed a lesson**: the latest SCORM or cmi5 result of a lesson they still have to finish is failed.
- **Late for a learning path**: the path's due date has passed and they have not finished the course.

A lesson that is not open yet never counts against anyone: what is done is a share of the lessons that
are open, and no activity counts from the day there is something open to do.

These are fixed rules. No model and no AI provider is used, and nothing is stored: the list is worked
out each time it is opened. Whoever is late for the course itself is not here but under Overdue, and
neither is anybody who finished, lost access, or renews a certificate.

It is for people with `progress.read`. A manager of some teams gets only the people in those teams.
Readers never find themselves in it, no learner page shows it, and the LMS sends nothing because of it.

## API

| Route                                                          | Gives                                                                         |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `GET /progress/summary?days=30&unit=<id>`                      | The figures, each day, and the period before                                  |
| `GET /progress/units?parentId=<id>&q=`                         | Teams, with enrollments and how many are completed                            |
| `GET /learning-events?personId=<id>&courseId=<id>`             | The learning log, by page. Also `kind`, `from`, `to`, `limit` and `cursor`    |
| `GET /progress/courses?unit=<id>`                              | Courses, with learners and how many have completed                            |
| `GET /progress/courses/<id>/learners?status=late`              | Filter learners by `all`, `finished`, `late`, `not_finished` or `not_started` |
| `GET /progress/courses/<id>/learners/export?status=late`       | The same people as a CSV file                                                 |
| `GET /progress/courses/<id>/gradebook?search=ada`              | Everyone who has the course now, with their scores and course grade           |
| `GET /progress/courses/<id>/gradebook/export`                  | The whole gradebook as a CSV file                                             |
| `GET /progress/courses/<id>/gradebook/<user>/lessons/<lesson>` | One score: what the lesson reported, and every correction                     |
| `GET /progress/learners/export?status=late&unit=<id>`          | The people of every course as a CSV file                                      |
| `GET /progress/at-risk?unit=<id>`                              | Who may not finish in time, each with the reasons                             |
| `GET /saved-reports` and `/saved-reports/<id>`                 | The reports the caller can open, and the choices of one                       |
| `GET /saved-reports/<id>/rows`                                 | What it says now, a page at a time                                            |
| `GET /saved-reports/<id>/export`                               | The same lines as a CSV file                                                  |
| `PUT /me/saved-reports/<id>/email`                             | `{ "every": "week" }`, `"month"`, or `null` to stop                           |
| `POST /me/saved-reports`, `PUT` and `DELETE` with `/<id>`      | Makes, changes or deletes a report                                            |

The gradebook has the latest score of each lesson. A course grade is final once every lesson that
counts has reported a percentage, so a new lesson, or one that only says passed or failed, puts it back
to "so far". Give such a lesson a weight of 0. Optional and hidden lessons never count.

A lesson that somebody marked as completed by hand, and that has no final score, is left out of that
person's grade. The gradebook, its file and the learner's own grades say "Marked complete" there. When
every lesson that counts is so, the grade is "No grade, marked complete". A final score always counts,
also one that comes after the mark, and when the mark is undone the lesson is waited for again.

`POST /progress/courses/<id>/gradebook/<user>/lessons/<lesson>/corrections` corrects a score, with
`{ "score": 85, "reason": "Marked again", "seen": 0 }`. `seen` is how many corrections the sender
saw: with a newer one, nothing is saved and the answer is a 409. `"score": null` takes the last
correction back. Whoever reads the gradebook of a person may do this, except for their own score and
except an auditor. The corrected score is final and counts in the place of what the lesson reports,
also of what it reports later. Every correction is kept with its reason. If the new grade reaches the
pass grade and the lessons are done, the course is completed. No correction takes a completion away.
A lesson has to be started first, and an assignment accepted. With a corrected score, a lesson that
was marked as completed by hand counts in the grade again. For a course without lessons, `<lesson>`
is the id of the course.

Many scores are corrected at once from a CSV file with the columns `email`, `lesson` (its title),
`score` and `reason`, up to 1,000 lines. `POST /progress/courses/<id>/gradebook/spreadsheet/check`
takes the file as `text/csv`, saves nothing, and says of each line what it would do or why it cannot
be used. Its `seen` goes with the same file to `POST .../gradebook/spreadsheet?seen=<seen>`, which
saves all good lines in one go. A 409 says that a score was changed since the check. A file that is
sent twice corrects nothing twice.

The two addresses for the learners of one course also take `unitId=<id>`, for one team with the
teams under it, or `groupId=<id>`, for one group. Both at once are refused with a 400. A team the
caller may not see is a 404, like one that does not exist, and so is a group for anyone who may not
see all people.

`PUT /courses/<id>/enrolments/<user>/completion` marks a course as completed for one person, with
`{ "day": "2026-12-01", "reason": "Attended the class" }`, and `DELETE` undoes the completion. Both need
`enrolments.manage`. Neither touches what the person completed themselves. The lists of learners and
of a person's courses then have `completionMark`, with the day, the reason and who marked it. Show that
`day`: `completedAt` is a time near it, which can be on the date before.

Both take `was`, the mark the sender saw: `{ "day": "2026-12-01", "reason": "Attended the class" }`, or
`null` for a new mark where there was none. If the course is marked otherwise by then, the answer is
409 `conflict` with `body.was` in `details`, and nothing is saved or written to the audit log. Sending
a change that is saved already is no conflict. Without `was`, whatever stands is written over or undone.

`PUT /courses/<id>/enrolments/<user>/lessons/<lesson>/completion` does the same for one lesson of a
course made of modules, with `{ "reason": "Attended the class" }`. The lesson then counts like any other:
it opens the next one, and the last one completes the course. It writes no attempt, no time and no score.
`DELETE` with `{ "markId": "<id>" }` takes back only that mark. A lesson the person finished themselves
stays complete, and so does a course that was completed. The mark, with who made it, when and why, is in
`GET /progress/courses/<id>/learners/<user>/lessons`. The learner sees the lesson as complete, never why.

Once the person is off the course, both answer 404. A mark still stands then, and so does a course it
gave them. To undo it, enroll them again, undo the completion, and take them off the course again.

Someone with `progress.read` over some teams only gets the courses the people in those teams have,
and counts of those people alone. The lists of the learners of a course and of a learning path give an
email only for someone without a name, so that two invited people can be told apart. See
[the API document](api-document.md) for every field.

To try the page with data in it, load the [sample data](sample-data.md).

## A learner's own numbers

`GET /me/progress/summary` gives the signed-in person what their own courses add up to. It takes no
person's id, so nobody can ask for someone else's. It covers the courses their list shows: those they
can open, and those they completed that are unpublished now. An enrollment taken away does not count.
Their Analytics page shows these figures.

| Field              | What it holds                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------- |
| `courses`          | How many are not started, in progress and completed, and the total.                           |
| `reopened`         | How many of the completed ones have lessons added since. The pages count them as in progress. |
| `timeSpentSeconds` | Time in videos and packages. A link or a tool records no time.                                |
| `months`           | Courses completed in each of the last six months, this one last. Months are UTC.              |
| `recent`           | The four courses they were in last, with how far they are.                                    |

Scores are not in it yet.
