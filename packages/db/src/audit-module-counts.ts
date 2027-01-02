import { id } from './audit-roles.js';
import { type ModuleCounts } from './courses/modules/plan.js';

const MODULE_COUNTS = [
  'modulesAdded',
  'modulesChanged',
  'modulesRemoved',
  'itemsAdded',
  'itemsChanged',
  'itemsRemoved',
] as const satisfies (keyof ModuleCounts)[];

type Counts = Record<(typeof MODULE_COUNTS)[number], string>;
/** `copiedFrom` is there when what was added was taken from another course. */
export type ModulesChanged = Counts & { copiedFrom?: string };

function count(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{1,4}$/.test(value)) {
    throw new Error('audit: a change of modules is recorded by its counts only');
  }
  return value;
}

export const modulesChanged = (given: ModulesChanged): ModulesChanged => ({
  ...(Object.fromEntries(MODULE_COUNTS.map((name) => [name, count(given[name])])) as Counts),
  ...(given.copiedFrom === undefined ? {} : { copiedFrom: id(given.copiedFrom) }),
});

export const countsToRecord = (counts: ModuleCounts): Counts =>
  Object.fromEntries(MODULE_COUNTS.map((name) => [name, String(counts[name])])) as Counts;
