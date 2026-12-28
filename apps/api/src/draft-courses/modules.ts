import { type SavedItem } from '@open-lms/contracts';
import { type ReadModules } from '@open-lms/db';
import { type By, type ChangeOf } from './by.js';
import { type Draft, readDraft, saveDraft } from './draft.js';
import {
  type Place,
  placeOf,
  withChangedItem,
  withChangedModule,
  withItem,
  withModule,
} from './edits.js';
import { REFUSALS } from './refusals.js';

/** The ids of a lesson after a save, by where it was put. */
function lessonAt({ revision, modules }: ReadModules, { module, item }: Place) {
  const { id: moduleId, items } = modules[module];
  return { revision, moduleId, lessonId: items[item].id };
}

/** The id of a module after a save, by where it was put. */
const moduleAt = ({ revision, modules }: ReadModules, at: number) => ({
  revision,
  moduleId: modules[at].id,
});

export async function addModule(by: By, { params, body }: ChangeOf<'new_module'>) {
  const draft = { ...params, revision: body.revision };
  const { modules, at } = withModule(await readDraft(by, draft), body.title, body.position);
  return moduleAt(await saveDraft(by, draft, modules), at);
}

export async function changeModule(
  by: By,
  { params: { courseId, moduleId }, body: { revision, ...change } }: ChangeOf<'module'>,
) {
  const draft = { courseId, revision };
  const changed = withChangedModule(await readDraft(by, draft), moduleId, change);
  if (!changed) {
    throw REFUSALS.noModule();
  }
  return moduleAt(await saveDraft(by, draft, changed.modules), changed.at);
}

interface NewPlace extends Draft {
  moduleId: string;
  position?: number;
}

/** A new lesson, and what else was made for it, to be told in the answer. */
interface NewLesson<Made> {
  item: SavedItem;
  made: Made;
}

/** Puts a new lesson into a draft. What it holds is made only once there is a place for it. */
export async function addLesson<Made extends object>(
  by: By,
  { courseId, revision, moduleId, position }: NewPlace,
  make: () => Promise<NewLesson<Made>> | NewLesson<Made>,
) {
  const draft = { courseId, revision };
  const modules = await readDraft(by, draft);
  const place = placeOf(modules, moduleId, position);
  if (!place) {
    throw REFUSALS.noModule();
  }
  const { item, made } = await make();
  const saved = await saveDraft(by, draft, withItem(modules, place, item));
  return { ...lessonAt(saved, place), ...made };
}

export function addLinkLesson(by: By, { params, body }: ChangeOf<'new_link_lesson'>) {
  const { title, description, url, activity, ...to } = body;
  const content = { kind: 'link', url, activity, completionRule: 'on_confirm' } as const;
  return addLesson(by, { ...params, ...to }, () => ({
    item: { title, description, content },
    made: {},
  }));
}

export async function changeLesson(
  by: By,
  { params: { courseId, lessonId }, body: { revision, ...change } }: ChangeOf<'lesson'>,
) {
  const draft = { courseId, revision };
  const changed = withChangedItem(await readDraft(by, draft), lessonId, change);
  if (changed === 'no_lesson') {
    throw REFUSALS.noLesson();
  }
  if (changed === 'no_module') {
    throw REFUSALS.noModule();
  }
  return lessonAt(await saveDraft(by, draft, changed.modules), changed.place);
}
