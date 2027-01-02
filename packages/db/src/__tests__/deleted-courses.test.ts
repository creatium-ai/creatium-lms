import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findingsIn, sourcesIn } from './course-reads.js';

// A deleted course is kept for a month, and nobody may find it. So every statement that reads or
// changes courses, or what hangs from them, has `notDeleted`, or goes through an enrolment, which
// a deleted course never has. The others are here, each with the reason why it needs neither.
const NEEDS_NEITHER: Record<string, string[]> = {
  'the caller holds the course, and found it with the condition': [
    'courses/copy/contents.ts itemsIn',
    'courses/copy/contents.ts modulesIn',
    'courses/copy/contents.ts packageNow',
    'courses/course-grades.ts writePolicy',
    'courses/cover.ts dropPicture',
    'courses/cover.ts removeCoursePicture',
    'courses/delete.ts deleteCourse',
    'courses/file/lesson-files.ts lessonFilesOf',
    'courses/modules/lessons.ts addModules',
    'courses/modules/lessons.ts noRoom',
    'courses/modules/lessons.ts placeLessons',
    // saveInto builds the plan from the items in the course locked by holdForItems.
    'courses/modules/own-packages.ts packageRefusal',
    'courses/modules/own-pages.ts withOwnPages',
    'courses/modules/publish.ts publishModules',
    'courses/modules/restore.ts dropCircle',
    'courses/modules/restore.ts lastModule',
    'courses/modules/restore.ts putBack',
    'courses/modules/restore.ts removedItem',
    'courses/modules/revision.ts nextRevision',
    'courses/groups/sets.ts requireUnused',
    'courses/modules/room.ts roomIn',
    'courses/modules/totals.ts moduleTotals',
    'courses/modules/write.ts divide',
    'courses/modules/write.ts removeItems',
    'courses/modules/write.ts writePlan',
    'courses/people-rules/taken-out.ts keepRules',
    'courses/people-rules/taken-out.ts rulesToKeep',
    'courses/sessions/gone.ts cancelDatesOf',
    'courses/cmi5/packages.ts nextVersion',
    'courses/scorm/insert.ts nextVersion',
    'lesson-files/page-since.ts isWrittenSince',
    'lesson-pages/change.ts savePage',
    'lesson-pages/change.ts rewrite',
    'lesson-pages/versions.ts beforeSave',
    'lesson-pages/versions.ts finishVersion',
    'lesson-pages/copy.ts copyHeld',
    'videos/attach.ts attachToCourse',
    'videos/held.ts contentHeld',
    'videos/held.ts holdVideoOf',
    'videos/held.ts newestPackage',
    'videos/held.ts pageAsWritten',
  ],
  'the hand-in was found, or the course held and looked at, with the condition': [
    'courses/peer-reviews/settle.ts completeIfDone',
    'courses/peer-reviews/settle.ts countReviews',
    'courses/peer-reviews/taking.ts holdItem',
    'courses/peer-reviews/trainer.ts peersOf',
  ],
  'ofOrganisation checks the page in the same query': [
    'lesson-pages/versions.ts findPageVersion',
    'lesson-pages/versions.ts pageVersions',
  ],
  'the caller holds the course or library item giving up the page': [
    'lesson-pages/copy.ts replacePage',
  ],
  'it reads nothing, and its callers looked for the pages before': [
    'lesson-pages/hold.ts holdPages',
  ],
  'it looks for the course first, with the condition': [
    'courses/grade-corrections/rows.ts isOpenWork',
    'courses/modules/removed.ts listRemovedItems',
  ],
  'the destination is held and checked by holdForItems before writing an attachment': [
    'library/attach-package.ts attachEntries',
  ],
  'the package belongs to a library item, independently of any course': [
    'library/attach-package.ts entriesOf',
    'library/read.ts madeWithH5p',
  ],
  'its callers found the courses with the condition, or just brought them back': [
    'courses/scorm/h5p-courses.ts coursesOfH5p',
  ],
  'part of a launch, which holds the course and needs an enrolment': [
    'courses/attempt-content.ts AN_ITEM',
    'courses/attempt-content.ts THE_COURSE',
    // A package by its id, from the launch or from a session that is open.
    'courses/cmi5/course.ts reading',
    'courses/cmi5/launch.ts begun',
    'courses/cmi5/launch.ts newestPackage',
    'courses/items/launch.ts findItem',
    'courses/items/launch.ts writeAttempt',
    // An answer: the poll of an attempt in an enrolment, once its course is held.
    'courses/poll/answer.ts heldPoll',
    'courses/scorm/launch.ts keptData',
    'courses/scorm/launch.ts newestPackage',
  ],
  'the preview, once it found the lesson in a course with the condition': [
    'courses/preview/course.ts lessonsAtCreatium',
    'courses/preview/course.ts lessonsOnOtherSites',
    'courses/preview/packages.ts previewCmi5File',
    'courses/preview/packages.ts previewCmi5Package',
    'courses/preview/packages.ts previewScormFile',
    'courses/preview/packages.ts previewScormPackage',
  ],
  'the caller holds the course, or looked for it with the condition': [
    'courses/items/total.ts requiredOf',
  ],
  'part of a read of an enrolment, or after one': [
    // Before a launch or an outline, and it only says which kinds of rules there are.
    'courses/items/rules-in.ts rulesIn',
    'courses/due.ts dueOfEnrolmentAt',
    'courses/item-counts.ts itemCounts',
    'courses/wiki/mine.ts findMyWiki',
    'courses/wiki/mine.ts findMyWikiDate',
    'courses/wiki/mine.ts findMyWikiPicture',
    // A mark by hand looks for the enrolment first.
    'courses/items/lesson-mark-rows.ts findLesson',
    // The preview reads it without an enrolment, once it found the course with the condition.
    'courses/items/outline.ts rowsOf',
    // findMyCourse checks the course, enrolment and availability before reading the item.
    'lesson-pages/mine.ts findMyItemPage',
    'lesson-pages/pictures.ts findMyLessonPicture',
    'lesson-search/search.ts found',
  ],
  'part of a condition on a lesson, in a statement that finds its course itself': [
    'courses/at-risk-facts.ts FAILED_LESSONS',
    'courses/items/for-people.ts rulesOn',
    'courses/items/opening.ts opensAt',
    'courses/items/opens-when.ts lessonAsked',
    'courses/items/opens-when.ts moduleAsked',
    'courses/items/opens-when.ts waitsFor',
    'courses/items/shown.ts THE_ITEM',
    'courses/items/shown.ts isShown',
    'lti/roster.ts opensTool',
  ],
  'the join to the newest package, `currentPackage`, has the condition': [
    'lesson-search/searched.ts withRules',
  ],
  'the condition comes with `ofLesson`, which finds a classroom session': [
    'courses/sessions/for-trainers.ts courseSessions',
    'courses/sessions/plan.ts holdLesson',
    'courses/sessions/room.ts roomOf',
  ],
  'only published courses, and the database lets no deleted one be published': [
    'courses/sessions/remind.ts dueDates',
    'learning-paths/mine.ts NEXT_COURSE',
    'learning-paths/mine.ts findMyPath',
    'learning-paths/standing.ts PROGRESS',
    'mail-queue/sendable.ts mayBeTold',
    // Each is a part of a statement that asks `MAY_LEARN`, or says why someone may not.
    'videos/watchable.ts FILE_OF_ATTEMPT',
    'videos/watchable.ts WAITS',
    'videos/watchable.ts WATCHABLE',
    'videos/watchable.ts watchableInItem',
  ],
  'it reads the week of `finishedLastWeek`, which has the condition': [
    'due-reminders/finished-letter.ts finishedPeople',
  ],
  'its own SQL leaves deleted courses out': [
    'category-rules/count.ts countCategoryRule',
    'category-rules/read.ts namedRules',
  ],
  'it only locks, and what comes after it looks whether the course is there': [
    'category-rules/lock.ts lockBeforeMove',
    'category-rules/lock.ts lockBeforePublishing',
    'enrolment-rules/change.ts holdEnrolling',
    // `openEnrolment` has the condition, and nothing is read from the lock itself.
    'courses/glossary/suggest.ts holdCourse',
  ],
  'only courses that a rule names, and a deleted one took its rules along': [
    'enrolment-rules/circle.ts circleOf',
    'enrolment-rules/read.ts namedRules',
  ],
  'files are kept, and counted, for as long as the course can come back': [
    'company-storage.ts companyStorageBytes',
    'company-storage.ts packageBytes',
    // Both the sweep and lost-answer cleanup must count references from restorable courses.
    'courses/package-leftovers.ts unusedPackageFiles',
    'company-storage.ts replacedBytes',
    'lesson-files/in-use.ts NAMED',
    'lesson-files/in-use.ts lessonFileBytes',
    'lesson-files/sweep.ts claimLessonFileGarbage',
    'lesson-files/sweep.ts forgetLessonFiles',
    'lesson-files/sweep.ts noteUnused',
    'lesson-pages/copy.ts isPageTaken',
    'lesson-pages/sweep.ts isOnNoPage',
    'lesson-pages/sweep.ts isUnnamed',
    'lesson-pages/sweep.ts unusedPages',
    'lesson-pages/sweep.ts unusedPictures',
    'videos/in-use.ts isInUse',
  ],
  'a category is counted for as long as a course of it can come back': [
    'courses/category-limit.ts countNew',
    'courses/category-limit.ts requireRoom',
    'courses/category-spelling.ts categoriesInUse',
  ],
  'it is the condition for pages, pictures and files itself': [
    'lesson-files/findable.ts isInCourse',
    'lesson-pages/findable.ts isInCourse',
    'lesson-pages/findable.ts isOnPage',
    'lesson-pages/findable.ts shown',
  ],
  'a reservation must find even a hidden attempt to prevent reuse. Replay checks fileCanBeFound before reading and returning it':
    ['lesson-files/upload.ts claimLessonUpload'],
  'a page made in the same step, which nothing names': ['courses/wiki/start.ts addWiki'],
  'an upload that no lesson names yet': [
    'lesson-files/upload.ts dropLessonFile',
    'lesson-files/upload.ts finishLessonFile',
  ],
  'the audit log says what a thing was called, also after it is gone': [
    'audit-log/uploads.ts uploadsOf',
  ],
  'its callers leave deleted courses out with SQL of their own': ['move/ready-made.ts touched'],
  'it is about deleted courses, too': [
    // One that comes back has to open at the address its add-on has by then.
    'addons/move-lessons.ts atItsAddress',
    'addons/move-lessons.ts holdWhatOpens',
    'addons/move-lessons.ts moveLessons',
    'addons/move-lessons.ts movedTo',
    // The expiry job also handles a lesson whose course was deleted after removal.
    'courses/modules/removed.ts cleanOne',
    'courses/modules/removed.ts oldOnes',
    // Its files must stay when it was made and deleted before anyone heard of it.
    'courses/file/once.ts courseAfterFailure',
    'courses/import-drafts.ts importAll',
    // Its automatic files say whether it is gone for good. One that can come back is still there.
    'course-backups/list.ts listCourseBackups',
    'courses/delete-for-good.ts hideFilesOf',
    'courses/delete-for-good.ts removeHeld',
    'lesson-pages/gone.ts pagesAreGone',
    'videos/captions.ts isPlayedBy',
    // One can come back, and be published, before the page of it is written.
    'lesson-pages/change.ts holdCourseOf',
    'lesson-pages/versions.ts prune',
    'lesson-pages/versions.ts sweepVersions',
    // They move to another LMS with the rest, and can be brought back there.
    'move/course-tables.ts COURSE_TABLES',
    'move/files.ts filesOf',
    'move/files.ts packageFiles',
    'move/files.ts titleOfMovedFile',
    // What happened to a person keeps its name in the file of their data.
    'person-data/names.ts courseTitle',
    'person-data/names.ts itemTitle',
    'person-data/result-tables.ts RESULT_TABLES',
    'person-data/result-tables.ts pollAnswersOf',
  ],
};

const SOURCE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const open = sourcesIn(SOURCE)
  .flatMap(({ name, source }) => findingsIn(name, source))
  .filter(({ isSafe }) => !isSafe);

describe('a statement that could find a deleted course', () => {
  it('has `notDeleted`, or a reason why not', () => {
    const known = Object.values(NEEDS_NEITHER).flat();
    const found = [...new Set(open.map(({ where }) => where))];
    expect(found.toSorted()).toEqual(known.toSorted());
  });
});
