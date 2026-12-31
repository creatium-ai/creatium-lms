import { type McpFlag } from '../http/mcp-flag.js';

export const listMyCoursesTool: McpFlag = {
  name: 'list_my_courses',
  description:
    'List my enrolled courses and their IDs. Set pathDates to "true" to include my learning path deadlines. Use nextCursor as cursor to read the next page.',
};

export const courseTool: McpFlag = {
  name: 'get_course',
  description:
    'Get details and completion requirements for one of my courses without launching it. Use a courseId from list_my_courses.',
};
export const progressTool: McpFlag = {
  name: 'get_my_progress',
  description:
    'Count my courses by status. Ended means access ended before completion. Use a courseId from list_my_courses for status, attempt, completion date and required lesson counts. For required lessons left, subtract itemCounts.completed from itemCounts.total. Skip this count if completedByHand is true.',
};
