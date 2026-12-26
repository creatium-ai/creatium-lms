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

export type ModulesChanged = Record<(typeof MODULE_COUNTS)[number], string>;

function count(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{1,4}$/.test(value)) {
    throw new Error('audit: a change of modules is recorded by its counts only');
  }
  return value;
}

export const modulesChanged = (given: ModulesChanged): ModulesChanged =>
  Object.fromEntries(MODULE_COUNTS.map((name) => [name, count(given[name])])) as ModulesChanged;

export const countsToRecord = (counts: ModuleCounts): ModulesChanged =>
  Object.fromEntries(MODULE_COUNTS.map((name) => [name, String(counts[name])])) as ModulesChanged;

export type ItemRestored = { itemId: string };
export const itemRestored = ({ itemId }: ItemRestored): ItemRestored => ({ itemId: id(itemId) });
