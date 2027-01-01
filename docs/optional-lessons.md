# Lesson counts and course completion

Only required lessons count toward progress. Optional attempts still record completion, time and activity. File names below omit extensions.

A hidden lesson, or any lesson in a hidden module, does not count and does not exist for learners. `items/shown` is the one rule for both; every learner query uses it. Hiding goes through the same save as `optional`, so it can finish a course in the same way. Nothing a learner did is deleted.

A text between lessons is no lesson. It is stored as `text_above` of the lesson after it, or as `text_below` of the module when it comes last, so no count, order or report can see it. It is plain text of up to 1,000 characters. It moves, hides and comes back with its lesson.

## When a lesson opens

A lesson or a module can open on a fixed day and time (`opens_at`), or some days after the learner starts the course (`opens_after_days`, 0 to 730). A day has to be between the years 2000 and 2999. With a date on both, the later one counts. `items/opening` is the one rule for it; every place that opens or reads a lesson for a learner uses it beside `items/shown`.

- A closed lesson stays in its place and still counts as required, so nobody finishes the course before it opens. It answers `opens_after`, as a lesson does that waits for another one, and `opensAfter.opensAt` says when. An uploaded video that is playing at that moment gets the same answer with its next address.
- In a course that opens in order, a lesson needs its turn and its date. The ones behind a closed lesson give its date.
- Days are 24 hours each, counted from the enrollment (`enrolments.created_at`). A course that is taken again for a new certificate keeps its enrollment, so its days are still counted from the first time.
- A date that is moved later closes the lesson again, also for somebody who opened it. What they saved is kept. A lesson that is open in a browser at that moment cannot save any more until it opens again.
- Course previews open everything and show the date for somebody who starts now.
- A copy of a course and a course file keep both kinds. The copied course says so when it has fixed dates.
- Modules and lessons taken from another course keep theirs. A lesson taken without its module, and without a date of its own, takes the date of the module.
- The API has one field, `opens`: `{ "at": "2027-01-05T14:00:00Z" }` or `{ "afterDays": 7 }`. Left out of a save, it stays as it is. `null` takes it away.

### What comes first

A lesson or a module can also wait for other things of the same course (`opens_when`): a finished lesson, a finished module, or a score of at least N percent in a lesson that gives one. With more than one, all of them or any of them. It works beside a date, and what a lesson and its module ask for must both be met. `items/opens-when` is the one rule, and `items/opening` joins it to the date.

- A learner reads what opens the lesson, in its place: `opensAfter` names the lesson, or says the rest in `condition`. The lesson still counts as required.
- Who started a lesson keeps it open, whatever is asked for later.
- A score counts once the attempt is over: a SCORM package that is completed, passed or failed, a cmi5 `passed` or `failed`, a fully graded LTI score. A lesson of questions counts with its best try.
- cmi5 content that is passed, or done where it does not have to be passed, is never scored again, and who passed questions gets no more tries. So that is always enough, whatever score is asked for (`items/score`). Nobody is kept out by a score they cannot improve.
- A condition asks for nothing when what it names was removed, is hidden, gives no score, or is a module without a required lesson. The author sees that in the list.
- A save in which something would wait for itself is refused (409, `opens`), also over several lessons. Hidden lessons count in that check, because they can be shown again. A removed lesson that comes back and would close such a circle loses its conditions.
- A condition in the other direction to the course order lifts that order until the learner can go on, as a SCORM prerequisite does.
- A copy of a course keeps the conditions, on its own lessons. Lessons copied into another course keep those on what was copied with them. In a course file they name lessons and modules by their number.
- In the API they are in `opens.when`, for example `{ "when": { "match": "all", "conditions": [{ "lesson": "<id>", "percent": 80 }] } }`, alone or beside `at` or `afterDays`. What is sent in `opens` replaces all of it: a client that sends only a date removes the conditions. Left out, `opens` stays as it is.

### For some people

A lesson or a module can open for some people only (`opens_for`): who is in a group, or who has something in one of the company's own fields. That is a choice of a list, or the same text. With more than one, all of them or any of them. `items/for-people` is the one rule, and `items/opening` joins it to the date and to what comes first. What a lesson and its module ask for must both be met.

