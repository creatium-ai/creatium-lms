# Due dates on courses

An admin can give a due date when they assign a course. It is optional, and courses assigned before
this have none.

- **To people:** Enroll people, then "Set a due date". It is a day.
- **To a group, a team or everyone:** a day, or a number of days after each person gets the course.
- **To whoever finishes another course:** the same. Their days start when they get this course: at once
  when they finish the other one, or when it was assigned if they had finished it before.

Both can be changed or taken away later, from the menu of the row. It needs the same permission as
assigning (`enrolments.manage`), and the audit log keeps each change.

Learners can get [an email before and after the date](due-reminders.md).

## The rules

- **The earliest date counts** when a person has the course in several ways.
- **A day ends at midnight UTC.** The date has to be later than now when it is saved.
- **Days count** from when the group, team or organisation began to give the person the course: when
  they joined it or when it was assigned, whichever is later.
- **Giving or changing a date** starts everyone's days again on that day, so a number of days never
  makes a group late at once. Saving the same date again changes nothing.
- **A fixed date that has passed** is not given to people who get the course after it, also when
  the course joins a category they are given.
- **Leaving and coming back** starts the days again. Someone back within 24 hours never left.
- **Overdue** means the date has passed and the person has not completed the course. A course that is
  not published, and a deactivated account, are never overdue.
- **Two people at once:** the page sends the date it showed with the new one. If somebody changed it
  in between, nothing is saved. The page says what it is now, keeps what was typed, and saves over
  it only when asked again. This is so for one person, a group, a team and everyone.
- **Many people at once:** choose learners on the People tab, or everyone the filter leaves, then
  "Change due date". The page first says how many people it changes and how many keep their date: those
  who completed the course, whose access has ended or would end before the date, who have the date
  already, or who have the course only by a group, team or learning path. People who also have an
  earlier date from a group, a team or a finished course are counted apart: the new date is saved, and
  the earliest still counts. Then all of them are changed,
  or none if anything changed since the count. One change moves up to 20,000 people. The audit log has
  one entry with the count and one for each person. No mail is sent by the change itself: the reminders
  read the new date at their next look, at most one mail a day for each person.
- **Removing a person** also removes the date given to them. If a group still gives them the course,
  the date of the group stays.

## Access that ends on a day

A due date marks a course as late and leaves it open. **Access ends** closes it: an admin sets it on
the People tab of a course, for anyone enrolled there, with the same permission.

- **The day ends at midnight UTC**, as a due day does. Every screen, and the audit log, say the day
  in UTC. Someone west of UTC can therefore see it end during the afternoon or evening of that day.
- **After it** nothing of the course opens or saves. Results and completions stay, the
  course stays in the person's lists, and moving or clearing the day opens it again.
- **In the person's figures and filters** a course that closed before it was completed is neither in
  progress nor still to start. It is under **All** on their Courses page, with the day it ended.
  One they had completed stays completed everywhere:

  | When access ended          | Counted as  | Courses page       | Home               |
  | -------------------------- | ----------- | ------------------ | ------------------ |
  | Not started, or in between | `ended`     | All                | Not there          |
  | Completed                  | `completed` | All, and Completed | All, and Completed |

  `GET /me/progress` and `/me/progress/summary` say how many are `ended`, and `total` holds them
  too. Each course of `GET /me/courses` says in `countedAs` which figure counts it.

- **A due date cannot fall after it** where the date is the person's own. A later date from a group,
  team or learning path does not move the end.
- **In the API** `PUT` and `PATCH /courses/{id}/enrolments/{userId}` take `endsAt`, with `null` for no
  end, together with `endsAtWas`, the end you saw there. A newer one is answered with `409`.

## In the API

| Where                                              | Field                                    |
| -------------------------------------------------- | ---------------------------------------- |
| `GET /me/courses`, `/me/courses/{id}`, its outline | `dueAt`                                  |
| `GET /me/courses/{id}`, its outline                | `pathDueAt`                              |
| `GET /progress/courses/{id}/learners`              | `dueAt`, `overdue`, `ownDueAt`, `byHand` |
| `GET /progress/people/{id}/courses`                | `dueAt`, `overdue`                       |
| `PUT`, `PATCH /courses/{id}/enrolments/{userId}`   | takes `due`, answers `ownDueAt`          |
| `POST /courses/{id}/due-dates/check`               | takes `due`, `who`, answers the counts   |
| `POST /courses/{id}/due-dates`                     | takes the same and `seen` of the check   |
| `POST`, `PATCH /courses/{id}/enrolment-rules`      | takes `due`, answers `due`               |
| `POST /courses/{id}/enrolment-rules/dry-run`       | answers `assigned.due`                   |

`due` is `{ "kind": "none" }`, `{ "kind": "fixed", "at": "2027-01-12T23:59:59Z" }` or, for a rule,
`{ "kind": "relative", "days": 14 }`.

`assigned` is there only when the very audience asked about has the course by a rule already. Saving
the same again then changes nothing, and saving another due date is answered with `409`.

When a due date is changed, `dueWas` can come with `due`: what the sender saw, in the same shape. For
one person that is `ownDueAt`, for a rule its `due`. If it is no longer that, the answer is 409
`conflict` with `body.dueWas` in `details`, and nothing is saved or written to the audit log.
Sending a change that is saved already is no conflict. Without `dueWas`, `due` is saved over
whatever is there. `PATCH /learning-paths/{id}/assignments/{assignmentId}` takes `dueWas` too.

`GET /me/courses` lists the late courses first, then the others, each part newest first.

Due dates of learning paths are separate: `dueAt` never holds one. `pathDueAt` is the soonest day a
learning path of the person asks for the course. It is left out when there is none, once the course
is completed, and in the list of courses. A course's own page shows the sooner of the two.

### If an assignment reply is lost

Do not automatically repeat `POST /courses/{id}/enrolment-rules` or
`POST /learning-paths/{id}/assignments`. While the assignment exists, the same request returns
`200`. If another admin has removed it, repeating the request creates a new assignment (`201`)
and can restore learner access.

Use `GET` on the same URL to check the audience and due date. Follow `nextCursor` with `cursor`
until you find the assignment or reach the last page. If it is missing, confirm that the audience
should have access again before sending a new `POST`.
