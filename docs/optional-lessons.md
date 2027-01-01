# Lesson counts and course completion

Only required lessons count toward progress. Optional attempts still record completion, time and activity. File names below omit extensions.

A hidden lesson, or any lesson in a hidden module, does not count and does not exist for learners. `items/shown` is the one rule for both; every learner query uses it. Hiding goes through the same save as `optional`, so it can finish a course in the same way. Nothing a learner did is deleted.

A text between lessons is no lesson. It is stored as `text_above` of the lesson after it, or as `text_below` of the module when it comes last, so no count, order or report can see it. It is plain text of up to 1,000 characters. It moves, hides and comes back with its lesson.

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
