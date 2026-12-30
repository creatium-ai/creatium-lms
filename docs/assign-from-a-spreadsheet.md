# Assign courses from a spreadsheet

Admins can give many people their courses at once, from a CSV file. Open **Courses** and choose
**Assign from a spreadsheet**. On a phone it is in the menu beside **New course**.

You see what each line will do before anything is saved.

## The file

One line for each person and course. The first line names the columns, in any order:

```csv
email,course,due date,access ends
ana@example.com,Fire safety,2027-01-31,
ana@example.com,Your first week,,
ben@example.com,Fire safety,2027-01-31,2027-06-30
```

| Column        | Needed | What it takes                                                                |
| ------------- | ------ | ---------------------------------------------------------------------------- |
| `email`       | Yes    | The person's email, or the user name your directory gives them               |
| `course`      | Yes    | The title of the course. When several have it, paste the address of its page |
| `due date`    | No     | A day like `2027-01-14`                                                      |
| `access ends` | No     | The last day they can open the course                                        |

- Dates are used for new assignments only. To change one, open the course and go to its **People** tab.
- [The earliest due date counts](course-due-dates.md). When a group, a team or a learning path makes the
  course due earlier, the page shows both days. The one in the file is saved too, and counts once the
  other one no longer does, as when the person leaves the group.
- A file can hold up to 20,000 lines and 5 MB. In Excel or Google Sheets, save it as CSV first.
- People have to be in the LMS already. [Import them](getting-started.md) before you assign courses.
- Capital letters and extra spaces in a title do not matter.
- A day ends at midnight UTC, as [everywhere in the LMS](course-due-dates.md).
- Excel can change how dates look when it saves. `14.01.2027`, `14 Jan 2027` and `1/14/2027` work too.
  For `3/4/2027` another date in the file has to tell which number is the day. If none does, the line
  is left out, and the page asks you to write `2027-04-03`.

## What happens to a line

| The person                                             | What saving does                                                                             |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Does not have the course                               | Assigns it, with the dates in the file                                                       |
| Had the course before, and it was taken away           | Gives it back, with the dates in the file. What they completed stays. These are listed apart |
| Has it only through a group, a team or a learning path | Assigns it to them as well, so they keep it when they leave the group                        |
| Has it already                                         | Nothing. Their dates, progress and completion stay as they are                               |

So you can use the same file twice: nobody gets a course twice, and nobody loses anything.

Lines that cannot be used are left out, and the page says why for each one. The others are saved
together, all of them or none. Fix the rest in your own file and choose it again. **Download these
lines** gives you a list of what to fix.

Dates that do not count now, and courses that somebody gets back, are said above the button to save.

If somebody changed something in the file's people or courses after the check, nothing is saved. The
page then lets you check the same file again.

## Emails and records

- If [course emails](course-emails.md) are on, each person gets one email with all their new courses
  about 10 minutes later.
- The [audit log](audit-log.md) has a record for each person and course.
- It is for admins.

## In the API

Send the file as `text/csv`. It needs the permission `enrolments.manage`.

- `POST /enrolments/spreadsheet/check` says what each line would do, and gives a key, `seen`.
- `POST /enrolments/spreadsheet?seen=...` saves it. When the file would by now do something else, the
  answer is `409` and nothing is saved. Sent again after a lost answer, it finds everything there.
  A course that somebody took away in between is not given back: that is a `409` too.
