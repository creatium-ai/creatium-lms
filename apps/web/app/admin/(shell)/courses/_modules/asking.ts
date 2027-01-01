import type { Choice } from './_add/choices';

/** What is being asked, in a dialog over the list. */
export type Asking =
  /** `as`: what is added, where the page asked that already. */
  | { kind: 'add'; moduleKey: string; as?: Choice }
  /** `key`: of the page to go on with, or the one a new page gets. */
  | { kind: 'write'; moduleKey: string; key: string }
  | { kind: 'change' | 'move' | 'remove_item' | 'hide_item' | 'replace' | 'files'; key: string }
  /** The text before a lesson, or after the last one of a module. */
  | { kind: 'text'; of: 'module' | 'item'; key: string }
  | { kind: 'remove_module' | 'hide_module' | 'module_settings'; key: string };
