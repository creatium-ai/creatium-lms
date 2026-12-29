import 'server-only';
import { fetchModules } from '../../../../_api/course-modules';
import type { Course, CourseModules } from '../../../../_api/course-shape';
import { loadToolChoices } from './load';

/** The tools of its lessons, but for the last one: nothing comes after that. */
const toolsBeforeOthers = ({ modules }: CourseModules): string[] =>
  modules
    .flatMap(({ items }) => items)
    .slice(0, -1)
    .flatMap(({ content }) => (content?.kind === 'lti' ? [content.toolId] : []));

/**
 * The names of the tools that never sent a result, of those in lessons with another one after them.
 * Only a course of modules has an order. None where the lessons or tools could not be read.
 */
export async function loadSilentTools({
  id,
  moduleCounts,
}: Pick<Course, 'id' | 'moduleCounts'>): Promise<string[]> {
  const answer = moduleCounts ? await fetchModules(id) : null;
  const used = answer?.ok ? toolsBeforeOthers(answer.data) : [];
  if (used.length === 0) {
    return [];
  }
  const view = await loadToolChoices();
  const tools = view.kind === 'list' ? view.tools : [];
  return tools
    .filter((tool) => tool.hasResults === false && used.includes(tool.id))
    .map(({ name }) => name);
}
