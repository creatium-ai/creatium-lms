import { type McpFlag } from '../http/mcp-flag.js';

const RULES =
  'A draft course is changed at once. In a published course it waits until a person applies it in the LMS, and learners see nothing before that: then only one change to the modules and lessons, one to the details and one to each page can wait. Never publishes a course. Show the person the link in the answer so they can check the change.';
const FROM_REVISION =
  'Send the revision you last read or were given; if it is refused as changed, read the course again.';

const tool = (name: string, description: string, replaces?: true): McpFlag => ({
  name,
  description: `${description} ${RULES}`,
  writes: 'edit',
  ...(replaces && { replaces }),
});

export const updateDetailsTool = tool(
  'update_course_details',
  'Change the title, description, objectives or category of a course. Send only the fields to change, and the detailsRevision from get_course_content.',
  true,
);

export const addModuleTool = tool(
  'add_module',
  `Add an empty module, a chapter with a title, to a course. ${FROM_REVISION}`,
);

export const changeModuleTool = tool(
  'rename_or_move_module',
  `Give a module of a course another title, another place, or both. Its lessons stay in it, in their order. ${FROM_REVISION}`,
  true,
);

export const addPageLessonTool = tool(
  'add_page_lesson',
  `Add a lesson with a written page to a module of a course. Write the page in Markdown: ## and ### for headings, **bold**, *italic*, lists, - [ ] for a checklist, > for a quote and [words](https://...) for links. No tables, code or HTML. The title of the lesson stands above the page, so do not repeat it. ${FROM_REVISION}`,
);

export const updatePageLessonTool = tool(
  'update_page_lesson',
  'Replace the text of a written lesson page in a course. First read it with get_lesson_page, then send the whole text back with your change, with the revision, from and nextBlock as you got them. A long page is changed one part at a time, and read again in between. Keep each picture, and each note in square brackets, exactly as it is.',
  true,
);

export const addLinkLessonTool = tool(
  'add_link_lesson',
  `Add a lesson that opens a web page to a module of a course. Use only an address the person gave you or agreed to. ${FROM_REVISION}`,
);

export const changeLessonTool = tool(
  'rename_or_move_lesson',
  `Give a lesson of a course another title, another place, or both. Name another module to move it there. The lesson itself stays as it is. ${FROM_REVISION}`,
  true,
);
