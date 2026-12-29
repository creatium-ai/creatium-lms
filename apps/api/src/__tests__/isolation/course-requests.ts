import { seenKey } from '../../course-spreadsheet/checked.js';
import { DELETION } from './things.js';
import { at, LINK, NEW_ITEM, FILE, LAUNCH, PICTURE } from './request-fixtures.js';
const COURSES = Buffer.from('course,lesson,address\nNew,One,https://learn.example.test/a\n');
export const courseRequests = {
  'POST /courses/sample': at(() => '/courses/sample'),
  'POST /courses/spreadsheet/check': at(
    () => '/courses/spreadsheet/check',
    () => COURSES,
    'text/csv',
  ),
  'POST /courses/spreadsheet': at(
    () => `/courses/spreadsheet?send=${crypto.randomUUID()}&seen=${seenKey(COURSES, [])}`,
    () => COURSES,
    'text/csv',
  ),
  'POST /courses': [
    at(
      () => '/courses',
      () => ({ title: 'New', content: LINK }),
    ),
    at(
      () => '/courses',
      (a) => ({ title: 'New', content: { kind: 'lti', toolId: a.ltiTool } }),
    ),
  ],
  'GET /courses': at(() => '/courses'),
  'GET /course-categories': at(() => '/course-categories'),
  'PATCH /course-categories': at(
    () => '/course-categories',
    () => ({ from: 'Theirs', to: 'New' }),
  ),
  'GET /courses/:courseId': at((a) => `/courses/${a.course}`),
  'PATCH /courses/:courseId': [
    at(
      (a) => `/courses/${a.course}`,
      () => ({ title: 'New' }),
    ),
    at(
      (a) => `/courses/${a.ltiCourse}`,
      (a) => ({ content: { kind: 'lti', toolId: a.ltiTool } }),
    ),
  ],
  'GET /courses/:courseId/export': at((a) => `/courses/${a.course}/export`),
  'POST /courses/import': at(
    () => '/courses/import',
    () => FILE,
    'application/zip',
  ),
  'POST /courses/:courseId/copy': at((a) => `/courses/${a.course}/copy`),
  'POST /courses/:courseId/publish': at((a) => `/courses/${a.course}/publish`),
  'POST /courses/:courseId/unpublish': at((a) => `/courses/${a.course}/unpublish`),
  'DELETE /courses/:courseId': at((a) => `/courses/${a.course}`),
  'GET /deleted-courses': [
    at(() => '/deleted-courses'),
    at(() => '/deleted-courses?search=course'),
  ],
  'POST /deleted-courses/:courseId/restore': at(
    (a) => `/deleted-courses/${a.deletedCourse}/restore`,
  ),
  'DELETE /deleted-courses/:courseId': at(
    (a) => `/deleted-courses/${a.deletedCourse}?deletion=${DELETION}`,
  ),
  'GET /courses/:courseId/picture': at((a) => `/courses/${a.course}/picture`),
  'PUT /courses/:courseId/picture': at(
    (a) => `/courses/${a.course}/picture`,
    () => PICTURE,
  ),
  'DELETE /courses/:courseId/picture': at((a) => `/courses/${a.course}/picture`),
  'GET /courses/:courseId/picture/make': at((a) => `/courses/${a.course}/picture/make`),
  // Its own company has a key that does not open here, so nothing is asked of a provider.
  'POST /courses/:courseId/picture/make': at((a) => `/courses/${a.course}/picture/make`),
  'GET /admin/course-picture-settings': at(() => '/admin/course-picture-settings'),
  'PUT /admin/course-picture-settings': at(
    () => '/admin/course-picture-settings',
    () => ({ forNewCourses: true }),
  ),
  'GET /courses/:courseId/modules': at((a) => `/courses/${a.dividedCourse}/modules`),
  'GET /courses/:courseId/content': at((a) => `/courses/${a.dividedCourse}/content`),
  'PUT /courses/:courseId/modules': [
    at(
      (a) => `/courses/${a.dividedCourse}/modules`,
      (a) => ({
        revision: 0,
        modules: [{ id: a.module, title: 'New', items: [{ id: a.item, ...NEW_ITEM }] }],
      }),
    ),
    at(
      (a) => `/courses/${a.dividedCourse}/modules`,
      (a) => ({
        revision: 0,
        modules: [{ title: 'New', items: [{ libraryItemId: a.libraryItem }] }],
      }),
    ),
    at(
      (a) => `/courses/${a.dividedCourse}/modules`,
      (a) => ({
        revision: 0,
        modules: [
          { title: 'New', items: [{ title: 'New', content: { kind: 'page', pageId: a.page } }] },
        ],
      }),
    ),
  ],
  'GET /courses/:courseId/survey': at((a) => `/courses/${a.course}/survey`),
  'PUT /courses/:courseId/survey': at(
    (a) => `/courses/${a.course}/survey`,
    () => ({ enabled: false, withNames: false, questions: [] }),
  ),
  // A question is only looked for in the survey of the course.
  'GET /courses/:courseId/survey/questions/:questionId/texts': at(
    (a) => `/courses/${a.course}/survey/questions/${LAUNCH}/texts`,
  ),
  'PUT /courses/:courseId/scorm-package': at(
    (a) => `/courses/${a.course}/scorm-package`,
    () => FILE,
    'application/zip',
  ),
  'POST /courses/:courseId/modules/:moduleId/scorm-package': at(
    (a) => `/courses/${a.dividedCourse}/modules/${a.module}/scorm-package`,
    () => FILE,
    'application/zip',
  ),
  'PUT /courses/:courseId/items/:itemId/scorm-package': at(
    (a) => `/courses/${a.dividedCourse}/items/${a.item}/scorm-package`,
    () => FILE,
    'application/zip',
  ),
  'PUT /courses/:courseId/cmi5-package': at(
    (a) => `/courses/${a.course}/cmi5-package`,
    () => FILE,
    'application/zip',
  ),
  'POST /courses/:courseId/modules/:moduleId/cmi5-package': at(
    (a) => `/courses/${a.dividedCourse}/modules/${a.module}/cmi5-package`,
    () => FILE,
    'application/zip',
  ),
  'PUT /courses/:courseId/items/:itemId/cmi5-package': at(
    (a) => `/courses/${a.dividedCourse}/items/${a.item}/cmi5-package`,
    () => FILE,
    'application/zip',
  ),
};
