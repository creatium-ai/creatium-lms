# Videos and packages

Upload videos, documents and courses made in other tools. They are kept in your own file store.

## Videos

You can upload a video in two places:

- **Library**: choose **Add to library**, then **Upload a video**. It is assigned on its own, and you can add it to any course.
- **A module of a course**: the video becomes a new lesson at the end of the module, named after the file. You can also upload a video in place of what a lesson has now.

- Use **MP4 (H.264)** or **WebM**. Export a `.mov` file as MP4 first.
- An upload can pause and carry on. What was sent is kept for 24 hours.
- The largest file is 20 GiB, unless you change `VIDEO_MAX_BYTES`.
- A video used in several courses is stored once. It is removed when nothing uses it any more.
- When you replace a video, people in the middle of it start the new one from the beginning. People who finished stay finished.

If your own proxy sits in front of the LMS, let it take uploads of 9 MB at a time. For nginx:

```text
client_max_body_size 9m;
proxy_request_buffering off;
proxy_buffering off;
```

## PDFs, Word files and slides

Upload a PDF, a Word file (`.docx`) or a PowerPoint file (`.pptx`) as a lesson, in the library or in a module.

- A PDF opens in the course page. Learners save a Word file or slides and open them on their own computer.
- The lesson is done when the learner says so.
- The largest file is 100 MB, unless you change `LESSON_FILE_MAX_MB`. Let your proxy take uploads that large.
- Word and PowerPoint files with macros or a password are refused, and so are old `.doc` and `.ppt` files. Save those as `.docx`, `.pptx` or PDF first.
- A PDF that asks for a password is not refused, but learners can't open it without that password. Save it without one first.

A file no lesson uses is removed after a day.

## SCORM and cmi5

Upload a zip for SCORM 1.2, SCORM 2004, cmi5 or IMS content, or an `.h5p` file, up to 512 MB. These work on your own computer right away. On a real domain, set up their own address first.

1. Pick a separate domain, not a part of your LMS address. A package is a web page with scripts, and this keeps it away from the LMS.
2. Point `*.lms-content.example.net` at the API, with a wildcard certificate.
3. Add both addresses to the settings and start the LMS again.

```dotenv
SCORM_CONTENT_ORIGIN=https://*.lms-content.example.net
LMS_WEB_URL=https://lms.example.com
```

4. Let your proxy take uploads of 512 MB on the API and the web app.

Without a wildcard certificate you can use one plain name. All packages then share it, so do that only when you trust everyone whose packages you upload.

### Packages with several lessons

A SCORM package can hold a whole course. Add it to a module, and every lesson in it becomes a lesson of its own, with its own progress and score. Lessons at the top of the package go in that module. Each folder at the top becomes a new module after it.

- Uploading the course again adds new lessons and leaves the old ones as they are. Remove the old ones yourself, or replace one lesson with a package that holds just that lesson.
- Lessons the package marks as hidden are left out, and you are told so.
- Rules about the order of lessons are not followed. Learners can open them in any order.
- A module holds up to 100 lessons, and a course up to 200 lessons and 50 modules.
- A cmi5 package can hold one lesson.

### Content packages

An IMS content package holds pages and a menu, and nothing in it reports. Upload it the same way. It becomes one lesson that opens with its menu. The lesson is done when a learner opens it, and it never has a score.

- Files of SCORM stay SCORM: the LMS looks at what the package says it is.
- Common Cartridge files and tests inside a package are not supported.

### Interactive content (H5P)

An `.h5p` file holds one piece of interactive content, such as a quiz or an interactive video. Upload it the same way. It becomes one lesson.

- The lesson is done when the content says it is completed. Content that never says so, such as plain text or an image, is done when a learner opens it.
- A score is kept like the score of any other lesson. It never changes a skill level.
- Each time a learner opens the lesson, the content starts from the beginning. What was completed stays completed.
- Download the `.h5p` file with its libraries in it. A file without them is refused.
- Keep pictures, sound and video inside the file. The player loads nothing from other sites, so a YouTube video in an interactive video does not play.
- You can't make or change H5P content in the LMS. Do that in your H5P tool, then replace the package.

## Replace a package

People in the middle of the course finish on the package they started with. Everyone else gets the new one.
