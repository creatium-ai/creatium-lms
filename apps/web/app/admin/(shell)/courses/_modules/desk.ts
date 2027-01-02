import type { Asking } from './asking';
import type { Change } from './changes';
import type { Draft } from './draft';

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
