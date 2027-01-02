import { ItemPackage } from '@open-lms/contracts';
import { z } from 'zod';
import { Content } from '../../../../_api/course-shape';
import { ownName } from '../../../../_api/module-name';
import type { Edit } from './edit';
import { forgetKept, keep, readKept } from './kept';
import { KeptOpening } from './opening';

const Text = z.string();
const Id = Text.nullable();
// A tab can hold what an earlier version kept, with the stored word for no name as the name.
const Name = Text.transform(ownName);

const Hidden = z.boolean().optional();
const Opens = KeptOpening.nullable().optional();
const Written = Text.nullable().optional();
const Of = z.enum(['module', 'item']);

const Item = z.object({
  key: Text,
  id: Id,
  title: Text,
  description: Text.nullable(),
  textAbove: Written,
  content: Content,
  started: z.boolean(),
  answered: z.literal(true).optional(),
  optional: z.boolean().optional(),
  hidden: Hidden,
  opens: Opens,
  libraryItemId: Text.optional(),
  package: ItemPackage.nullable().optional(),
});
const Module = z.object({
  key: Text,
  id: Id,
  title: Name,
  hidden: Hidden,
  opens: Opens,
  textBelow: Written,
  items: z.array(Item),
});
const Home = z.object({
  key: Text,
  title: Name,
  hidden: Hidden,
  opens: Opens,
  textBelow: Written,
});
const Index = z.int().min(0);

const Change = z.discriminatedUnion('do', [
  z.object({ do: z.literal('add_module'), module: Module }),
  z.object({ do: z.literal('rename_module'), key: Text, title: Name }),
  z.object({ do: z.literal('move_module'), key: Text, index: Index }),
  z.object({
    do: z.literal('hide'),
    of: Of,
    key: Text,
    hidden: z.boolean(),
  }),
  z.object({ do: z.literal('open_module'), key: Text, opens: Opens }),
  z.object({ do: z.literal('write_text'), of: Of, key: Text, text: Text.nullable() }),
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

/**
 * Older ones make room when the tab has too little for all of them. False when even the last one
 * alone is too large.
 */
const isStored = (owner: string, courses: Kept[]): boolean =>
  courses.length > 0 &&
  (keep(KEY, { owner, courses } as z.infer<typeof Shape>) || isStored(owner, courses.slice(1)));

function store(owner: string, courses: Kept[]): void {
  if (!isStored(owner, courses)) {
    forgetKept(KEY);
  }
}

export const keepEdit = (owner: string, courseId: string, edit: Edit): void => {
  const rest = others(owner, courseId);
  const courses = [...rest, { courseId, edit } as Kept].slice(-KEPT_COURSES);
  if (!isStored(owner, courses)) {
    // Too large on its own. That costs only this course what was kept, not the others.
    store(owner, rest);
  }
};

export const forgetEdit = (owner: string, courseId: string): void =>
  store(owner, others(owner, courseId));

/** What this person changed in this course and did not save, or null. */
export function readKeptEdit(owner: string, courseId: string): Edit | null {
  return readAll(owner).find((one) => one.courseId === courseId)?.edit ?? null;
}