- Everyone else sees the lesson in its place, closed, with "Opens for some people". Nobody is told which group or field that is.
- For them it is as an optional lesson: it does not count for the course, and no other lesson waits for it.
- Who started a lesson keeps it, also after they leave the group.
- A group, a field or a choice that was removed asks for nothing. The author sees that in the list. When nothing is left, the lesson is for everyone again.
- In the API it is `opensFor`, beside `opens`: `{ "match": "any", "conditions": [{ "group": "<id>" }, { "field": "<id>", "is": "<id of a choice, or text>" }] }`. Left out, it stays as it is. Null removes it.
- An author reads the groups with `people.read`, and the fields that `GET /own-fields` gives them. Of a rule with anything else in it they only read `"hidden": true`, and cannot change it (409, `opensFor`).
- A copy of a course keeps it. A lesson copied into another course without its module keeps both rules. When they do not fit in one, as with "any of these" in one of them, the copy is refused (409, `opensFor`) and the whole module can be copied.
- A lesson that is taken out keeps the rule of its module too, for when it is restored. When the two do not fit in one, it comes back hidden, with its own rule, until an author shows it.
- A course file does not have it: groups and fields are of one company. The page says so when a course is made from a file or a backup.
- The list to choose from has the first 2,000 groups by name, and says when there are more.
- When somebody joins or leaves a group, or a field of theirs changes, their progress is counted again with the next thing they do in the course. Without that, the `course-places` job does it: every minute it goes through the next 2,000 learners who still have such a course and are taking it. Who lost it, or whose access has ended, is counted again when they have it back. Who finished the course stays finished.
- The settings warn an author when no other required lesson is for everyone: some people then have nothing that they have to do, and cannot finish the course.

## Database

Under `packages/db/src/courses`

- `items/total` calculates progress and records first completion. `modules/{save,publish,lessons,packages}` call `settleCourse` after edits, including deletions. Existing completions keep their date.
- `items/launch`, `launch`, `launch-result`, `attempt-state`, `progress`, `content-result`, `scorm/session` and `../lti/{scores,tool-results}` handle attempts. `completion-mark` and `mark-read` handle manual marks.
- `items/outline` and `my-course` count required lessons. `items/in-order` counts open optional work only when a required lesson needs it. `../lesson-search/searched` and `../videos/{watchable,captions}` follow the same order. `scorm/order` enforces package prerequisites.
- `modules/{refusals,values}` check saves and publication. `modules/restore` checks the lesson alone and keeps its optional setting.
- `modules/read` and `deleted-list` report required lessons in `moduleCounts.items` and optional lessons in `moduleCounts.optional` when present. `file/{read,write}` supply course file counts.
- `lists`, `active-course`, `my-summary`, `counted-as`, `due`, `due-courses`, `progress-counts`, `learner-status`, `enrolment-page`, `enrolments`, `learner-rows`, `learners-file`, `learners-of-all` and `survey/mine` use course status. `lesson-report`, `lesson-history` and `scores` retain individual results.

Other readers under `packages/db/src`

- `overview/{daily,learning,units}`, `people/summary`, `learning-paths/{mine,standing,report}`, `enrolment-rules/{after-course,dry-run}` and `person-data/learning-tables`.
- `course-emails/letter` and `due-reminders/{letter,look,weekly,manager-letter}`.

In `packages/db/migrations`, 0074 uses `course_emails_added` and `course_emails_restored` on enrollment insert and restore. In 0082, `enrolment_rule_matches` and `enrolment_rules_enrol` use stored completion. No SQL trigger counts lessons. In 0115, `course_certificates_on_completion` issues a certificate when a stored completion is set, so making a lesson optional can finish the course for a learner and award one.

## API and exports

Under `apps/api/src`

- `routes/{course-answers,course-shapes,course-for-assistants,course-preview,my-outline,learning}` and `course-file/{describe,check-course,import,new-course}`.
- `routes/{progress-report,progress-summary,progress-tools,lesson-report,lesson-history,my-paths,path-shapes,path-reports}`, `progress/{learners-page,learners-csv,learners-file}` and `person-data/sections`.
- `certificates/pdf` checks the award date and withdrawal status.

## Screens

Under `apps/web/app/(learner)`

- `_course/{AfterItem,AfterCourse,CourseView}` check completion before showing a certificate or feedback questions. Both remain available on optional lessons once all required lessons are done.
- `_course/{outline-model,Curriculum,CurriculumRow,ItemView,AfterItem,CourseView,use-course,use-item}`, `_courses/{course-row,path-groups}`, `_home/{active-course,course-cards,home-modules}`, `_learning/{model,from-outline,open-first}` and `_preview/progress`.
- `_themes/atlas/{BoardCard,Course,CourseCard,LessonBar,Modules}`, `_themes/paper/{CourseAbout,Curriculum,course-status}` and `_themes/studio/{Course,CourseRow,course-status}`.

Under `apps/web/app/admin/(shell)`

- `courses/_copy/courses` and `courses/_outline/DetailsCard` show the total and how many lessons are optional.
- `courses/_outline/{Curriculum,course-modules}`, `courses/_course/{model,CoursePanel,SavedOutline,LiveScreen}`, `courses/_deleted/DeletedRows`, `courses/_file/Made` and `courses/_learners/{LearnerDialog,LessonHistory,model}`.
- `analytics/export/rows`, `analytics/[id]/export/export-learners` and `analytics/learners/export/export-all-learners`.

The browser fixtures use `e2e/mock-api/{admin-modules,course-preview,learning,lesson-order,my-summary,outline,learner-routes}`. Storage limits, search, upload sizes and row positions still include every lesson.
