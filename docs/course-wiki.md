# The wiki of a course

One page that all authors of a course keep up to date together, such as answers to common questions.
It is in the **Details** of a course, under **Course wiki**.

- **Writing:** everyone who may change courses can write it, in the same editor as a written lesson.
  Every save is there for learners right away, also while the course is published.
- **Reading:** people who have the course see the card **Course wiki** under it, once something is
  written. They only read, and it counts for nothing in the course.
- **Two people at once:** the first save stays. The second person is told that someone else changed
  the page, and chooses between **Show theirs** and **Keep mine**.
- **Earlier versions:** **Version history** in the editor has them, with who wrote each. It keeps up
  to 50, for 90 days. **Show changes** marks what only that version has, and what only the page has
  now. **Restore this version** makes it the page again, as a new version: the ones in between stay.

A deleted course takes its wiki with it, and brings it back when it is restored. A copy of a course,
and the file of a course, have no wiki. It does move with the company to another server.

The audit log says who started a wiki. Who wrote later is in the version history.

## For developers

`course_wikis` names one page of `lesson_pages` for a course, so saving, versions, restoring and
pictures are those of any written page: see `/lesson-pages` in the API.

- `GET` and `POST /courses/:courseId/wiki` need `courses.manage`. `POST` starts it, and answers the
  page that is there when it was started before.
- `GET /me/courses/:courseId/wiki` and its `/pictures/:pictureId` are for someone who can open the
  course now. Nobody can change anything through them.
