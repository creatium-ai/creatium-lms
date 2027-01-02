# A course as a file

A course can be downloaded as one zip file and brought in again: in the same LMS, or in another one.
It is for keeping a copy of one course, and for taking it along. To save the whole LMS, make a
[backup](backup.md).

All of it needs the permission to manage courses (`courses.manage`). Downloads and imports are in the
[audit log](audit-log.md): who did it, and how many modules and items it was.

| What                      | In Admin                                 | In the API                                                        |
| ------------------------- | ---------------------------------------- | ----------------------------------------------------------------- |
| Download a course         | The course, Details, **Download course** | `GET /courses/{id}/export`, answers `application/zip`             |
| See what is in a file     | Courses, **New course**, **From a file** | `POST /courses/import/check`, takes the zip as the request's body |
| Make a course from a file | The same page, **Make a draft**          | `POST /courses/import`, takes the zip as the request's body       |
| Make one from Moodle      | Courses, **New course**, **From Moodle** | `POST /courses/import/moodle`, takes the backup the same way      |

A Moodle backup is not checked first: its draft is made at once, and the answer says what was left out.

The file has the name of the course. The browser saves it while the LMS is still reading, so it can show
how much is there, but not how much is left.

## What is in it

- The name, description, learning objectives, category and picture.
- The modules and lessons in their order, whether they open in that order and how learners
  see them, with their pages, pictures and links.
- SCORM and cmi5 packages, in the version that is played now.
- Uploaded videos, of the course as a whole or of its lessons, with their captions and the names of their
  files. One that several lessons play is in it once.
- The PDFs, Word files and slide decks that are lessons, with their names. One that several lessons
  open is in it once.

**Addresses are in it as the author typed them.** If the address of a link has a key or a password in
it, so has the file. Give the file only to people who may see that.

## Books in written lessons

The file keeps the chapter order, titles and pictures in the page JSON. Its optional `book` index
(version 1) gives each chapter a stable ID, a level (1 or 2) and the zero-based position of its
title heading. A chapter of a branching page also has its `choices`, each with a `label` and the ID of
the chapter it goes to. Use an LMS version that supports books to open or import one. A book holds up to
100 entries with titles of up to 200 characters. All chapters together share the page limits of
200,000 JSON characters, 50 pictures, 20 videos and 10 embeds. Books cannot include SCORM packages.

## What is not

- The groups of the course, and which of its lessons each group does by itself. Everybody does them together
  in the new course, until its author chooses groups again. A copy of a course keeps the choice, except for
  a lesson whose set of groups is gone: in the copy everybody does it together.
- Learners, their progress and scores, what they handed in, answered in polls and added to a collection, who the course is assigned to, and due dates.
- Who made the course, and when. The file has no names of people and no ids of the LMS.
- What a coach or roleplay may read about a learner. It is decided for each course.
- Older versions of a package, and lessons that were taken out.
- The groups and fields of people that a lesson or a module opens for. It opens for everyone in the
  course that is made from the file, until an author chooses again.
- The link of a lesson to its item in the library. The lesson comes along with what it opens, and is on
  its own from then on: later changes to the item do not reach it.
- Lessons that open an outside tool (LTI). A tool is registered in each LMS, so the new course does not
  have them. The page names each with its module, so that someone can add them again. In the API it is
  `toolsLeftOut`.
- The [meeting room](online-meetings.md) of a date, where the new company has no meeting server. The date
  comes without it. A date that had no other place says "To be announced", until someone gives it a place or
  a link. The page names each session. In the API it is `roomsLeftOut`.

## Looking into it first

The page checks a file before it makes anything. It shows the name of the course, its modules and
lessons with their types and when they open, the texts between them, and the lessons that will be left out because they open an outside tool.

- The check is the one an import makes, so a damaged file is refused here with the same reason. The
  import checks again, as the LMS can change in between.
- It looks into videos, PDFs, Word files and slide decks too. In a zip that was packed again by another
  program these can be compressed. They are then checked for damage here, but what they are is only looked
  at when the draft is made. The page says so, and in the API `uploadsLater` is `true`.
- `POST /courses/import/check?key=<uuid>` takes the key of the import to come. If the course of that key
  was made already, the company needs no room for it any more.
