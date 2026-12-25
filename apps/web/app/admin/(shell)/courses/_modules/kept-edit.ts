import { z } from 'zod';
import { Content } from '../../../../_api/course-shape';
import type { Edit } from './edit';
import { forgetKept, keep, readKept } from './kept';

const Text = z.string();
const Id = Text.nullable();

const Item = z.object({
  key: Text,
  id: Id,
  title: Text,
  description: Text.nullable(),
  content: Content,
  started: z.boolean(),
  libraryItemId: Text.optional(),
});
const Module = z.object({ key: Text, id: Id, title: Text, items: z.array(Item) });
const Home = z.object({ key: Text, title: Text });
const Index = z.int().min(0);

const Change = z.discriminatedUnion('do', [
  z.object({ do: z.literal('add_module'), module: Module }),
  z.object({ do: z.literal('rename_module'), key: Text, title: Text }),
  z.object({ do: z.literal('move_module'), key: Text, index: Index }),
  z.object({ do: z.literal('remove_module'), key: Text, holding: z.array(Item) }),
  z.object({ do: z.literal('add_item'), home: Home, item: Item }),
  z.object({ do: z.literal('change_item'), home: Home, item: Item }),
  z.object({
    do: z.literal('move_item'),
    key: Text,
    place: z.object({ moduleKey: Text, index: Index }),
  }),
  z.object({ do: z.literal('remove_item'), item: Item }),
]);

const Draft = z.array(Module);

/** The changing of a course's modules, as this tab keeps it. */
export const KeptEdit = z.object({
  base: Draft,
  revision: Index,
  draft: Draft,
  log: z.array(Change),
  sent: z.array(z.object({ draft: Draft, since: z.array(Change) })),
}) satisfies z.ZodType<Edit>;

const One = z.object({ courseId: Text, edit: KeptEdit });
/** The courses, the one changed longest ago first. */
const Shape = z.object({ owner: Text, courses: z.array(One) });
type Kept = z.infer<typeof One>;

/** The number changes with the shape. */
const KEY = 'open-lms.course-content.v2';
export const KEPT_COURSES = 5;

const readAll = (owner: string): Kept[] => readKept(KEY, Shape, owner)?.courses ?? [];

const others = (owner: string, courseId: string): Kept[] =>
  readAll(owner).filter((one) => one.courseId !== courseId);

/** Older ones make room when the tab has too little for all of them. */
function store(owner: string, courses: Kept[]): void {
  if (courses.length === 0) {
    forgetKept(KEY);
  } else if (!keep(KEY, { owner, courses } as z.infer<typeof Shape>)) {
    store(owner, courses.slice(1));
  }
}

export const keepEdit = (owner: string, courseId: string, edit: Edit): void => {
  const courses = [...others(owner, courseId), { courseId, edit } as Kept];
  store(owner, courses.slice(-KEPT_COURSES));
};

export const forgetEdit = (owner: string, courseId: string): void =>
  store(owner, others(owner, courseId));

/** What this person changed in this course and did not save, or null. */
export function readKeptEdit(owner: string, courseId: string): Edit | null {
  return readAll(owner).find((one) => one.courseId === courseId)?.edit ?? null;
}
