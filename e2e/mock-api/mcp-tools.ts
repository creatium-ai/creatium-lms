import type { McpGroupTools, McpTool, McpToolGroup } from '@open-lms/contracts';

const toolsOf = (does: McpTool['does'], labels: Record<string, string>): McpTool[] =>
  Object.entries(labels).map(([name, label]) => ({ name, label, does }));

const MCP_TOOLS: Readonly<Record<McpToolGroup, McpTool[]>> = {
  learning: toolsOf('reads', {
    get_my_account: 'Your account',
    get_my_profile: 'Your skills profile',
    list_my_courses: 'Your courses',
    get_my_course: 'One of your courses',
    get_my_progress: 'Your progress',
  }),
  courses: toolsOf('reads', {
    list_courses_i_manage: 'Find a course, drafts too',
    get_course_content: 'Read the modules and lessons of a course',
    get_lesson_page: 'Read a written lesson',
  }),
  people: toolsOf('reads', {
    find_people: 'Find people',
    get_person: 'One person',
    list_groups: 'List groups',
    list_group_members: 'People in a group',
    list_teams: 'List teams',
    list_team_members: 'People in a team',
  }),
  progress: toolsOf('reads', {
    get_progress_summary: 'Progress overview',
    list_course_progress: 'Progress by course',
    list_course_learners: 'Learners of a course',
    get_person_progress: 'Progress of a person',
    list_team_progress: 'Progress by team',
  }),
};

/** What the group of courses has too, once an organisation lets assistants work on drafts. */
export const DRAFT_TOOLS = toolsOf('changes', {
  create_draft_course: 'Create an empty draft course',
  update_course_details: 'Change the details of a draft',
  add_module: 'Add a module to a draft',
  rename_or_move_module: 'Rename or move a module in a draft',
  add_page_lesson: 'Add a written lesson to a draft',
  update_page_lesson: 'Change a written lesson in a draft',
  add_link_lesson: 'Add a link to a draft',
  rename_or_move_lesson: 'Rename or move a lesson in a draft',
});

/** The permission that gives a group's tools; the first group is everyone's. */
const NEEDS: Partial<Record<McpToolGroup, string>> = {
  courses: 'courses.manage',
  people: 'people.read',
  progress: 'progress.read',
};

/** The groups of tools for someone who holds these permissions everywhere. */
export const groupsFor = (permissions: readonly string[]): McpGroupTools[] =>
  (Object.keys(MCP_TOOLS) as McpToolGroup[])
    .filter((id) => permissions.includes(NEEDS[id] ?? '') || NEEDS[id] === undefined)
    .map((id) => ({ id, tools: MCP_TOOLS[id] }));

/** Closed to who holds the permission over a team only, as the lists they read are. */
const NOT_FOR_ONE_TEAM = ['list_groups', 'list_group_members'];

/** The same groups for who manages a team and nothing else. */
export const groupsForTeam = (permissions: readonly string[]): McpGroupTools[] =>
  groupsFor(permissions).map(({ id, tools }) => ({
    id,
    tools: tools.filter(({ name }) => !NOT_FOR_ONE_TEAM.includes(name)),
  }));
