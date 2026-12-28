import { isDeepStrictEqual } from 'node:util';
import { type ChangedFacts, type SavedModule, type ShownChange } from '@open-lms/contracts';
import { type Place } from '../../draft-courses/edits.js';

type Fact = keyof ChangedFacts;

const only = (facts: ChangedFacts, names: readonly Fact[]): ChangedFacts =>
  Object.fromEntries(names.map((name) => [name, facts[name]]));

/** What is something else afterwards, old and new. */
export function whatDiffers(before: ChangedFacts, after: ChangedFacts): ShownChange {
  const names = (Object.keys(after) as Fact[]).filter(
    (name) => !isDeepStrictEqual(before[name], after[name]),
  );
  return { before: only(before, names), after: only(after, names) };
}

/** A lesson by its name and where it stands, as people count. */
export function lessonFacts(modules: readonly SavedModule[], place: Place): ChangedFacts {
  const { title: module, items } = modules[place.module];
  return { title: items[place.item].title, module, position: place.item + 1 };
}
