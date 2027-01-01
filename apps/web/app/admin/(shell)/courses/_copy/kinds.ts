import type { ShownKind } from '../../../../_api/course-shape';

/** What each type of lesson or course is called. */
export const KIND_LABEL: Readonly<Partial<Record<ShownKind, string>>> = {
  link: 'Web page',
  page: 'Page',
  file: 'File',
  poll: 'Poll',
  assignment: 'Assignment',
  video: 'Video',
  coach: 'Coach',
  roleplay: 'Roleplay',
  lti: 'Outside tool',
  scorm: 'SCORM package',
  cmi5: 'cmi5 package',
};
