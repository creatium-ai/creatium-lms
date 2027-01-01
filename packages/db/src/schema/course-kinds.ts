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
  'collection',
] as const;

/**
 * `on_result`: a coach or roleplay runs on its own server, so only what it reports can finish it.
 * `content_reports`: a SCORM or cmi5 package says so itself, through the session it plays in.
 * `tool_reports`: the same as `on_result` for an LTI tool, through the grade service.
 */
export const COMPLETION_RULES = [
  'on_open',
  'on_confirm',
  'watched_share',
  'on_result',
  'content_reports',
  'tool_reports',
] as const;
