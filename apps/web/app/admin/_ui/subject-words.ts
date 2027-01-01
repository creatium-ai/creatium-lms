/** Said before a name that does not show what it belongs to. */
export const KIND: Readonly<Record<string, string>> = {
  group: 'the group',
  group_role_mapping: 'the sign-in group',
  scim_token: 'the directory connection',
  skill: 'the skill',
  unit: 'the team or division',
  job_role: 'the job title',
  own_field: 'the field',
  company_policy: 'the policy',
  calendar_event: 'the event',
  video: 'the video',
  lesson_file: 'the file',
  lti_tool: 'the outside tool',
  learning_path: 'the learning path',
};

/** Said for something the record gives no name for. */
export const NAMELESS: Readonly<Record<string, string>> = {
  organisation: 'this organization',
  person: 'a person',
  group: 'a group',
  group_role_mapping: 'a sign-in group',
  scim_token: 'a directory connection',
  skill: 'a skill',
  unit: 'a team or division',
  job_role: 'a job title',
  own_field: 'a field',
  company_policy: 'a policy',
  calendar_event: 'an event',
  video: 'a video',
  lesson_file: 'a file',
  course: 'a course',
  library_item: 'an item',
  lti_tool: 'an outside tool',
  lti_platform_key: 'the key that signs launches of outside tools',
  learning_path: 'a learning path',
};
