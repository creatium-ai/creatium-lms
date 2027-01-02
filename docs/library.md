# The library

The library holds content you want to use in more than one course. You add an item once, then pick
it from the library each time you build a course. Admins and authors can use it.

Open **Admin > Courses** and choose the **Library** tab.

## Add an item

1. Choose **Add to library**.
2. Choose the type, and give the link and a title. A description is optional.
3. Choose **Add to library** in the popup. The new item comes first in the list.

| Type     | What to give                                           | Can be part of a course now |
| -------- | ------------------------------------------------------ | --------------------------- |
| Web page | The address of the page or PDF, or an embed code       | Yes                         |
| Video    | The address of the video file, and how long it is      | Yes                         |
| File     | A PDF, Word file or slide deck from your computer      | Yes                         |
| Coach    | The address of the coach's server, and its ID there    | Not yet                     |
| Roleplay | The address of the roleplay's server, and its ID there | Not yet                     |

### PDFs, Word files and slides

You can upload a **PDF**, a **Word file** (`.docx`) or a **PowerPoint file** (`.pptx`) as a lesson, in the
library or straight in a course. The largest is 100 MB, unless your IT team set another limit.

- A PDF opens in the course page. Learners save a Word file or slides, and open them on their own
  computer.
- The lesson is done when the learner chooses **I have finished**.
- What a file is, is read from the file and not from its name. Word files and slides
  with macros or a password, and old `.doc` and `.ppt` files, are refused. Save an old file as `.docx`,
  `.pptx` or PDF first.
- A PDF that asks for a password to open is not refused, and learners can't read it without that
  password. Save it without one before you upload it.
- To put in a newer version, upload it in the lesson. People who were done stay done.
- A file can take the place of a written page. If someone changes the page after you uploaded the file,
  nothing is saved: look at the page, and upload the file again if you still want it there.

A file is stored once, however many lessons have it: a course that takes it from the library, and a
copy of a course, share it. It is removed a day after the last lesson and the last library item let it
go. An item you archive keeps its file.

### Lessons on another site

A link can be more than a page. Paste its address or its embed code (`<iframe ...>`), then:

- **What is it?** names it for learners: a video, an assessment, a roleplay, a coach or a simulation.
- **Show inside the course page** plays it in a frame there. Off, it opens in a new tab. An embed code
  turns it on. It needs an address that starts with `https://`. A YouTube link plays in YouTube's
  player.
- **Can use the microphone and camera** is asked of a roleplay, a coach and a simulation shown inside
  the course page. It is off until you turn it on, so do that only for a site you trust: the browser
  does not ask the learner again for each site.

Only the address is kept from an embed code. Some sites refuse to be shown inside another page.
Learners always have an **Open it in a new tab** link below the frame for those.

The LMS can't see into another site. A lesson inside the course page is done when the learner chooses
**I have finished**. One in a new tab can also be done as soon as they open it, as you set it in the
course.

A video file can go in without its length. A course with that video can't be published until you add
the length in the course.

The address of a YouTube or Vimeo page is not a video file. The form says so, and **Make it a link**
changes it to a link and keeps what you typed.

A video you **upload** is in the list too, with the videos. It is a course of its own, so choosing it
opens that course, where you publish it, assign it, add captions and replace the file. You can also
add it to another course, as a lesson in a module. Both then play the same stored file, which takes
up room once and stays until nothing plays it. Replacing the file in one of them does not change the
other.

You upload SCORM and cmi5 packages to the course that uses them. The library can keep them too, once
the person who runs the server turns that on (`LIBRARY_PACKAGES`). **Add to library** then offers
**SCORM or cmi5 package**, and in a course you choose **SCORM or cmi5**, then **Choose from the
library**. The library keeps the package once. Each course has lessons of its own that play it.

A SCORM package with several lessons goes into a module: each lesson is added on its own, and each
folder at the top of the package becomes a module. Lessons the package marks as hidden are left out,
and you are told so. Uploading the course again adds new lessons and leaves the old ones as they are.

A link in a lesson can open another site in place of the lesson, if that site allows it. Many do not,
so a link that opens a new tab is the safer choice.

## Use an item in a course

1. In the course's content, choose **Add item**. The popup opens on **From library**.
2. Search for the item and choose **Add**. The popup stays open, so you can add more.
3. Choose **Done**, then save the course.

If an item was archived after you picked it, the save is refused and names it. Take the item out of
the course and save again.

The popup shows only what can be part of a course, so coaches and roleplays are not in it yet.

A video for one course only does not have to go through the library: upload it to a module of the
course, and it becomes a new lesson at the end.

## What happens when an item changes

The Library page counts the courses that still have an item as it was. A lesson with another address,
label, place to open or rule for when it is done is the course's own, and is no longer counted.

The course gets its own copy. A later change in the library does not change a course that people
are taking. The same goes the other way: a change you make in the course stays in that course.

Over the API, an item can name the page of a lesson, or that of another item. It gets a copy, too, so
`pageId` in the answer is that of the copy. Writing on in one place does not change the other.

## Change or archive an item

Open the menu on an item's card.

- **Edit** changes its title, its description and what it opens.
- **Archive** puts it away. It is no longer offered, and courses that have it keep it.

To see what is archived, change **Available** next to the search to **Archived**. **Restore** in the menu there
brings an item back. An uploaded video has no menu: it is changed as the course it is.

The API does the same with `PATCH /library-items/{id}`, `POST /library-items/{id}/archive` and
`POST /library-items/{id}/restore`. They need the `courses.manage` permission, as the page does.

Two people can have the same item open. The page sends `seenUpdatedAt`, the item's `updatedAt` as it
was read, and the API answers 409 `conflict` and saves nothing when the item has changed since. The
field is optional: without it the change is applied as before.

After such a refusal the page reads the item with `GET /library-items/{id}` and puts it in the form:
what the person changed stays, the rest is as the other one saved it, and a field both changed is
named with the other value. Nothing is saved until the person presses Save again.

The audit log records each item that is added, changed, archived or restored, and each file that is
uploaded or refused.

With the API, send the file itself to `POST /lesson-files?fileName=...` as `application/octet-stream`,
with its size in `Content-Length`. Name the `fileId` of the answer in the `content` of an item within a
day: `{ "kind": "file", "fileId": "..." }`. `GET /lesson-files/{fileId}/file` gives the file back.

## Several files in one lesson

A lesson of a course can hold up to 20 files. Open the menu of a file lesson and choose **Add more files**.
Learners see the files in the order you give them, and open or download each one. Such a lesson is done
as soon as the learner opens it. With one file it is done when the learner says so, and so it is for
somebody who had it open when the second file came.

Over the API the others go in `moreFileIds`: `{ "kind": "file", "fileId": "...", "moreFileIds": ["..."] }`.
Left out, they stay as they are while `fileId` is the same. An empty list takes them out. An item of the
library has one file.
