/** What was done about outside tools, before the name of the tool or key. */
export const TOOL_DID: Readonly<Record<string, string>> = {
  'lti_tool.registered': 'added',
  'lti_tool.changed': 'changed',
  'lti_tool.removed': 'removed',
  'lti_tool.roster_read': 'gave the people in a course to',
  'addon.installed': 'installed',
  'addon.updated': 'updated',
  'addon.paused': 'paused',
  'addon.resumed': 'turned back on',
  'lti_key.rotated': 'replaced',
};
