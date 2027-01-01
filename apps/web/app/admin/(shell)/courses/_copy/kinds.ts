import type { ShownKind } from '../../../../_api/course-shape';

/** What each type of lesson or course is called. */
export const KIND_LABEL: Readonly<Partial<Record<ShownKind, string>>> = {
  link: 'Web page',
  page: 'Page',
  file: 'File',
  session: 'Classroom session',
  video: 'Video',
  coach: 'Coach',
  roleplay: 'Roleplay',
  lti: 'Outside tool',
  scorm: 'SCORM package',
  cmi5: 'cmi5 package',
};
