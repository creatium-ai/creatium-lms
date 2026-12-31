import { McpToolGroup, type McpGroupTools, type McpTool } from '@open-lms/contracts';

interface CatalogEntry extends Omit<McpTool, 'name'> {
  group: McpToolGroup;
}

const reads = (group: McpToolGroup, label: string): CatalogEntry => ({
  group,
  label,
  does: 'reads',
});

const changes = (group: McpToolGroup, label: string): CatalogEntry => ({
  group,
  label,
  does: 'changes',
});

/**
 * Every tool by its name, for the people who decide which of them an assistant gets. `label` says
 * what it does in their words. A tool without an entry here fails a test.
 */
export const CATALOG: Readonly<Record<string, CatalogEntry>> = {
  get_current_user: reads('learning', 'See who is signed in'),
  get_my_learning_profile: reads('learning', 'Read your job role, teams and skills'),
  list_my_courses: reads('learning', 'List your courses'),
  get_course: reads('learning', 'Read about one of your courses'),
  get_my_progress: reads('learning', 'See how far you are'),
  list_courses_i_manage: reads('courses', 'Find a course, drafts too'),
  get_course_content: reads('courses', 'Read the modules and lessons of a course'),
  get_lesson_page: reads('courses', 'Read a written lesson'),
  find_people: reads('people', 'Find people'),
  get_person: reads('people', 'See one person'),
  list_groups: reads('people', 'List groups'),
  list_group_members: reads('people', 'See who is in a group'),
  list_teams: reads('people', 'List teams'),
  list_team_members: reads('people', 'See who is in a team'),
  get_progress_summary: reads('progress', 'Progress overview'),
  list_course_progress: reads('progress', 'Progress by course'),
  list_course_learners: reads('progress', 'Learners of a course'),
  get_person_progress: reads('progress', 'Progress of a person'),
  list_team_progress: reads('progress', 'Progress by team'),
  create_draft_course: changes('courses', 'Create an empty draft course'),
  get_creatium_options: reads('courses', 'See the themes and presenters at Creatium'),
  estimate_creatium_course: reads('courses', 'See what a Creatium course would cost'),
  create_creatium_course: changes('courses', 'Have Creatium make a draft course, for tokens'),
  remix_creatium_course: changes('courses', 'Have Creatium remake a course, for tokens'),
  list_creatium_courses: reads('courses', 'See how your Creatium courses are coming along'),
};

export const groupOf = (name: string): McpToolGroup | undefined =>
  Object.hasOwn(CATALOG, name) ? CATALOG[name].group : undefined;

/** These tools in their groups. A group with none of them is left out. */
export function groupsWith(names: readonly string[]): McpGroupTools[] {
  const given = new Set(names);
  const entries = Object.entries(CATALOG).filter(([name]) => given.has(name));
  return McpToolGroup.options
    .map((id) => ({
      id,
      tools: entries
        .filter(([, { group }]) => group === id)
        .map(([name, { label, does }]) => ({ name, label, does })),
    }))
    .filter(({ tools }) => tools.length > 0);
}
