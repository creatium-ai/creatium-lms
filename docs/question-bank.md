# The question bank

The question bank keeps the questions of your company in one list, with their right answers. Admins
and authors can use it.

Open **Admin > Courses**, choose the **Library** tab, then **Question bank**.

## Write a question

1. Choose **New question**.
2. Choose how it is answered, and write the question and its answers.
3. Say what is right, then choose **Save**.

| How it is answered    | What you give                                                     |
| --------------------- | ----------------------------------------------------------------- |
| One right answer      | 2 to 8 answers, one of them right                                 |
| Several right answers | 2 to 8 answers, at least one of them right                        |
| True or false         | Which of the two is right                                         |
| Short text            | 1 to 10 accepted answers. Capital letters and spaces do not count |

An explanation and a category are optional. The menu of a question changes, copies or archives it.
An archived question is kept, and can be restored.

When two people change a question at the same time, the first change is kept. The second person is
told, and nothing of theirs is saved over it.

## The API

`GET` and `POST /questions`, `GET` and `PUT /questions/{id}`, and `POST /questions/{id}/archive` and
`/restore` do the same. They need the `courses.manage` permission, because the answers hold what is
right. There is no way to this list for a learner.
