import type { AuditEvent } from '@open-lms/contracts';
import { counted } from './membership-details';

const MODULE_CHANGES = [
  ['modulesAdded', 'itemsAdded', 'added'],
  ['modulesChanged', 'itemsChanged', 'changed'],
  ['modulesRemoved', 'itemsRemoved', 'removed'],
  // The file of a course, taken along or brought in.
  ['modules', 'lessons', 'in the file'],
] as const;
/** Details that only count modules and their items. */
export const MODULE_COUNTS: ReadonlySet<string> = new Set(
  MODULE_CHANGES.flatMap(([modules, items]) => [modules, items]),
);
const NONE = '0';

/** "1 module and 2 items added", a line for each way the modules changed. */
export function moduleLines(details: AuditEvent['details']): string[] {
  const said = (key: string, one: string, many: string): string[] => {
    const [count = NONE] = [details[key] ?? NONE].flat();
    return count === NONE ? [] : [counted(count, one, many)];
  };
  return MODULE_CHANGES.flatMap(([modules, items, how]) => {
    const parts = [...said(modules, 'module', 'modules'), ...said(items, 'item', 'items')];
    return parts.length > 0 ? [`${parts.join(' and ')} ${how}`] : [];
  });
}
