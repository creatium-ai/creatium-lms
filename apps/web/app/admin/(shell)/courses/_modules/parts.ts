import type { ItemPackage } from '@open-lms/contracts';
import { createContext } from 'react';
import type { ShownKind } from '../../../../_api/course-shape';
import { moduleName } from '../../../../_api/module-name';
import type { Asking } from './asking';
import { valueOf } from './conditions';
import { askedAbout } from './module-asked';
import type { Draft, DraftItem, DraftModule } from './draft';
import type { DraftOpening } from './opening';
import { peopleText } from './people';

/** The kinds of lesson that can report a score. */
const SCORED: readonly ShownKind[] = ['scorm', 'cmi5', 'lti', 'questions', 'assignment'];

/** Those that are never scored again once they are passed. */
const PASSED_ONCE: readonly ShownKind[] = ['cmi5', 'questions'];

/** A lesson or a module of the course, as far as another one can wait for it. */
export interface Part {
  title: string;
  /** Learners never see it, so nothing can wait for it. */
  hidden: boolean;
  scored: boolean;
  /** Who passed it cannot score better, so learners do not need the score as well. */
  passedOnce?: boolean;
  /** Who finished it cannot score better either. */
  finishIsEnough?: boolean;
  isModule: boolean;
}

/** By `lesson:` or `module:` and the id. */
export type Parts = ReadonlyMap<string, Part>;

/** One that can be chosen to come first. */
export interface PartChoice extends Part {
  value: string;
}

/** What is in the course, and what the lesson or the module in the dialog can wait for. */
export interface CourseParts {
  parts: Parts;
  choices: readonly PartChoice[];
  /** Beside what is in the dialog, no required lesson is for everyone. */
  restIsForSome?: boolean;
}

export const PartsContext = createContext<CourseParts>({ parts: new Map(), choices: [] });

interface Listed {
  key: string;
  title: string | null;
  hidden?: boolean;
  items: readonly {
    key: string;
    name: string;
    kind: ShownKind;
    hidden?: boolean;
    package?: ItemPackage | null;
  }[];
}

export function partsOf(modules: readonly Listed[]): Parts {
  const parts = new Map<string, Part>();
  modules.forEach(({ key, title, hidden = false, items }, at) => {
    const name = moduleName(title ?? '', at + 1);
    parts.set(`module:${key}`, { title: name, hidden, scored: false, isModule: true });
    for (const { key: itemKey, name: itemTitle, kind, ...item } of items) {
      const isHidden = hidden || item.hidden === true;
      const scored = SCORED.includes(kind);
      const passedOnce = PASSED_ONCE.includes(kind);
      // Accepted work is not handed in again.
      const finishIsEnough = item.package?.finishIsEnough === true || kind === 'assignment';
      const ends = { passedOnce, finishIsEnough };
      const part = { title: itemTitle, hidden: isHidden, scored, isModule: false, ...ends };
      parts.set(`lesson:${itemKey}`, part);
    }
  });
  return parts;
}

const listed = (draft: Draft): Listed[] =>
  draft.map(({ items, ...module }) => ({
    ...module,
    items: items.map(({ title, content, ...item }) => ({
      ...item,
      name: title,
      kind: content.kind,
    })),
  }));

const asks = ({ opens }: { opens?: DraftOpening }): string[] =>
  (opens?.when?.conditions ?? []).map(valueOf);

/** What comes before what, as the API sees it (packages/db, circle.ts). */
function needsOf(draft: Draft): Map<string, string[]> {
  const needs = new Map<string, string[]>();
  for (const { key, items, ...module } of draft) {
    const opened = `opened:${key}`;
    const required = items.filter(({ optional }) => !optional);
    needs.set(opened, asks(module));
    needs.set(`module:${key}`, [opened, ...required.map((item) => `lesson:${item.key}`)]);
    items.forEach((item) => needs.set(`lesson:${item.key}`, [opened, ...asks(item)]));
  }
  return needs;
}

/** Everything that waits for one of these, over however many others. */
function waitingFor(draft: Draft, targets: readonly string[]): ReadonlySet<string> {
  const needs = [...needsOf(draft)];
  const found = new Set(targets);
  let before = 0;
  while (found.size > before) {
    before = found.size;
    needs.filter(([, all]) => all.some((one) => found.has(one))).forEach(([key]) => found.add(key));
  }
  return found;
}

/** A new lesson counts as a required one of its module. */
function heldBy(asking: Asking, module: DraftModule | undefined, item?: DraftItem): string[] {
  if (item) {
    return [`lesson:${item.key}`];
  }
  const isModule = asking.kind === 'module_settings';
  return module ? [isModule ? `opened:${module.key}` : `module:${module.key}`] : [];
}

/** What is saved, seen by learners, and would not close a circle. */
function choicesOf(draft: Draft, asking: Asking, parts: Parts): PartChoice[] {
  const { module, item } = askedAbout(draft, asking);
  const circle = waitingFor(draft, heldBy(asking, module, item));
  const saved = draft.flatMap(({ id, items }) => [
    ...(id && items.length > 0 ? [`module:${id}`] : []),
    ...items.flatMap((one) => (one.id ? [`lesson:${one.id}`] : [])),
  ]);
  return saved.flatMap((value) => {
    const part = parts.get(value);
    return part && !part.hidden && !circle.has(value) ? [{ value, ...part }] : [];
  });
}

const isForSome = ({ opens }: { opens?: DraftOpening }): boolean =>
  opens?.people !== undefined && peopleText(opens.people) !== null;

/** So whoever the dialog leaves out has nothing that they have to do. */
function isRestForSome(draft: Draft, asking: Asking): boolean {
  const { module, item } = askedAbout(draft, asking);
  const isAsked = (one: DraftModule): boolean =>
    asking.kind === 'module_settings' && one === module;
  return draft
    .filter((one) => !one.hidden && !isAsked(one) && !isForSome(one))
    .flatMap(({ items }) => items)
    .filter((one) => one.key !== item?.key && !one.optional && !one.hidden)
    .every(isForSome);
}

export function coursePartsOf(draft: Draft, asking: Asking | null): CourseParts {
  const parts = partsOf(listed(draft));
  return asking
    ? {
        parts,
        choices: choicesOf(draft, asking, parts),
        restIsForSome: isRestForSome(draft, asking),
      }
    : { parts, choices: [] };
}
