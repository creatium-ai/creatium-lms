/** What a course or a lesson can be. */
export const COURSE_KINDS = [
  'link',
  'video',
  'coach',
  'roleplay',
  'scorm',
  'cmi5',
  'lti',
  'page',
  // None of these can be a whole course, which the table refuses: only an item of one.
  'file',
  'session',
  'questions',
  'collection',
  'assignment',
  'poll',
] as const;