- Nothing is made, and the LMS keeps nothing of the file. To make the draft the browser sends it again.
- A company that has all its course categories is told when the draft is made, not before.

## Bringing it in

- **It makes a new draft.** It never changes a course that is there, and nobody is enrolled.
- **Once per `key`.** `POST /courses/import?key=<uuid>` can be sent again when its answer was lost: it
  answers with the course that was made the first time, however it was changed since. If that course was
  deleted, the answer is `409` with `conflict`. Without a key, each file that is sent makes a course.
- **All of it or nothing.** If something in the file is wrong, or the company has no room for it,
  nothing stays.
- Everything in it is checked as if it came from the pages of the LMS: addresses, pages, pictures,
  captions, videos, files and packages. A video may be as large as one that is uploaded
  (`VIDEO_MAX_BYTES`), and so may a PDF, Word file or slide deck (`LESSON_FILE_MAX_MB`).
- What a PDF, Word file or slide deck is, is read from its contents, as for an upload. Its name in the
  zip does not decide it. Anything else, a file with macros too, is refused.
- When something is refused, the answer says in which lesson, folder or file it is.
- It counts towards what the company may store.
- A company can have up to 200 course categories. A file that would bring another one is refused with `409` and
  `company_categories_limit`. The categories of deleted courses count until those are gone for good.

## From Moodle

The backup of a Moodle course (`.mbz`) becomes a new draft. Make it in Moodle with **Backup** in the
course, without enrolled users: learners and their results are never read. Older backups that are a zip
work too. The type of the body is `application/vnd.moodle.backup`.

| In Moodle                                 | Here                                                 |
| ----------------------------------------- | ---------------------------------------------------- |
| Section                                   | Module. Its summary is the first lesson, as a page   |
| Page, text and media area                 | Written lesson, with its PNG, JPEG and WebP pictures |
| URL                                       | Link                                                 |
| File: PDF, Word, PowerPoint, MP4 and WebM | Lesson with that file                                |
| Hidden section or activity                | Hidden module or lesson                              |

Everything else is left out and named: quizzes, forums, assignments, SCORM packages and other
activities, files of other types, sound and video inside a page, and who could open something and when.
The page lists it by why, and the API answers it in `leftOut`: `count` says how many there are, and
`first` names up to 200.

- The text of a page is rebuilt from what a page here can hold. Scripts, styles and forms are never
  taken over. Links and frames have to go to web pages.
- A hidden section and what is in it: only what was hidden by itself is still hidden once the module is
  shown.
- A section inside a section comes at the end of the course, as Moodle counts it after the others.
- A backup may list up to 500 sections and 2,000 activities, each once. What has no room in a course
  here is left out and named.
- A picture over 600 KB is made smaller, for up to 100 pictures in a course.
- `key` works as for a course file, and so do the checks, the room of the company and the audit log.
- The backup may be up to **512 MiB once unpacked**, with 20,000 files. What describes the course in it
  may be 4 MiB for each file and 32 MiB in all. An activity with a larger file, such as a page with
  many pictures pasted into its text, is left out and named. A backup with links in it, or with names
  that lead out of it, is refused.

## Files the LMS makes by itself

Off until someone with `platform.manage` turns it on in **Settings > Course backups**: weekly or monthly,
with 1 to 12 files to keep of each course.

- Each one is the same file as the download, so learners and their records are never in it.
- They are in the video storage of the LMS, under `course-backups/<organisation>/<file>`, and count
  towards what the company may store. They are never public.
- When a course has as many as are kept, its next file replaces the oldest automatic one of that course.
  Nothing else is ever removed by itself. A lower number counts from the next new file of each course.
- A course that did not change gets no second file. What a lesson opens in an outside tool is sealed anew
  for each file, so it is compared as it is before that.
- A full company still gets a new file when it takes the place of an old one and is no larger.
- A course made after a round began gets its first file in the next round.
- Turning it off keeps the files. So does deleting a course, for good too: the list then says so.
- An admin can delete one file, after a question. It is in the audit log. Storage has it until the next
  run of the job, within 15 minutes.
