import { type LinkedCourse } from '../linked-modules.js';
import { type DraftImport, type TitleHere } from '../import-drafts.js';

const lesson = (title: string) => ({
  type: 'link' as const,
  title,
  description: null,
  url: 'https://example.org/lesson',
});

export const draft = (title: string, category: string | null = null): LinkedCourse => ({
  title,
  description: null,
  category,
  objectives: [],
  modules: [
    { title: 'Start', items: [lesson('One'), { ...lesson('Two'), type: 'coach' }] },
    { title: 'End', items: [lesson('Three')] },
  ],
});

const inOrder = (here: readonly TitleHere[]): string =>
  JSON.stringify(here.map(({ title, courses }) => [title, courses]).sort());

/** An import of a file that was checked while these titles were here. */
export const importOf = (
  courses: LinkedCourse[],
  { key = crypto.randomUUID() as string, here = [] as TitleHere[] } = {},
): DraftImport => ({
  key,
  courses,
  isSeen: (now) => inOrder(now) === inOrder(here),
});
