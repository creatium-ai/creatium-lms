import type { ShownKind } from '../../../../_api/course-shape';

/** An upload that only has pages: nothing in it reports, so it is no SCORM. */
export const CONTENT_PACKAGE = 'Content package';

/** What each type of lesson or course is called. */
export const KIND_LABEL: Readonly<Partial<Record<ShownKind, string>>> = {
  link: 'Web page',
  page: 'Page',
  file: 'File',
  session: 'Classroom session',
  questions: 'Questions',
  collection: 'Collection',
  poll: 'Poll',
  assignment: 'Assignment',
  video: 'Video',
  coach: 'Coach',
  roleplay: 'Roleplay',
  lti: 'Outside tool',
  scorm: 'SCORM package',
  cmi5: 'cmi5 package',
};
