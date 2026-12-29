import { type SavedModule, type ShownChange } from '@open-lms/contracts';
import { type ChangeOf } from '../../draft-courses/by.js';
import { type CourseNow, modulesOf } from '../../draft-courses/course-now.js';
import { checkLimits } from '../../draft-courses/draft.js';
import {
  lessonPlace,
  placeOf,
  withChangedItem,
  withChangedModule,
  withItem,
  withModule,
} from '../../draft-courses/edits.js';
import { REFUSALS } from '../../draft-courses/refusals.js';
import { lessonFacts, whatDiffers } from './facts.js';

/** The modules, when they are still those the change was made from. */
function modulesAt(now: CourseNow, revision: number): SavedModule[] {
  if (now.outline.revision !== revision) {
    throw REFUSALS.modulesChanged();
  }
  return modulesOf(now);
}

export function showNewModule(now: CourseNow, { body }: ChangeOf<'new_module'>): ShownChange {
  const { title, position, revision } = body;
  const { modules, at } = withModule(modulesAt(now, revision), title, position);
  checkLimits(modules);
  return { before: null, after: { title, position: at + 1 } };
}

export function showModule(
  now: CourseNow,
  { params: { moduleId }, body: { revision, ...change } }: ChangeOf<'module'>,
): ShownChange {
  const modules = modulesAt(now, revision);
  const from = placeOf(modules, moduleId)?.module;
  const changed = withChangedModule(modules, moduleId, change);
  if (from === undefined || !changed) {
    throw REFUSALS.noModule();
  }
  const facts = (list: readonly SavedModule[], at: number) => ({
    title: list[at].title,
    position: at + 1,
  });
  return whatDiffers(facts(modules, from), facts(changed.modules, changed.at));
}

/** What a new lesson shows in its place. What is in it is added by whoever knows its kind. */
export function showNewLesson(
  now: CourseNow,
  { body }: ChangeOf<'new_link_lesson' | 'new_page_lesson'>,
): ShownChange {
  const { title, description, moduleId, position, revision } = body;
  const modules = modulesAt(now, revision);
  const place = placeOf(modules, moduleId, position);
  if (!place) {
    throw REFUSALS.noModule();
  }
  const next = withItem(modules, place, { title, description });
  checkLimits(next);
  const after = { ...lessonFacts(next, place), ...(description && { description }) };
  return { before: null, after };
}

export function showNewLink(now: CourseNow, change: ChangeOf<'new_link_lesson'>): ShownChange {
  const { before, after } = showNewLesson(now, change);
  return { before, after: { ...after, url: change.body.url } };
}

export function showLesson(
  now: CourseNow,
  { params: { lessonId }, body: { revision, ...change } }: ChangeOf<'lesson'>,
): ShownChange {
  const modules = modulesAt(now, revision);
  const from = lessonPlace(modules, lessonId);
  const changed = withChangedItem(modules, lessonId, change);
  if (!from || changed === 'no_lesson') {
    throw REFUSALS.noLesson();
  }
  if (changed === 'no_module') {
    throw REFUSALS.noModule();
  }
  checkLimits(changed.modules);
  return whatDiffers(lessonFacts(modules, from), lessonFacts(changed.modules, changed.place));
}