- **Restore** makes a new draft by the rules of [Bringing it in](#bringing-it-in), once per `key`.
  It never changes the course that is there. Downloading and restoring need `courses.manage`, and a
  download is in the audit log.
- The choice and the files stay behind when a company moves to another server.

| Route                                                                   | Access            |
| ----------------------------------------------------------------------- | ----------------- |
| `GET`, `PUT /course-backups/settings`                                   | `platform.manage` |
| `GET /course-backups`, `DELETE /course-backups/:id`                     | `platform.manage` |
| `GET /course-backups/:id/file`, `POST /course-backups/:id/restore?key=` | `courses.manage`  |

See [background jobs](background-jobs.md) for how it runs.

## Limits

- **512 MiB** for one file, with 20,000 files and 20,000 folders in it. A course that would be larger is
  refused before the download starts.
- **20 MiB** for the manifests of all its packages (`imsmanifest.xml` and `cmi5.xml`) together, and 20 MiB
  for all that its lessons keep of them: the title and the address, the settings of a SCORM lesson, or the
  whole structure of a cmi5 course. Lessons that play the same package each keep their own.
- **200,000 files** in the lists of all lessons, with 20 MiB of names. Each lesson has a list of all the
  files of its package.
- **50,000 values** in `course.json` and in each page, all lists and objects counted together. No course
  that the LMS makes comes near it.
- The packages are not compressed, so the file can be larger than the packages that were uploaded.
- A file from a newer version of the LMS is refused. Files from older versions are taken. A file
  says no newer version than its course needs (see [below](#the-format)), so an older LMS takes what it can.

## The format

It is a plain zip, which programs for zip files open. One that reads a zip as a stream, without the list
at its end, cannot: `jar x` of Java, for example. `course.json` says what the course is, and names the
other files:

| Where         | What                                                             |
| ------------- | ---------------------------------------------------------------- |
| `course.json` | The course, its modules and lessons, with `format` and `version` |
| `pictures/`   | The picture of the course, and those in pages                    |
| `pages/`      | Each written page, as JSON                                       |
| `videos/`     | Each uploaded video, and its captions as `.vtt`                  |
| `files/`      | Each PDF, Word file and slide deck that is a lesson              |
| `packages/1/` | The files of each SCORM or cmi5 package                          |

A SCORM lesson names the file its package opens (`launch`) and its item in the manifest (`identifier`).
Without `identifier`, lessons with the same `launch` are taken in the order of the manifest.

Lessons can name the same video. They then have to give it the same name and the same captions, as these
are kept with the video; how much of it someone has to watch is up to each lesson. Lessons can share a
PDF, Word file or slide deck too, and then have to give it the same name.

When an author puts a SCORM package inside a written lesson, the same lesson also names its
`page` in `pages/`. This keeps the text and pictures around the activity.

The LMS writes the lowest version that says what the course has, so that older installations can ask for
an update. Version 2 has a SCORM package inside a written lesson. Version 3 has an uploaded video as a
lesson of a module. Version 4 has a PDF, Word file or slide deck as a lesson. Version 5 has a SCORM
package that says which lessons to finish first. Version 6 has an optional lesson. Version 7 has a
hidden lesson or module. Version 8 has a day that a lesson or a module opens. Version 9 has a lesson with
several files. Version 10 has a classroom session, with its dates to come and nobody who signed up. Version 11 has such a date in the
[meeting room](online-meetings.md). Version 12 has a lesson of questions. Version 13 has a
collection: its form and settings, never what people added to it. Version 14 has what comes before a
lesson or a module; it names them by their number in the course, from 1.
Version 16 has a text between lessons. Version 17 has an assignment. Version 18 has a poll. Version 19 has
an assignment to which learners can add files. Version 20 has an assignment that other learners review.
Version 21 says how learners see the lessons (`outlineLayout`), for a course where an author chose
something other than the list of modules. What learners handed in is never in it. Other courses still use
version 1. Every version up to 21 can be imported.

Questions that a lesson has chosen are in the file with their right answers, and go into the question
bank of the LMS that imports it. For a lesson that takes questions of a category, the file has only the
name of the category: write questions under that name after the import.

A file in which every lesson is optional is refused. When the only required lesson opened an outside tool
that is left out, the draft is made and the answer names the tool. Make another lesson required before you
publish.

A file may be unpacked, changed and packed again, as long as `course.json` names every file that is in
it.
