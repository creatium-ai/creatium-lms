import type { Choice } from './_add/choices';
import type { Change } from './changes';
import type { Draft } from './draft';

/** What is being asked, in a dialog over the list. */
export type Asking =
  /** `as`: what is added, where the page asked that already. */
  | { kind: 'add'; moduleKey: string; as?: Choice }
  /** `key`: of the page to go on with, or the one a new page gets. */
  | { kind: 'write'; moduleKey: string; key: string }
  | { kind: 'change' | 'move' | 'remove_item' | 'replace'; key: string }
  /** The text before a lesson, or after the last one of a module. */
  | { kind: 'text'; of: 'module' | 'item'; key: string }
  | { kind: 'remove_module'; key: string };

/** The menu of a lesson or a module, which gets the focus after a change to it. */
export const menuOf = (key: string): string => `[data-menu="${key}"] button`;

/** What every action on the modules works with. */
export interface Desk {
  draft: Draft;
  apply: (change: Change) => void;
  /** Makes a change, says it, and names what gets the focus. */
  act: (change: Change, message: string, focus: string) => void;
  /** Says what was done outside the draft, and names what gets the focus. */
  tell: (message: string, focus: string) => void;
  ask: (asking: Asking) => void;
  close: () => void;
}
