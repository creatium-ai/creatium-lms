# Due dates on courses

An admin can give a due date when they assign a course. It is optional, and courses assigned before
this have none.

- **To people:** Enroll people, then "Set a due date". It is a day.
- **To a group, a team or everyone:** a day, or a number of days after each person gets the course.

Both can be changed or taken away later, from the menu of the row. It needs the same permission as
assigning (`enrolments.manage`), and the audit log keeps each change.

## The rules

- **The earliest date counts** when a person has the course in several ways.
- **A day ends at midnight UTC.** The date has to be later than now when it is saved.
- **Days count** from when the group, team or organisation began to give the person the course: when
  they joined it or when it was assigned, whichever is later.
- **A date given to an older assignment in days** starts everyone's days on the day it is given, so
  nobody is late at once. Changing the number of days later keeps each person's start.
- **A fixed date that has passed** is not given to people who join after it.
- **Leaving and coming back** starts the days again. Someone back within 24 hours never left.
- **Overdue** means the date has passed and the person has not completed the course. A course that is
  not published, and a deactivated account, are never overdue.
- **Removing a person** also removes the date given to them. If a group still gives them the course,
  the date of the group stays.

## In the API

| Where                                              | Field                                    |
| -------------------------------------------------- | ---------------------------------------- |
| `GET /me/courses`, `/me/courses/{id}`, its outline | `dueAt`                                  |
| `GET /progress/courses/{id}/learners`              | `dueAt`, `overdue`, `ownDueAt`, `byHand` |
| `GET /progress/people/{id}/courses`                | `dueAt`, `overdue`                       |
| `PUT`, `PATCH /courses/{id}/enrolments/{userId}`   | takes `due`, answers `ownDueAt`          |
| `POST`, `PATCH /courses/{id}/enrolment-rules`      | takes `due`, answers `due`               |

`due` is `{ "kind": "none" }`, `{ "kind": "fixed", "at": "2027-01-12T23:59:59Z" }` or, for a rule,
`{ "kind": "relative", "days": 14 }`.

Due dates of learning paths are separate and do not show on the courses in them.
