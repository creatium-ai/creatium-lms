// What a learner is told of a lesson that an add-on brings.
import type { CourseContent, MyItem } from '@open-lms/contracts';

/** The one tool of the learners that came from a file. */
export const ADDON_TOOL_ID = '3f0a6f52-8a43-4c1c-9d0f-5d8c1b0f7a12';

export const seenAddon = (content: CourseContent | null): Pick<MyItem, 'addon'> =>
  content?.kind === 'lti' && content.toolId === ADDON_TOOL_ID
    ? { addon: { name: 'Quiz by Example', maker: 'Example Learning' } }
    : {};
