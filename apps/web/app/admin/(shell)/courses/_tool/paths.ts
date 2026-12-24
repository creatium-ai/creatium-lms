import { LIBRARY_PATH } from '../_library/library-state';

export const TOOL_COURSE_PATH = `${LIBRARY_PATH}/tool`;

/** The page that adds what is in a tool, with that tool chosen already. */
export const toolCoursePath = (toolId: string): string =>
  `${TOOL_COURSE_PATH}?tool=${encodeURIComponent(toolId)}`;
