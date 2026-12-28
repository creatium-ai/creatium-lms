# A course as a file

A course can be downloaded as one zip file and brought in again: in the same LMS, or in another one.
It is for keeping a copy of one course, and for taking it along. To save the whole LMS, make a
[backup](backup.md).

Both need the permission to manage courses (`courses.manage`), and both are in the
[audit log](audit-log.md): who did it, and how many modules and items it was.

| What                      | In the API                                                  |
| ------------------------- | ----------------------------------------------------------- |
| Download a course         | `GET /courses/{id}/export`, answers `application/zip`       |
| Make a course from a file | `POST /courses/import`, takes the zip as the request's body |

## What is in it

- The name, description, learning objectives, category and picture.
- The modules and lessons in their order, and whether they open in that order, with their pages, pictures and links.
- SCORM and cmi5 packages, in the version that is played now.
- An uploaded video, with its captions and the name of its file.

**Addresses are in it as the author typed them.** If the address of a link has a key or a password in
it, so has the file. Give the file only to people who may see that.

## Books in written lessons

In a draft, open the page editor and choose **Make a book**. The page becomes the first chapter.
Choose **Add chapter**, edit its title and write as usual. Select a chapter to move it up or down
or drag its handle. **Make subchapter** puts it under the preceding chapter. A chapter with children
moves with them. Promote or move its children before making it a subchapter.

Readers can choose a title in **Contents** or use **Previous** and **Next**.
Left Arrow goes back and Right Arrow goes forward, without modifiers, outside controls that use
those keys. Copy the address after turning to link to that chapter. A missing chapter opens the first.
Readers confirm completion at the end. The whole book counts as one lesson.

The file keeps the chapter order, titles and pictures in the page JSON. Its optional `book` index
(version 1) gives each chapter a stable ID, a level (1 or 2) and the zero-based position of its
title heading. Use an LMS version that supports books to open or import one. A book holds up to
100 entries with titles of up to 200 characters. All chapters together share the page limits of
200,000 JSON characters, 50 pictures, 20 videos and 10 embeds. Books cannot include SCORM packages.

## What is not

- Learners, their progress and scores, who the course is assigned to, and due dates.
- Who made the course, and when. The file has no names of people and no ids of the LMS.
- What a coach or roleplay may read about a learner. It is decided for each course.
- Older versions of a package, and lessons that were taken out.
- The link of a lesson to its item in the library. The lesson comes along with what it opens, and is on
  its own from then on: later changes to the item do not reach it.
- Lessons that open an outside tool (LTI). A tool is registered in each LMS, so the new course does not
  have them. The API names each in `toolsLeftOut`, with its module, so that someone can add them again.

## Bringing it in

- **It makes a new draft.** It never changes a course that is there, and nobody is enrolled.
- **Once per `key`.** `POST /courses/import?key=<uuid>` can be sent again when its answer was lost: it
  answers with the course that was made the first time, however it was changed since. If that course was
  deleted, the answer is `409` with `conflict`. Without a key, each file that is sent makes a course.
- **All of it or nothing.** If something in the file is wrong, or the company has no room for it,
  nothing stays.
- Everything in it is checked as if it came from the pages of the LMS: addresses, pages, pictures,
  captions, videos and packages. A video may be as large as one that is uploaded (`VIDEO_MAX_BYTES`).
- When something is refused, the answer says in which lesson, folder or file it is.
- It counts towards what the company may store.
- A company can have up to 200 course categories. A file that would bring another one is refused with `409` and
  `company_categories_limit`. The categories of deleted courses count until those are gone for good.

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
- A file from a newer version of the LMS is refused. Files from older versions are taken.

## The format

It is a plain zip, which programs for zip files open. One that reads a zip as a stream, without the list
at its end, cannot: `jar x` of Java, for example. `course.json` says what the course is, and names the
other files:

| Where         | What                                                             |
| ------------- | ---------------------------------------------------------------- |
| `course.json` | The course, its modules and lessons, with `format` and `version` |
| `pictures/`   | The picture of the course, and those in pages                    |
| `pages/`      | Each written page, as JSON                                       |
| `videos/`     | The uploaded video, and captions as `.vtt`                       |
| `packages/1/` | The files of each SCORM or cmi5 package                          |

A SCORM lesson names the file its package opens (`launch`) and its item in the manifest (`identifier`).
Without `identifier`, lessons with the same `launch` are taken in the order of the manifest.

When an author puts a SCORM package inside a written lesson, the same lesson also names its
`page` in `pages/`. This keeps the text and pictures around the activity. The LMS exports these
courses as version 2 so older installations can ask for an update. Other courses still use
version 1. Both versions can be imported.

A file may be unpacked, changed and packed again, as long as `course.json` names every file that is in
it.
