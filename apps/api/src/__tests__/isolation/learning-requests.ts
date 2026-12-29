import { at, NEW_ITEM, PICTURE } from './request-fixtures.js';
const pageWith = (pictureId: string) => ({
  type: 'doc',
  content: [{ type: 'image', attrs: { pictureId, alt: '' } }],
});
const DUE = { kind: 'none' };
export const learningRequests = {
  'GET /page-draft': at(() => '/page-draft'),
  'POST /page-draft': at(
    () => '/page-draft',
    () => ({ topic: 'Clouds' }),
  ),
  'POST /lesson-pages': [
    at(
      () => '/lesson-pages',
      () => ({ doc: { type: 'doc', content: [] } }),
    ),
    at(
      () => '/lesson-pages',
      (a) => ({ doc: pageWith(a.pagePicture) }),
    ),
  ],
  'GET /lesson-pages/:pageId': at((a) => `/lesson-pages/${a.page}`),
  'GET /lesson-pages/:pageId/markdown': at((a) => `/lesson-pages/${a.page}/markdown`),
  'PUT /lesson-pages/:pageId': [
    at(
      (a) => `/lesson-pages/${a.page}`,
      () => ({ revision: 1, doc: { type: 'doc', content: [] } }),
    ),
    at(
      (a) => `/lesson-pages/${a.page}`,
      (a) => ({ revision: 1, doc: pageWith(a.pagePicture) }),
    ),
  ],
  'POST /lesson-pictures': at(
    () => '/lesson-pictures',
    () => PICTURE,
  ),
  'GET /lesson-pictures/:pictureId': at((a) => `/lesson-pictures/${a.pagePicture}`),

  'GET /library-items': [at(() => '/library-items'), at(() => '/library-items?forCourse=true')],
  'POST /library-items': at(
    () => '/library-items',
    () => NEW_ITEM,
  ),
  'GET /library-items/:libraryItemId': at((a) => `/library-items/${a.libraryItem}`),
  'PATCH /library-items/:libraryItemId': [
    at(
      (a) => `/library-items/${a.libraryItem}`,
      () => ({ title: 'New' }),
    ),
    at(
      (a) => `/library-items/${a.libraryItem}`,
      (a) => ({ content: { kind: 'page', pageId: a.page } }),
    ),
  ],
  'POST /library-items/:libraryItemId/archive': at(
    (a) => `/library-items/${a.libraryItem}/archive`,
  ),
  'POST /library-items/:libraryItemId/restore': at(
    (a) => `/library-items/${a.libraryItem}/restore`,
  ),

  'PUT /courses/:courseId/enrolments/:userId': at(
    (a) => `/courses/${a.course}/enrolments/${a.person}`,
  ),
  'PATCH /courses/:courseId/enrolments/:userId': at(
    (a) => `/courses/${a.course}/enrolments/${a.person}`,
    () => ({ due: { kind: 'none' } }),
  ),
  'DELETE /courses/:courseId/enrolments/:userId': at(
    (a) => `/courses/${a.course}/enrolments/${a.person}`,
  ),
  'PUT /courses/:courseId/enrolments/:userId/completion': at(
    (a) => `/courses/${a.course}/enrolments/${a.person}/completion`,
    () => ({ day: '2026-01-05', reason: 'Attended the class' }),
  ),
  'DELETE /courses/:courseId/enrolments/:userId/completion': at(
    (a) => `/courses/${a.course}/enrolments/${a.person}/completion`,
  ),
  'GET /courses/:courseId/enrolment-rules': at((a) => `/courses/${a.course}/enrolment-rules`),
  'POST /courses/:courseId/enrolment-rules/dry-run': [
    at(
      (a) => `/courses/${a.course}/enrolment-rules/dry-run`,
      (a) => ({ target: { kind: 'group', groupId: a.group } }),
    ),
    at(
      (a) => `/courses/${a.course}/enrolment-rules/dry-run`,
      (a) => ({ target: { kind: 'unit', orgUnitId: a.unit, includeDescendants: true } }),
    ),
    at(
      (a) => `/courses/${a.course}/enrolment-rules/dry-run`,
      () => ({ target: { kind: 'organisation' } }),
    ),
    at(
      (a) => `/courses/${a.course}/enrolment-rules/dry-run`,
      (a) => ({ target: { kind: 'course', afterCourseId: a.dividedCourse } }),
    ),
  ],
  'POST /courses/:courseId/enrolment-rules': [
    at(
      (a) => `/courses/${a.course}/enrolment-rules`,
      (a) => ({ target: { kind: 'group', groupId: a.group } }),
    ),
    at(
      (a) => `/courses/${a.course}/enrolment-rules`,
      (a) => ({ target: { kind: 'unit', orgUnitId: a.unit, includeDescendants: true } }),
    ),
    at(
      (a) => `/courses/${a.dividedCourse}/enrolment-rules`,
      () => ({ target: { kind: 'organisation' } }),
    ),
    at(
      (a) => `/courses/${a.course}/enrolment-rules`,
      (a) => ({ target: { kind: 'course', afterCourseId: a.dividedCourse } }),
    ),
  ],
  'PATCH /courses/:courseId/enrolment-rules/:ruleId': at(
    (a) => `/courses/${a.course}/enrolment-rules/${a.rule}`,
    () => ({ due: { kind: 'none' } }),
  ),
  'DELETE /courses/:courseId/enrolment-rules/:ruleId': at(
    (a) => `/courses/${a.course}/enrolment-rules/${a.rule}`,
  ),
  'POST /learning-paths': at(
    () => '/learning-paths',
    () => ({ title: 'New' }),
  ),
  'GET /learning-paths': at(() => '/learning-paths'),
  'GET /learning-paths/:pathId': at((a) => `/learning-paths/${a.path}`),
  'PATCH /learning-paths/:pathId': at(
    (a) => `/learning-paths/${a.path}`,
    () => ({ title: 'New' }),
  ),
  'DELETE /learning-paths/:pathId': at((a) => `/learning-paths/${a.path}`),
  'PUT /learning-paths/:pathId/courses': at(
    (a) => `/learning-paths/${a.path}/courses`,
    (a) => ({ courseIds: [a.course, a.dividedCourse] }),
  ),
  'GET /learning-paths/:pathId/assignments': at((a) => `/learning-paths/${a.path}/assignments`),
  'POST /learning-paths/:pathId/assignments': [
    at(
      (a) => `/learning-paths/${a.path}/assignments`,
      (a) => ({ target: { kind: 'person', userId: a.person }, due: DUE }),
    ),
    at(
      (a) => `/learning-paths/${a.path}/assignments`,
      (a) => ({ target: { kind: 'group', groupId: a.group }, due: DUE }),
    ),
    at(
      (a) => `/learning-paths/${a.path}/assignments`,
      (a) => ({ target: { kind: 'unit', orgUnitId: a.unit, includeDescendants: true }, due: DUE }),
    ),
  ],
  'PATCH /learning-paths/:pathId/assignments/:assignmentId': at(
    (a) => `/learning-paths/${a.path}/assignments/${a.assignment}`,
    () => ({ due: { kind: 'relative', days: 9 } }),
  ),
  'DELETE /learning-paths/:pathId/assignments/:assignmentId': at(
    (a) => `/learning-paths/${a.path}/assignments/${a.assignment}`,
  ),
};
