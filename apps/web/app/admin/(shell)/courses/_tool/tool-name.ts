import type { Course } from '../../../../_api/course-shape';
import type { ToolChoicesView } from './load';

/** What the tool a course opens is called. Nothing when it opens none, or the list lacks it. */
export function toolNameOf({ content }: Course, view?: ToolChoicesView): string | undefined {
  if (content?.kind !== 'lti' || view?.kind !== 'list') {
    return undefined;
  }
  return view.tools.find(({ id }) => id === content.toolId)?.name;
}
