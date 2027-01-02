# Update courses from another system

Does another system, such as your HR system, keep the list of who is in which course? Upload that
list, and people get their courses or lose them as it says. Open **Courses**, choose **Assign from a
spreadsheet**, then **Use a list from another system**.

You see what will change before anything is saved.

## The file

A CSV file with one line for each person and course:

```csv
email,course,change
ana@example.com,Fire safety,add
ben@example.com,Fire safety,remove
```

Or an IMS Enterprise XML file, as the other system makes it. From that file the LMS reads:

| In the file             | What it is used for                                                 |
| ----------------------- | ------------------------------------------------------------------- |
| `person`                | The email, or the user id when there is none                        |
| `group`                 | The title of the course: the short description, the long one, or id |
| `membership` and `role` | Who is in which course. Status 0 or record status 3 means remove    |

- A file can hold up to 20,000 people and courses, and 5 MB.
- Only learners are read. Teachers and other roles are listed, and nothing happens to them.
- A file with a `DOCTYPE` is refused. The LMS never opens anything outside the file.
- When a person and a course are there twice, the first one counts.

## What it does, and what it never does

| The list says | The person                                     | What saving does                      |
| ------------- | ---------------------------------------------- | ------------------------------------- |
| add           | Does not have the course                       | Assigns it                            |
| add           | Had it before, and it was taken away           | Gives it back. These are listed apart |
| add           | Has it already                                 | Nothing                               |
| remove        | Has it from an earlier list                    | Takes it away                         |
| remove        | Has it from an admin, or joined by themselves  | Nothing. It stays                     |
| remove        | Has it from a group, a team or a learning path | Nothing. It stays                     |

- The same file twice changes nothing.
- Who gave a course first counts. If a list gave it, a list can take it away, also when an admin
  assigns it again while the person has it. To keep it for good, take it away and assign it by hand.
- What people did and completed is always kept. A course that a list takes away goes also from someone
  who finished it, as when an admin removes one person. It comes back when it is assigned again.
- People and courses that the LMS does not know are listed. They are never made.
- Every change is in the [audit log](audit-log.md).

## In the API

Send the file as `application/octet-stream`. It needs the permission `enrolments.manage`.

- `POST /enrolments/list/check` says what each line would do, and gives a key, `seen`.
- `POST /enrolments/list?seen=...` saves it. When the list would by now do something else, the
  answer is `409` and nothing is saved.
