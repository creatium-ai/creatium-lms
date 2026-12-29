import type { Assistant, DraftWorld } from './draft-world.js';

/** The tools that change a draft that is there. */
export const EDIT_TOOLS = [
  'update_course_details',
  'add_module',
  'rename_or_move_module',
  'add_page_lesson',
  'update_page_lesson',
  'add_link_lesson',
  'rename_or_move_lesson',
];
export const URL_A = 'https://example.test/exits';

type Draft = Awaited<ReturnType<DraftWorld['draft']>>;

/** One call of each tool that would work, from what `reader` just read. */
export async function callsOn(
  reader: Assistant,
  { courseId, second, link, pageId, pictureId }: Draft,
): Promise<[string, object][]> {
  const { revision, detailsRevision } = await reader.read(courseId);
  const lesson = { courseId, revision, moduleId: second, title: 'New' };
  const part = { pageRevision: 1, from: 0, nextBlock: null };
  return [
    ['update_course_details', { courseId, detailsRevision, title: 'New' }],
    ['add_module', { courseId, revision, title: 'New' }],
    ['rename_or_move_module', { courseId, revision, moduleId: second, title: 'New' }],
    ['add_page_lesson', { ...lesson, markdown: 'New' }],
    [
      'update_page_lesson',
      { courseId, pageId, ...part, markdown: `New\n\n![](picture:${pictureId})` },
    ],
    ['add_link_lesson', { ...lesson, url: URL_A }],
    ['rename_or_move_lesson', { courseId, revision, lessonId: link, title: 'New' }],
  ];
}
