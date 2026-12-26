/** What an assistant's tools are about, by group. */
const GROUPS: Readonly<Record<string, string>> = {
  learning: 'Own learning',
  courses: 'Courses',
  people: 'People, groups and teams',
  progress: 'Progress and reports',
};
const named = (groups: string[]): string => groups.map((id) => GROUPS[id] ?? id).join('; ');

/** Which groups an admin turned off and on in the settings of Claude and ChatGPT. */
export const TOOL_GROUP_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  toolsOff: (groups) => `Turned off: ${named(groups)}`,
  toolsOn: (groups) => `Turned on: ${named(groups)}`,
};
